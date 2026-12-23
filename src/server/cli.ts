/**
 * Command-line and environment options for the MCP server.
 *
 * Two optional switches serve hosts that inject `initialize.instructions`
 * unconditionally or do not support on-demand tool loading:
 * - `--no-instructions` (or `SHAMELA_NO_INSTRUCTIONS=1`): omit `instructions`
 *   from the initialize response.
 * - `--mode=compact` (or `--compact`, `SHAMELA_MODE=compact`): expose only
 *   two meta-tools (`shamela_describe`, `shamela_call`) instead of the full
 *   tool surface.
 */

export type ServerMode = "full" | "compact";

export interface ServerOptions {
    /** Tool surface mode. Default: "full". */
    mode?: ServerMode;
    /** Whether to send initialize.instructions. Default: true. */
    instructions?: boolean;
}

export interface ParsedCliOptions {
    mode: ServerMode;
    instructions: boolean;
}

function parseBooleanEnv(raw: string | undefined): boolean | undefined {
    if (raw === undefined) return undefined;
    const value = raw.trim().toLowerCase();
    if (value === "1" || value === "true" || value === "yes" || value === "on") return true;
    if (value === "0" || value === "false" || value === "no" || value === "off") return false;
    return undefined;
}

/**
 * Parse argv + environment into server options. CLI flags take precedence
 * over environment variables; unknown arguments are ignored so hosts may pass
 * extra flags safely. Invalid `--mode` / `SHAMELA_MODE` values emit a warning
 * on stderr and are ignored (keeping any value from env or earlier flags).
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

    const envModeRaw = env.SHAMELA_MODE;
    const envMode = envModeRaw?.trim().toLowerCase();
    if (envMode === "compact") mode = "compact";
    else if (envMode === "full") mode = "full";
    else if (envModeRaw && envModeRaw.trim() !== "") {
        warn(
            `[shamela-mcp] ignoring unknown SHAMELA_MODE="${envModeRaw}"; expected "compact" or "full".`,
        );
    }

    const envNoInstructions = parseBooleanEnv(env.SHAMELA_NO_INSTRUCTIONS);
    if (envNoInstructions !== undefined) instructions = !envNoInstructions;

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
        }
    }

    return { mode: mode ?? "full", instructions: instructions ?? true };
}
