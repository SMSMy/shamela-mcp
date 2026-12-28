/**
 * Command-line and environment options for the MCP server.
 *
 * Optional switches serve hosts that inject `initialize.instructions`
 * unconditionally, do not support on-demand tool loading, or want tighter
 * control over JVM memory and lifetime:
 * - `--no-instructions` (or `SHAMELA_NO_INSTRUCTIONS=1`): omit `instructions`
 *   from the initialize response.
 * - `--mode=compact` (or `--compact`, `SHAMELA_MODE=compact`): expose only
 *   two meta-tools (`shamela_describe`, `shamela_call`) instead of the full
 *   tool surface.
 * - `--lazy` / `--no-warmup` / `--warmup` (or `SHAMELA_WARMUP`): defer or
 *   enable proactive JVM + index warm-up after handshake (default: true).
 * - `--idle-timeout <ms>` / `--idle-timeout=<ms>` (or
 *   `SHAMELA_IDLE_TIMEOUT_MS`): shut down an idle Java helper after `<ms>` ms;
 *   `0` disables idle shutdown (default: 900_000 = 15 minutes).
 * - `SHAMELA_JVM_ARGS`: extra whitespace-separated JVM flags passed to the
 *   Java helper before `-cp`.
 */

export type ServerMode = "full" | "compact";

export const DEFAULT_IDLE_TIMEOUT_MS = 900_000;
export const MIN_IDLE_TIMEOUT_MS = 1_000;
export const MAX_IDLE_TIMEOUT_MS = 86_400_000;

export interface ServerOptions {
    /** Tool surface mode. Default: "full". */
    mode?: ServerMode;
    /** Whether to send initialize.instructions. Default: true. */
    instructions?: boolean;
}

export interface ParsedCliOptions {
    mode: ServerMode;
    instructions: boolean;
    warmup: boolean;
    idleTimeoutMs: number;
    jvmArgs: string[];
}

function parseBooleanEnv(raw: string | undefined): boolean | undefined {
    if (raw === undefined) return undefined;
    const value = raw.trim().toLowerCase();
    if (value === "1" || value === "true" || value === "yes" || value === "on") return true;
    if (value === "0" || value === "false" || value === "no" || value === "off") return false;
    return undefined;
}

function parseIdleTimeoutMs(raw: string): number | undefined {
    const trimmed = raw.trim();
    if (!/^\d+$/.test(trimmed)) return undefined;
    const n = Number(trimmed);
    if (n === 0) return 0;
    if (n >= MIN_IDLE_TIMEOUT_MS && n <= MAX_IDLE_TIMEOUT_MS) return n;
    return undefined;
}

/**
 * Parse argv + environment into server options. CLI flags take precedence
 * over environment variables; unknown arguments are ignored so hosts may pass
 * extra flags safely. Invalid values emit a warning on stderr and are ignored
 * (keeping any value from env or earlier flags).
 */
export function parseCliOptions(
    argv: string[] = process.argv.slice(2),
    env: NodeJS.ProcessEnv = process.env,
    warn: (message: string) => void = (message) => {
        process.stderr.write(`${message}\n`);
    },
): ParsedCliOptions {
    let mode: ServerMode | undefined;
    let instructions: boolean | undefined;
    let warmup: boolean | undefined;
    let idleTimeoutMs: number | undefined;

    const envModeRaw = env.SHAMELA_MODE;
    const envMode = envModeRaw?.trim().toLowerCase();
    if (envMode === "compact") mode = "compact";
    else if (envMode === "full") mode = "full";
    else if (envModeRaw && envModeRaw.trim() !== "") {
        warn(
            `[shamela-mcp] ignoring unknown SHAMELA_MODE="${envModeRaw}"; expected "compact" or "full".`,
        );
    }

    const envNoInstructionsRaw = env.SHAMELA_NO_INSTRUCTIONS;
    const envNoInstructions = parseBooleanEnv(envNoInstructionsRaw);
    if (envNoInstructions !== undefined) {
        instructions = !envNoInstructions;
    } else if (envNoInstructionsRaw && envNoInstructionsRaw.trim() !== "") {
        warn(
            `[shamela-mcp] ignoring unknown SHAMELA_NO_INSTRUCTIONS="${envNoInstructionsRaw}"; expected a boolean (1/0, true/false, yes/no, on/off).`,
        );
    }

    const envWarmupRaw = env.SHAMELA_WARMUP;
    const envWarmup = parseBooleanEnv(envWarmupRaw);
    if (envWarmup !== undefined) {
        warmup = envWarmup;
    } else if (envWarmupRaw && envWarmupRaw.trim() !== "") {
        warn(
            `[shamela-mcp] ignoring unknown SHAMELA_WARMUP="${envWarmupRaw}"; expected a boolean (1/0, true/false, yes/no, on/off).`,
        );
    }

    const envIdleRaw = env.SHAMELA_IDLE_TIMEOUT_MS;
    if (envIdleRaw && envIdleRaw.trim() !== "") {
        const parsedIdle = parseIdleTimeoutMs(envIdleRaw);
        if (parsedIdle !== undefined) {
            idleTimeoutMs = parsedIdle;
        } else {
            warn(
                `[shamela-mcp] ignoring invalid SHAMELA_IDLE_TIMEOUT_MS="${envIdleRaw}"; expected 0 (disable) or ${MIN_IDLE_TIMEOUT_MS}..${MAX_IDLE_TIMEOUT_MS}.`,
            );
        }
    }

    const jvmArgs = (env.SHAMELA_JVM_ARGS ?? "")
        .trim()
        .split(/\s+/)
        .filter((s) => s.length > 0);

    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i]!;
        if (arg === "--no-instructions") {
            instructions = false;
        } else if (arg === "--instructions") {
            instructions = true;
        } else if (arg === "--compact") {
            mode = "compact";
        } else if (arg === "--full") {
            mode = "full";
        } else if (arg === "--lazy" || arg === "--no-warmup") {
            warmup = false;
        } else if (arg === "--warmup") {
            warmup = true;
        } else if (arg === "--mode") {
            const nextRaw = argv[i + 1];
            const next = nextRaw?.trim().toLowerCase();
            if (next === "compact" || next === "full") {
                mode = next;
                i++;
            } else {
                const shown = nextRaw && !nextRaw.startsWith("-") ? ` "${nextRaw}"` : "";
                warn(
                    `[shamela-mcp] invalid --mode${shown}; expected "compact" or "full"; ignoring it.`,
                );
                if (nextRaw && !nextRaw.startsWith("-")) i++;
            }
        } else if (arg.startsWith("--mode=")) {
            const rawValue = arg.slice("--mode=".length);
            const value = rawValue.trim().toLowerCase();
            if (value === "compact" || value === "full") {
                mode = value;
            } else {
                warn(
                    `[shamela-mcp] invalid --mode value "${rawValue}"; expected "compact" or "full"; ignoring it.`,
                );
            }
        } else if (arg === "--idle-timeout") {
            const nextRaw = argv[i + 1];
            const parsedIdle = nextRaw !== undefined ? parseIdleTimeoutMs(nextRaw) : undefined;
            if (parsedIdle !== undefined) {
                idleTimeoutMs = parsedIdle;
                i++;
            } else {
                const consumeNext =
                    nextRaw !== undefined && (!nextRaw.startsWith("-") || /^-\d/.test(nextRaw));
                const shown = consumeNext ? ` "${nextRaw}"` : "";
                warn(
                    `[shamela-mcp] invalid --idle-timeout${shown}; expected 0 (disable) or ${MIN_IDLE_TIMEOUT_MS}..${MAX_IDLE_TIMEOUT_MS}; ignoring it.`,
                );
                if (consumeNext) i++;
            }
        } else if (arg.startsWith("--idle-timeout=")) {
            const rawValue = arg.slice("--idle-timeout=".length);
            const parsedIdle = parseIdleTimeoutMs(rawValue);
            if (parsedIdle !== undefined) {
                idleTimeoutMs = parsedIdle;
            } else {
                warn(
                    `[shamela-mcp] invalid --idle-timeout value "${rawValue}"; expected 0 (disable) or ${MIN_IDLE_TIMEOUT_MS}..${MAX_IDLE_TIMEOUT_MS}; ignoring it.`,
                );
            }
        }
    }

    return {
        mode: mode ?? "full",
        instructions: instructions ?? true,
        warmup: warmup ?? true,
        idleTimeoutMs: idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS,
        jvmArgs,
    };
}
