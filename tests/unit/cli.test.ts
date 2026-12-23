import { describe, it, expect } from "vitest";

import { parseCliOptions } from "../../src/server/cli.js";

describe("parseCliOptions", () => {
    it("defaults to full mode with instructions enabled", () => {
        expect(parseCliOptions([], {}, () => {})).toEqual({ mode: "full", instructions: true });
    });

    it("recognises --no-instructions", () => {
        expect(parseCliOptions(["--no-instructions"], {}, () => {})).toEqual({
            mode: "full",
            instructions: false,
        });
    });

    it("recognises --mode=compact and --mode compact", () => {
        expect(parseCliOptions(["--mode=compact"], {}, () => {})).toEqual({
            mode: "compact",
            instructions: true,
        });
        expect(parseCliOptions(["--mode", "compact"], {}, () => {})).toEqual({
            mode: "compact",
            instructions: true,
        });
        expect(parseCliOptions(["--compact"], {}, () => {})).toEqual({
            mode: "compact",
            instructions: true,
        });
    });

    it("reads environment variables and lets CLI flags win", () => {
        expect(
            parseCliOptions([], { SHAMELA_MODE: "compact", SHAMELA_NO_INSTRUCTIONS: "1" }, () => {}),
        ).toEqual({ mode: "compact", instructions: false });

        expect(
            parseCliOptions(["--mode=full", "--instructions"], {
                SHAMELA_MODE: "compact",
                SHAMELA_NO_INSTRUCTIONS: "true",
            }, () => {}),
        ).toEqual({ mode: "full", instructions: true });
    });

    it("keeps both switches independent", () => {
        expect(parseCliOptions(["--no-instructions", "--mode=compact"], {}, () => {})).toEqual({
            mode: "compact",
            instructions: false,
        });
    });

    it("ignores unknown flags and warns on an invalid --mode value", () => {
        const warnings: string[] = [];
        expect(
            parseCliOptions(["--unknown", "--mode=compct", "--no-instructions"], {}, (m) => warnings.push(m)),
        ).toEqual({
            mode: "full",
            instructions: false,
        });
        expect(warnings).toHaveLength(1);
        expect(warnings[0]).toContain('invalid --mode value "compct"');
    });

    it("warns on invalid --mode <value> and keeps parsing later flags", () => {
        const warnings: string[] = [];
        expect(
            parseCliOptions(["--mode", "weird", "--compact"], {}, (m) => warnings.push(m)),
        ).toEqual({ mode: "compact", instructions: true });
        expect(warnings).toHaveLength(1);
        expect(warnings[0]).toContain('invalid --mode "weird"');

        warnings.length = 0;
        expect(
            parseCliOptions(["--mode", "--no-instructions"], {}, (m) => warnings.push(m)),
        ).toEqual({ mode: "full", instructions: false });
        expect(warnings).toHaveLength(1);
        expect(warnings[0]).toContain("invalid --mode");
    });

    it("keeps the environment mode and avoids claiming default when an invalid --mode is ignored", () => {
        const warnings: string[] = [];
        expect(
            parseCliOptions(["--mode=evil"], { SHAMELA_MODE: "compact" }, (m) => warnings.push(m)),
        ).toEqual({ mode: "compact", instructions: true });
        expect(warnings).toHaveLength(1);
        expect(warnings[0]).toContain('invalid --mode value "evil"');
        expect(warnings[0]).not.toContain("default");
    });

    it("warns on an unknown SHAMELA_MODE environment value", () => {
        const warnings: string[] = [];
        expect(
            parseCliOptions([], { SHAMELA_MODE: "fast" }, (m) => warnings.push(m)),
        ).toEqual({ mode: "full", instructions: true });
        expect(warnings).toHaveLength(1);
        expect(warnings[0]).toContain('unknown SHAMELA_MODE="fast"');
    });
});
