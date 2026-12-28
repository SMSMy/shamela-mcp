import { spawn } from "node:child_process";
import { describe, it, expect } from "vitest";

import { createBackendProvider } from "../../src/server/backend.js";
import type { ShamelaDb } from "../../src/server/db.js";
import { JavaHelper, type Helper } from "../../src/server/helper.js";
import type { ShamelaPaths } from "../../src/server/paths.js";

const FAKE_PATHS: ShamelaPaths = {
    installRoot: "/nowhere/shamela",
    installRootSource: "setting",
    database: "/nowhere/shamela/database",
    jre: "mock-java",
    jars: ["/nowhere/a.jar"],
    helperJar: "/nowhere/helper.jar",
    engineGeneration: "2",
};

const MOCK_HELPER_SCRIPT = [
    "const rl = require('readline').createInterface({ input: process.stdin });",
    "let ignoreEnd = false;",
    "rl.on('line', (line) => {",
    "  const req = JSON.parse(line);",
    "  if (req.args && req.args.ignoreStdinEnd) ignoreEnd = true;",
    "  const delay = (req.args && req.args.delayMs) || 0;",
    "  const reply = () => process.stdout.write(JSON.stringify({ id: req.id, ok: true, data: { pong: true, java_version: 'mock', pid: process.pid } }) + '\\n');",
    "  if (delay > 0) setTimeout(reply, delay);",
    "  else reply();",
    "});",
    "rl.on('close', () => { if (!ignoreEnd) process.exit(0); });",
].join("\n");

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

function makeMockHelper(opts: { idleTimeoutMs?: number; jvmArgs?: string[] } = {}) {
    const capturedArgs: string[][] = [];
    const helper = new JavaHelper({
        paths: FAKE_PATHS,
        idleTimeoutMs: opts.idleTimeoutMs,
        jvmArgs: opts.jvmArgs,
        spawnProcess: (_cmd, args, spawnOpts) => {
            capturedArgs.push([...args]);
            return spawn(process.execPath, ["-e", MOCK_HELPER_SCRIPT], spawnOpts);
        },
    });
    return { helper, capturedArgs };
}

describe("JavaHelper lifecycle & idle shutdown", () => {
    it("survives 3+ consecutive idle shutdown and respawn cycles with zero crashes", async () => {
        const { helper } = makeMockHelper({ idleTimeoutMs: 60 });
        const crashes: unknown[] = [];
        let idleShutdowns = 0;
        helper.on("crash", (e) => crashes.push(e));
        helper.on("idle-shutdown", () => {
            idleShutdowns += 1;
        });

        try {
            const pids: number[] = [];
            for (let i = 0; i < 4; i++) {
                const res = await helper.request<{ pong: true; pid: number }>("ping", {});
                expect(res.pong).toBe(true);
                pids.push(res.pid);
                if (i < 3) {
                    await delay(140);
                }
            }
            expect(new Set(pids).size).toBe(4);
            expect(idleShutdowns).toBe(3);
            expect(crashes).toHaveLength(0);
        } finally {
            await helper.close();
        }
    });

    it("never shuts down while a request is in-flight, then shuts down after it finishes", async () => {
        const { helper } = makeMockHelper({ idleTimeoutMs: 50 });
        const crashes: unknown[] = [];
        let idleShutdowns = 0;
        helper.on("crash", (e) => crashes.push(e));
        helper.on("idle-shutdown", () => {
            idleShutdowns += 1;
        });

        try {
            const first = await helper.request<{ pid: number }>("ping", {});
            const slow = await helper.request<{ pid: number }>("ping", { delayMs: 180 });
            expect(slow.pid).toBe(first.pid);
            expect(idleShutdowns).toBe(0);

            await delay(140);
            expect(idleShutdowns).toBe(1);
            expect(crashes).toHaveLength(0);
        } finally {
            await helper.close();
        }
    });

    it("does not increment crashCount on close() and forwards jvmArgs before -cp", async () => {
        const { helper, capturedArgs } = makeMockHelper({
            jvmArgs: ["-Xmx256m", "-XX:+UseSerialGC"],
        });
        const crashes: unknown[] = [];
        helper.on("crash", (e) => crashes.push(e));

        for (let i = 0; i < 3; i++) {
            const res = await helper.request<{ pong: true; pid: number }>("ping", {});
            expect(res.pong).toBe(true);
            await helper.close();
        }
        expect(crashes).toHaveLength(0);
        expect(capturedArgs.length).toBe(3);
        const args = capturedArgs[0]!;
        const cpIdx = args.indexOf("-cp");
        expect(cpIdx).toBeGreaterThan(0);
        expect(args.slice(0, cpIdx)).toEqual([
            "--enable-native-access=ALL-UNNAMED",
            "--add-modules=jdk.incubator.vector",
            "-Xmx256m",
            "-XX:+UseSerialGC",
        ]);
    });

    it("clears stale startupFailure when spawning a new subprocess", async () => {
        let attempt = 0;
        const script = [
            "const attempt = Number(process.env.MOCK_ATTEMPT || '1');",
            "if (attempt === 1) {",
            "  process.stdout.write(JSON.stringify({ id: 'startup', ok: false, error: { message: 'lock held' } }) + '\\n');",
            "}",
            "setTimeout(() => process.exit(1), 20);",
        ].join("\n");

        const helper = new JavaHelper({
            paths: FAKE_PATHS,
            stderrSink: { write: () => true } as unknown as NodeJS.WritableStream,
            spawnProcess: (_cmd, _args, spawnOpts) => {
                attempt += 1;
                return spawn(process.execPath, ["-e", script], {
                    ...spawnOpts,
                    env: { ...process.env, MOCK_ATTEMPT: String(attempt) },
                });
            },
        });

        await expect(helper.request("ping", {})).rejects.toMatchObject({
            code: "INDEX_NOT_READY",
            message: "lock held",
        });

        await expect(helper.request("ping", {})).rejects.toMatchObject({
            code: "HELPER_DEAD",
        });
        await helper.close();
    });
});

describe("createBackendProvider close during in-flight init", () => {
    it("closes the helper immediately once an in-flight createBackend() resolves", async () => {
        let resolveReady!: () => void;
        let readyCalls = 0;
        let closeCalls = 0;

        const stubHelper: Helper = {
            request: async <T>() => ({} as T),
            ping: async () => ({ pong: true as const, java_version: "stub" }),
            ready: () => {
                readyCalls += 1;
                return new Promise((resolve) => {
                    resolveReady = () => resolve({ pong: true, java_version: "stub" });
                });
            },
            close: () => {
                closeCalls += 1;
            },
        };

        const stubDb: ShamelaDb = {
            async open(filePath: string) {
                if (!filePath.endsWith("master.db")) return null;
                return {
                    prepare() {
                        return {
                            bind: () => {},
                            step: () => false,
                            get: () => [],
                            reset: () => {},
                            free: () => {},
                        };
                    },
                    close() {},
                };
            },
        };

        const provider = createBackendProvider({
            resolvePaths: async () => FAKE_PATHS,
            db: stubDb,
            createHelper: () => stubHelper,
            log: () => {},
        });

        const initPromise = provider.get();
        // Wait until createBackend() has reached helper.ready().
        for (let i = 0; i < 50 && readyCalls === 0; i++) {
            await delay(5);
        }
        expect(readyCalls).toBe(1);
        expect(closeCalls).toBe(0);

        provider.close();
        provider.close(); // idempotent
        resolveReady();

        await expect(initPromise).rejects.toThrow(/closed/i);
        expect(closeCalls).toBe(1);
    });
});
