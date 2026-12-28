import { describe, it, expect } from "vitest";

import { DEFAULT_IDLE_TIMEOUT_MS, parseCliOptions } from "../../src/server/cli.js";

const DEFAULTS = {
    mode: "full" as const,
    instructions: true,
    warmup: true,
    idleTimeoutMs: DEFAULT_IDLE_TIMEOUT_MS,
    jvmArgs: [] as string[],
};

describe("parseCliOptions", () => {
    it("defaults to full mode with instructions and warm-up enabled", () => {
        expect(parseCliOptions([], {}, () => {})).toEqual(DEFAULTS);
        expect(DEFAULT_IDLE_TIMEOUT_MS).toBe(900_000);
    });

    it("recognises --no-instructions", () => {
        expect(parseCliOptions(["--no-instructions"], {}, () => {})).toEqual({
            ...DEFAULTS,
            instructions: false,
        });
    });

    it("recognises --mode=compact and --mode compact", () => {
        expect(parseCliOptions(["--mode=compact"], {}, () => {})).toEqual({
            ...DEFAULTS,
            mode: "compact",
        });
        expect(parseCliOptions(["--mode", "compact"], {}, () => {})).toEqual({
            ...DEFAULTS,
            mode: "compact",
        });
        expect(parseCliOptions(["--compact"], {}, () => {})).toEqual({
            ...DEFAULTS,
            mode: "compact",
        });
    });

    it("reads environment variables and lets CLI flags win", () => {
        expect(
            parseCliOptions(
                [],
                {
                    SHAMELA_MODE: "compact",
                    SHAMELA_NO_INSTRUCTIONS: "1",
                    SHAMELA_WARMUP: "0",
                    SHAMELA_IDLE_TIMEOUT_MS: "300000",
                    SHAMELA_JVM_ARGS: "  -Xmx256m   -XX:+UseSerialGC  ",
                },
                () => {},
            ),
        ).toEqual({
            mode: "compact",
            instructions: false,
            warmup: false,
            idleTimeoutMs: 300_000,
            jvmArgs: ["-Xmx256m", "-XX:+UseSerialGC"],
        });

        expect(
            parseCliOptions(
                ["--mode=full", "--instructions", "--warmup", "--idle-timeout=120000"],
                {
                    SHAMELA_MODE: "compact",
                    SHAMELA_NO_INSTRUCTIONS: "true",
                    SHAMELA_WARMUP: "false",
                    SHAMELA_IDLE_TIMEOUT_MS: "300000",
                },
                () => {},
            ),
        ).toEqual({
            mode: "full",
            instructions: true,
            warmup: true,
            idleTimeoutMs: 120_000,
            jvmArgs: [],
        });
    });

    it("keeps switches independent", () => {
        expect(
            parseCliOptions(["--no-instructions", "--mode=compact", "--lazy"], {}, () => {}),
        ).toEqual({
            ...DEFAULTS,
            mode: "compact",
            instructions: false,
            warmup: false,
        });
    });

    it("recognises --lazy, --no-warmup, --warmup, and SHAMELA_WARMUP", () => {
        expect(parseCliOptions(["--lazy"], {}, () => {})).toEqual({
            ...DEFAULTS,
            warmup: false,
        });
        expect(parseCliOptions(["--no-warmup"], {}, () => {})).toEqual({
            ...DEFAULTS,
            warmup: false,
        });
        expect(parseCliOptions(["--lazy", "--warmup"], {}, () => {})).toEqual({
            ...DEFAULTS,
            warmup: true,
        });
        expect(parseCliOptions([], { SHAMELA_WARMUP: "true" }, () => {})).toEqual({
            ...DEFAULTS,
            warmup: true,
        });
        expect(parseCliOptions([], { SHAMELA_WARMUP: "false" }, () => {})).toEqual({
            ...DEFAULTS,
            warmup: false,
        });

        const warnings: string[] = [];
        expect(parseCliOptions([], { SHAMELA_WARMUP: "later" }, (m) => warnings.push(m))).toEqual(
            DEFAULTS,
        );
        expect(warnings).toHaveLength(1);
        expect(warnings[0]).toContain('unknown SHAMELA_WARMUP="later"');
    });

    it("parses --idle-timeout and SHAMELA_IDLE_TIMEOUT_MS with bounds validation", () => {
        expect(parseCliOptions(["--idle-timeout", "0"], {}, () => {})).toEqual({
            ...DEFAULTS,
            idleTimeoutMs: 0,
        });
        expect(parseCliOptions(["--idle-timeout=1000"], {}, () => {})).toEqual({
            ...DEFAULTS,
            idleTimeoutMs: 1_000,
        });
        expect(parseCliOptions(["--idle-timeout", "86400000"], {}, () => {})).toEqual({
            ...DEFAULTS,
            idleTimeoutMs: 86_400_000,
        });
        expect(parseCliOptions([], { SHAMELA_IDLE_TIMEOUT_MS: "0" }, () => {})).toEqual({
            ...DEFAULTS,
            idleTimeoutMs: 0,
        });

        const warnings: string[] = [];
        expect(
            parseCliOptions(["--idle-timeout", "500"], {}, (m) => warnings.push(m)),
        ).toEqual(DEFAULTS);
        expect(warnings).toHaveLength(1);
        expect(warnings[0]).toContain('invalid --idle-timeout "500"');

        warnings.length = 0;
        expect(
            parseCliOptions(["--idle-timeout=86400001"], {}, (m) => warnings.push(m)),
        ).toEqual(DEFAULTS);
        expect(warnings).toHaveLength(1);
        expect(warnings[0]).toContain('invalid --idle-timeout value "86400001"');

        warnings.length = 0;
        expect(
            parseCliOptions(["--idle-timeout", "-1000", "--lazy"], {}, (m) => warnings.push(m)),
        ).toEqual({ ...DEFAULTS, warmup: false });
        expect(warnings).toHaveLength(1);
        expect(warnings[0]).toContain('invalid --idle-timeout "-1000"');

        warnings.length = 0;
        expect(
            parseCliOptions(["--idle-timeout", "--lazy"], {}, (m) => warnings.push(m)),
        ).toEqual({ ...DEFAULTS, warmup: false });
        expect(warnings).toHaveLength(1);
        expect(warnings[0]).toContain("invalid --idle-timeout");

        warnings.length = 0;
        expect(
            parseCliOptions(["--idle-timeout=abc"], { SHAMELA_IDLE_TIMEOUT_MS: "60000" }, (m) =>
                warnings.push(m),
            ),
        ).toEqual({ ...DEFAULTS, idleTimeoutMs: 60_000 });
        expect(warnings).toHaveLength(1);

        warnings.length = 0;
        expect(
            parseCliOptions([], { SHAMELA_IDLE_TIMEOUT_MS: "1e5" }, (m) => warnings.push(m)),
        ).toEqual(DEFAULTS);
        expect(warnings).toHaveLength(1);
        expect(warnings[0]).toContain('invalid SHAMELA_IDLE_TIMEOUT_MS="1e5"');
    });

    it("splits SHAMELA_JVM_ARGS on whitespace and ignores empty values", () => {
        expect(parseCliOptions([], { SHAMELA_JVM_ARGS: "   " }, () => {}).jvmArgs).toEqual([]);
        expect(
            parseCliOptions([], { SHAMELA_JVM_ARGS: "-Xmx256m\t-XX:+UseSerialGC" }, () => {})
                .jvmArgs,
        ).toEqual(["-Xmx256m", "-XX:+UseSerialGC"]);
    });

    it("warns on an unknown SHAMELA_NO_INSTRUCTIONS environment value", () => {
        const warnings: string[] = [];
        expect(
            parseCliOptions([], { SHAMELA_NO_INSTRUCTIONS: "maybe" }, (m) => warnings.push(m)),
        ).toEqual(DEFAULTS);
        expect(warnings).toHaveLength(1);
        expect(warnings[0]).toContain('unknown SHAMELA_NO_INSTRUCTIONS="maybe"');
    });

    it("ignores unknown flags and warns on an invalid --mode value", () => {
        const warnings: string[] = [];
        expect(
            parseCliOptions(["--unknown", "--mode=compct", "--no-instructions"], {}, (m) =>
                warnings.push(m),
            ),
        ).toEqual({
            ...DEFAULTS,
            instructions: false,
        });
        expect(warnings).toHaveLength(1);
        expect(warnings[0]).toContain('invalid --mode value "compct"');
    });

    it("warns on invalid --mode <value> and keeps parsing later flags", () => {
        const warnings: string[] = [];
        expect(
            parseCliOptions(["--mode", "weird", "--compact"], {}, (m) => warnings.push(m)),
        ).toEqual({ ...DEFAULTS, mode: "compact" });
        expect(warnings).toHaveLength(1);
        expect(warnings[0]).toContain('invalid --mode "weird"');

        warnings.length = 0;
        expect(
            parseCliOptions(["--mode", "--no-instructions"], {}, (m) => warnings.push(m)),
        ).toEqual({ ...DEFAULTS, instructions: false });
        expect(warnings).toHaveLength(1);
        expect(warnings[0]).toContain("invalid --mode");
    });

    it("keeps the environment mode and avoids claiming default when an invalid --mode is ignored", () => {
        const warnings: string[] = [];
        expect(
            parseCliOptions(["--mode=evil"], { SHAMELA_MODE: "compact" }, (m) => warnings.push(m)),
        ).toEqual({ ...DEFAULTS, mode: "compact" });
        expect(warnings).toHaveLength(1);
        expect(warnings[0]).toContain('invalid --mode value "evil"');
        expect(warnings[0]).not.toContain("default");
    });

    it("warns on an unknown SHAMELA_MODE environment value", () => {
        const warnings: string[] = [];
        expect(parseCliOptions([], { SHAMELA_MODE: "fast" }, (m) => warnings.push(m))).toEqual(
            DEFAULTS,
        );
        expect(warnings).toHaveLength(1);
        expect(warnings[0]).toContain('unknown SHAMELA_MODE="fast"');
    });
});
