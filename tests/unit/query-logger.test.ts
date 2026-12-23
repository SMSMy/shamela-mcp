import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
    detectHostModel,
    isQueryLoggingEnabled,
    logSearchCall,
    resolveQueryLogPath,
} from "../../src/server/queryLogger.js";

describe("queryLogger (PROTOCOL.md session-log)", () => {
    let tmpDir: string;
    let tmpLog: string;
    const oldEnv = { ...process.env };

    beforeEach(() => {
        tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "shamela-query-log-test-"));
        tmpLog = path.join(tmpDir, "queries.jsonl");
        process.env.SHAMELA_QUERY_LOG_PATH = tmpLog;
        delete process.env.SHAMELA_QUERY_LOG;
        delete process.env.SHAMELA_LOG_QUERIES;
        delete process.env.SHAMELA_HOST_MODEL;
    });

    afterEach(() => {
        process.env = { ...oldEnv };
        try {
            fs.rmSync(tmpDir, { recursive: true, force: true });
        } catch {}
    });

    it("is disabled by default and only enabled by explicit opt-in values", () => {
        expect(isQueryLoggingEnabled()).toBe(false);

        for (const off of ["0", "false", "off", "no", "", "disable"]) {
            process.env.SHAMELA_QUERY_LOG = off;
            expect(isQueryLoggingEnabled(), off).toBe(false);
        }
        for (const on of ["1", "true", "on", "yes", " TRUE "]) {
            process.env.SHAMELA_QUERY_LOG = on;
            expect(isQueryLoggingEnabled(), on).toBe(true);
        }

        delete process.env.SHAMELA_QUERY_LOG;
        process.env.SHAMELA_LOG_QUERIES = "yes";
        expect(isQueryLoggingEnabled()).toBe(true);
        process.env.SHAMELA_LOG_QUERIES = "0";
        expect(isQueryLoggingEnabled()).toBe(false);
    });

    it("honours SHAMELA_QUERY_LOG_PATH and otherwise falls back to ~/.shamela-mcp", () => {
        expect(resolveQueryLogPath()).toBe(tmpLog);

        delete process.env.SHAMELA_QUERY_LOG_PATH;
        const resolved = resolveQueryLogPath();
        expect(resolved).toBe(path.join(os.homedir(), ".shamela-mcp", "queries.jsonl"));
        // No hardcoded local training directory may ever be used.
        expect(resolved).not.toContain("Code-backup");
        expect(resolved).not.toContain("التدريب");
    });

    it("records query, tool, timestamp, host_model, count, first_book, and origin=session-log", () => {
        process.env.SHAMELA_QUERY_LOG = "1";
        process.env.SHAMELA_HOST_MODEL = "test-agent-gemini";

        const fakeResult = {
            content: [{ type: "text", text: "Formatted results..." }],
            structuredContent: {
                total_hits: 15,
                results: [
                    {
                        book_id: 1042,
                        book_name: "مجموع الفتاوى",
                        snippet_body: "سري للغاية: لا تسجل نص الصفحة أبدا",
                        snippet_foot: "حاشية",
                    },
                    {
                        book_id: 2005,
                        book_name: "الاعتصام",
                    },
                ],
            },
        };

        logSearchCall(undefined, "shamela_search", { query: "كل بدعة ضلالة" }, fakeResult);

        expect(fs.existsSync(tmpLog)).toBe(true);
        const lines = fs.readFileSync(tmpLog, "utf8").trim().split("\n");
        expect(lines).toHaveLength(1);

        const entry = JSON.parse(lines[0]);
        expect(entry.query).toBe("كل بدعة ضلالة");
        expect(entry.search_query).toBe("كل بدعة ضلالة");
        expect(entry.tool).toBe("shamela_search");
        expect(entry.host_model).toBe("test-agent-gemini");
        expect(entry.result_count).toBe(15);
        expect(entry.first_book).toBe("مجموع الفتاوى");
        expect(entry.first_book_id).toBe(1042);
        expect(entry.origin).toBe("session-log");
        expect(new Date(entry.timestamp).getTime()).not.toBeNaN();

        // STRICT PRIVACY CHECK: Page body and snippet must NEVER be logged
        const rawContent = fs.readFileSync(tmpLog, "utf8");
        expect(rawContent).not.toContain("سري للغاية");
        expect(rawContent).not.toContain("snippet_body");
        expect(rawContent).not.toContain("snippet_foot");
    });

    it("does not write by default or when SHAMELA_QUERY_LOG=0", () => {
        logSearchCall(undefined, "shamela_search", { query: "تجربة إطفاء" }, { structuredContent: { total_hits: 1 } });
        expect(fs.existsSync(tmpLog)).toBe(false);

        process.env.SHAMELA_QUERY_LOG = "0";
        logSearchCall(undefined, "shamela_search", { query: "تجربة إطفاء" }, { structuredContent: { total_hits: 1 } });
        expect(fs.existsSync(tmpLog)).toBe(false);
    });

    it("detects host model from env", () => {
        process.env.SHAMELA_HOST_MODEL = "  my-host/2.0  ";
        expect(detectHostModel()).toBe("my-host/2.0");
    });
});
