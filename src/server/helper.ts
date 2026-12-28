/**
 * The search helper: the `Helper` contract the tools are written against, and
 * `JavaHelper`, the subprocess implementation the extension ships.
 *
 * Everything that searches goes through Shamela's own Lucene indexes, which
 * only Java can read. The tools therefore never do more than send a command
 * and await a reply, and that — not the subprocess — is what they depend on:
 * a host that already runs the helper elsewhere (pooled, remote, shared
 * between sessions) implements `Helper` and keeps every tool unchanged.
 *
 * `JavaHelper` manages the long-lived Java subprocess.
 *
 * Spawns `java -cp <classpath> ws.shamela.mcp.Main`, talks to it via newline-
 * delimited JSON on stdin/stdout. Tracks in-flight requests by id; routes
 * responses back. Restarts the helper once on first crash; fails fast on
 * second crash. Pipes helper stderr to our own stderr (Claude Desktop
 * captures it as logs).
 */

import {
    type ChildProcessWithoutNullStreams,
    type SpawnOptionsWithoutStdio,
    spawn,
} from "node:child_process";

import { messages } from "./i18n/index.js";
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import * as path from "node:path";

import type { ShamelaPaths } from "./paths.js";

interface PendingRequest {
    resolve: (value: unknown) => void;
    reject: (err: Error) => void;
    timer: ReturnType<typeof setTimeout>;
    cmd: string;
}

interface HelperResponse {
    id: string;
    ok: boolean;
    data?: unknown;
    error?: { code?: string; message?: string };
}

const RESTART_LIMIT = 1;

export interface HelperConfig {
    paths: ShamelaPaths;
    /** Extra JVM args (e.g. -Xmx256m). Passed before -cp. */
    jvmArgs?: string[];
    /**
     * Shut down an idle helper subprocess after this many milliseconds.
     * Disabled when omitted or <= 0.
     */
    idleTimeoutMs?: number;
    /** Where to write helper's stderr. Defaults to process.stderr. */
    stderrSink?: NodeJS.WritableStream;
    /** Internal hook for subprocess unit tests; defaults to node:child_process.spawn. */
    spawnProcess?: (
        command: string,
        args: readonly string[],
        options: SpawnOptionsWithoutStdio,
    ) => ChildProcessWithoutNullStreams;
}

export class HelperError extends Error {
    code: string;
    constructor(code: string, message: string) {
        super(message);
        this.code = code;
        this.name = "HelperError";
    }
}

/**
 * What the tool layer needs from the search engine. `JavaHelper` implements
 * it by spawning Java; a host may implement it any other way.
 */
export interface Helper {
    /** Send a command and await its reply. Rejects with `HelperError`. */
    request<T = unknown>(cmd: string, args?: unknown, timeoutMs?: number): Promise<T>;
    /** Round-trip check that also reports the engine's own numbers. */
    ping(timeoutMs?: number): Promise<HelperInfo>;
    /** Wait until the helper is answering. */
    ready(timeoutMs?: number): Promise<HelperInfo>;
    /** Release whatever the helper holds. */
    close(): Promise<void> | void;
}

/** What a helper says about itself when pinged. */
export interface HelperInfo {
    pong: true;
    java_version: string;
    /** Documents in Shamela's Lucene indexes; absent on older helper builds. */
    page_docs?: number;
    book_docs?: number;
    author_docs?: number;
}

export class JavaHelper extends EventEmitter implements Helper {
    private readonly config: HelperConfig;
    private child: ChildProcessWithoutNullStreams | null = null;
    private buffer = "";
    private pending = new Map<string, PendingRequest>();
    private crashCount = 0;
    /** Last startup failure Java reported before exiting, if any. */
    private startupFailure: string | null = null;
    private dead = false;
    private starting: Promise<void> | null = null;
    private expectedExits = new WeakSet<ChildProcessWithoutNullStreams>();
    private idleTimer: ReturnType<typeof setTimeout> | null = null;
    private activeRequests = 0;

    constructor(config: HelperConfig) {
        super();
        this.config = config;
    }

    /** Spawn the helper process if not already running. */
    private async start(): Promise<void> {
        if (this.dead) {
            throw new HelperError(
                "HELPER_DEAD",
                messages().startup.helperCrashedTwice,
            );
        }
        if (this.child && !this.child.killed) return;
        if (this.starting) return this.starting;

        const promise = new Promise<void>((resolve, reject) => {
            const { paths } = this.config;
            const classpath = [...paths.jars, paths.helperJar].join(path.delimiter);
            // Java 21 + Lucene 10.4 wants these to silence two startup warnings
            // and enable SIMD vector acceleration. Both are no-ops without effect
            // on correctness.
            const defaultJvmArgs = [
                "--enable-native-access=ALL-UNNAMED",
                "--add-modules=jdk.incubator.vector",
            ];
            const args = [
                ...defaultJvmArgs,
                ...(this.config.jvmArgs ?? []),
                "-cp",
                classpath,
                "ws.shamela.mcp.Main",
                paths.installRoot,
            ];
            try {
                const spawner = this.config.spawnProcess ?? spawn;
                const child = spawner(paths.jre, args, {
                    stdio: ["pipe", "pipe", "pipe"],
                    windowsHide: true,
                });
                this.child = child;
                this.buffer = "";
                this.startupFailure = null;

                child.stdout.setEncoding("utf8");
                child.stdout.on("data", (chunk: string) => {
                    if (this.child === child) this.handleStdout(chunk);
                });

                const sink = this.config.stderrSink ?? process.stderr;
                child.stderr.setEncoding("utf8");
                child.stderr.on("data", (chunk: string) => {
                    sink.write(`[helper stderr] ${chunk}`);
                    // A JVM too old to load our classes says so here and then
                    // exits with a bare code 1. Catch the sentence so the exit
                    // can be explained rather than merely reported.
                    if (this.child === child && chunk.includes("UnsupportedClassVersionError")) {
                        this.startupFailure = messages().startup.javaTooOld;
                    }
                });

                child.once("error", (err) => {
                    if (this.child === child) {
                        this.child = null;
                        this.clearIdleTimer();
                        this.rejectAllPending(err as Error);
                    }
                    reject(err);
                });
                child.once("exit", (code, signal) => this.handleExit(child, code, signal));

                // Helper signals readiness by emitting a single "ready" line on stdout.
                // We treat the first response we get from a subsequent ping as ready,
                // but for robustness, also resolve start once spawn() succeeded — the
                // caller still has to await ping() before sending real work.
                resolve();
            } catch (err) {
                reject(err as Error);
            }
        });

        this.starting = promise;
        try {
            await promise;
        } finally {
            this.starting = null;
        }
    }

    private handleStdout(chunk: string): void {
        this.buffer += chunk;
        let nl: number;
        // eslint-disable-next-line no-cond-assign
        while ((nl = this.buffer.indexOf("\n")) >= 0) {
            const line = this.buffer.slice(0, nl).trim();
            this.buffer = this.buffer.slice(nl + 1);
            if (!line) continue;
            this.handleLine(line);
        }
    }

    private handleLine(line: string): void {
        let parsed: HelperResponse;
        try {
            parsed = JSON.parse(line) as HelperResponse;
        } catch {
            // Malformed line — surface to stderr so we can debug, but don't crash.
            process.stderr.write(`[helper stdout-malformed] ${line}\n`);
            return;
        }
        // Java announces its own startup on two id-less lines. They used to be
        // dropped here with everything else that carries no pending request,
        // which is why a failure to open Shamela's indexes surfaced only as a
        // bare "the helper died": the line that said what actually went wrong
        // was thrown away a moment before the process exited.
        if (parsed.id === "startup" || parsed.id === "ready") {
            if (parsed.ok === false) {
                this.startupFailure = parsed.error?.message ?? "unknown startup failure";
                process.stderr.write(`[helper startup] ${this.startupFailure}
`);
            } else {
                this.startupFailure = null;
            }
            return;
        }

        const pending = this.pending.get(parsed.id);
        if (!pending) {
            // Unknown id — likely a delayed response after timeout. Drop.
            return;
        }
        this.pending.delete(parsed.id);
        clearTimeout(pending.timer);
        if (parsed.ok) {
            pending.resolve(parsed.data ?? null);
        } else {
            const code = parsed.error?.code ?? "HELPER_ERROR";
            const message = parsed.error?.message ?? "Unknown helper error";
            pending.reject(new HelperError(code, message));
        }
    }

    private clearIdleTimer(): void {
        if (this.idleTimer !== null) {
            clearTimeout(this.idleTimer);
            this.idleTimer = null;
        }
    }

    private rejectAllPending(err: Error): void {
        for (const pending of this.pending.values()) {
            clearTimeout(pending.timer);
            pending.reject(err);
        }
        this.pending.clear();
    }

    private scheduleIdleShutdown(): void {
        this.clearIdleTimer();
        const timeoutMs = this.config.idleTimeoutMs;
        if (!timeoutMs || timeoutMs <= 0) return;
        if (
            !this.child ||
            this.child.killed ||
            this.activeRequests > 0 ||
            this.pending.size > 0 ||
            this.starting !== null
        ) {
            return;
        }
        this.idleTimer = setTimeout(() => {
            this.idleTimer = null;
            this.shutdownIdleChild();
        }, timeoutMs);
        this.idleTimer.unref?.();
    }

    private shutdownIdleChild(): void {
        if (this.activeRequests > 0 || this.pending.size > 0 || this.starting !== null) {
            return;
        }
        const child = this.child;
        if (!child) return;
        this.expectedExits.add(child);
        this.child = null;
        this.buffer = "";
        try {
            child.stdin.end();
        } catch {
            /* ignore */
        }
        const killTimer = setTimeout(() => {
            if (child.exitCode === null && child.signalCode === null && !child.killed) {
                try {
                    child.kill();
                } catch {
                    /* ignore */
                }
            }
        }, 200);
        killTimer.unref?.();
        child.once("exit", () => clearTimeout(killTimer));
        this.emit("idle-shutdown");
    }

    private handleExit(
        exitedChild: ChildProcessWithoutNullStreams,
        code: number | null,
        signal: NodeJS.Signals | null,
    ): void {
        const isCurrent = this.child === exitedChild;
        if (isCurrent) {
            this.child = null;
            this.clearIdleTimer();
        }
        const reason = signal ? `signal=${signal}` : `code=${code}`;
        const isExpected = this.expectedExits.has(exitedChild) || exitedChild.killed;

        if (!isExpected) {
            this.crashCount += 1;
            this.emit("crash", { reason, crashCount: this.crashCount });
            if (this.crashCount > RESTART_LIMIT) {
                this.dead = true;
            }
        }

        // Ignore a late exit from a superseded child so it never rejects the
        // newer subprocess's in-flight requests.
        if (!isCurrent) return;

        // Reject all pending requests so callers don't hang. If Java told us why
        // it was quitting, pass that on instead of the generic message — the
        // difference between "something broke" and "your indexes could not be
        // opened" is the difference between a usable report and a shrug.
        const err = this.startupFailure
            ? new HelperError("INDEX_NOT_READY", this.startupFailure)
            : new HelperError(
                  this.dead ? "HELPER_DEAD" : "HELPER_DIED",
                  this.dead
                      ? messages().startup.helperExitedFinal(reason)
                      : messages().startup.helperExitedRetry(reason),
              );
        this.rejectAllPending(err);
    }

    /** Send a command and wait for a response. */
    async request<T = unknown>(cmd: string, args: unknown = {}, timeoutMs = 60_000): Promise<T> {
        this.clearIdleTimer();
        this.activeRequests += 1;
        try {
            await this.start();
            const child = this.child;
            if (!child || child.killed) {
                throw new HelperError("HELPER_DEAD", messages().startup.helperDead);
            }

            const id = randomUUID();
            const payload = JSON.stringify({ id, cmd, args }) + "\n";

            return await new Promise<T>((resolve, reject) => {
                const timer = setTimeout(() => {
                    if (this.pending.delete(id)) {
                        reject(
                            new HelperError(
                                "HELPER_TIMEOUT",
                                messages().startup.helperTimeout(cmd, timeoutMs),
                            ),
                        );
                    }
                }, timeoutMs);
                // Ensure timer doesn't keep the process alive past server shutdown.
                timer.unref?.();

                this.pending.set(id, {
                    resolve: (v) => resolve(v as T),
                    reject,
                    timer,
                    cmd,
                });

                child.stdin.write(payload, (err) => {
                    if (err) {
                        if (this.pending.delete(id)) {
                            clearTimeout(timer);
                            reject(new HelperError("HELPER_WRITE_ERROR", err.message));
                        }
                    }
                });
            });
        } finally {
            this.activeRequests -= 1;
            if (this.activeRequests === 0 && this.pending.size === 0) {
                this.scheduleIdleShutdown();
            }
        }
    }

    /** Ping the helper; resolves with the helper's metadata. */
    ping(timeoutMs = 10_000): Promise<HelperInfo> {
        return this.request<HelperInfo>("ping", {}, timeoutMs);
    }

    /** Wait until the helper has answered a ping. */
    async ready(timeoutMs = 15_000): Promise<HelperInfo> {
        return this.ping(timeoutMs);
    }

    /** Stop the helper subprocess. */
    async close(): Promise<void> {
        this.clearIdleTimer();
        const child = this.child;
        if (!child) return;
        this.expectedExits.add(child);
        this.child = null;
        this.buffer = "";
        if (this.pending.size > 0) {
            this.rejectAllPending(new HelperError("HELPER_DIED", messages().startup.helperDead));
        }
        try {
            child.stdin.end();
        } catch {
            /* ignore */
        }
        // Give the helper a moment to flush stdout, then kill if needed.
        if (child.exitCode === null && child.signalCode === null) {
            await new Promise<void>((resolve) => {
                const timer = setTimeout(resolve, 100);
                timer.unref?.();
                child.once("exit", () => {
                    clearTimeout(timer);
                    resolve();
                });
            });
        }
        if (child.exitCode === null && child.signalCode === null && !child.killed) {
            try {
                child.kill();
            } catch {
                /* ignore */
            }
        }
    }
}
