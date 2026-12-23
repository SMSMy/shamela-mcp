/**
 * Local query logging for search tools in shamela-mcp.
 * Conforms to PROTOCOL.md §الأصول (:48-56) for collecting real user queries
 * with origin="session-log".
 *
 * Privacy & Safety guarantees:
 * - Strictly local append-only JSONL. Zero network calls.
 * - Zero logging of page content, matn, footnotes, or snippets.
 * - Only search queries, timestamps, tool names, host model, hit counts,
 *   and first book identity are recorded.
 * - Non-blocking / non-failing: any logging error is swallowed so searches
 *   are NEVER interrupted or slowed down.
 * - Can be enabled explicitly by setting SHAMELA_QUERY_LOG=1 (or true/on/yes).
 */

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

export interface QueryLogEntry {
    timestamp: string;
    query: string;
    search_query: string;
    tool: string;
    host_model: string;
    result_count: number;
    first_book: string | null;
    first_book_id: number | null;
    origin: "session-log";
}

/**
 * Returns whether query logging is enabled.
 * Default: false (opt-in), unless SHAMELA_QUERY_LOG or SHAMELA_LOG_QUERIES is
 * explicitly set to 1/true/on/yes.
 */
export function isQueryLoggingEnabled(): boolean {
    const flag = (process.env.SHAMELA_QUERY_LOG ?? process.env.SHAMELA_LOG_QUERIES ?? "")
        .trim()
        .toLowerCase();
    return flag === "1" || flag === "true" || flag === "on" || flag === "yes";
}

/**
 * Resolves the destination file path for query logging.
 * Priority:
 * 1. Env var SHAMELA_QUERY_LOG_PATH
 * 2. Fallback: "~/.shamela-mcp/queries.jsonl"
 */
export function resolveQueryLogPath(): string {
    if (process.env.SHAMELA_QUERY_LOG_PATH?.trim()) {
        return path.resolve(process.env.SHAMELA_QUERY_LOG_PATH);
    }

    const fallbackDir = path.join(os.homedir(), ".shamela-mcp");
    return path.join(fallbackDir, "queries.jsonl");
}

/**
 * Detects the host client or model.
 */
export function detectHostModel(server?: McpServer): string {
    if (process.env.SHAMELA_HOST_MODEL?.trim()) {
        return process.env.SHAMELA_HOST_MODEL.trim();
    }
    if (process.env.MCP_HOST_MODEL?.trim()) {
        return process.env.MCP_HOST_MODEL.trim();
    }
    try {
        const client = server?.server?.getClientVersion();
        if (client?.name) {
            return client.version ? `${client.name}/${client.version}` : client.name;
        }
    } catch {}
    return "unknown";
}

/**
 * Extracts query string from search tool input args.
 */
function extractQueryString(args: unknown): string {
    if (!args || typeof args !== "object") return "";
    const a = args as Record<string, unknown>;
    if (typeof a.query === "string") return a.query;
    if (typeof a.hadith === "string") return a.hadith;
    if (typeof a.phrase === "string") return a.phrase;

    // For shamela_search_boolean
    const parts: string[] = [];
    if (Array.isArray(a.all_of) && a.all_of.length > 0) {
        parts.push(a.all_of.filter((x) => typeof x === "string").join(" "));
    }
    if (Array.isArray(a.any_of) && a.any_of.length > 0) {
        parts.push(a.any_of.filter((x) => typeof x === "string").join(" | "));
    }
    if (parts.length > 0) return parts.join(" ");

    return "";
}

/**
 * Inspects tool result to extract hit count and first selected book.
 * Strictly avoids capturing any page body or snippet text.
 */
function extractResultStats(result: unknown): { count: number; firstBook: string | null; firstBookId: number | null } {
    if (!result || typeof result !== "object") {
        return { count: 0, firstBook: null, firstBookId: null };
    }

    const res = result as Record<string, unknown>;
    const structured = (res.structuredContent ?? res) as Record<string, unknown>;

    // Total count derivation
    let count = 0;
    if (typeof structured.total_hits === "number") {
        count = structured.total_hits;
    } else if (typeof structured.total === "number") {
        count = structured.total;
    } else if (typeof structured.total_count === "number") {
        count = structured.total_count;
    } else if (Array.isArray(structured.results)) {
        count = structured.results.length;
    }

    // First selected book derivation
    let firstBook: string | null = null;
    let firstBookId: number | null = null;

    if (Array.isArray(structured.results) && structured.results.length > 0) {
        const first = structured.results[0] as Record<string, unknown>;
        if (first && typeof first === "object") {
            if (typeof first.book_name === "string" && first.book_name.trim()) {
                firstBook = first.book_name.trim();
            } else if (typeof first.title === "string" && first.title.trim()) {
                firstBook = first.title.trim();
            } else if (typeof first.book_title === "string" && first.book_title.trim()) {
                firstBook = first.book_title.trim();
            } else if (typeof first.sura_name === "string" && first.sura_name.trim()) {
                firstBook = `سورة ${first.sura_name.trim()}`;
            }

            if (typeof first.book_id === "number") {
                firstBookId = first.book_id;
            }
        }
    }

    return { count, firstBook, firstBookId };
}

/**
 * Logs a single search query execution to JSONL file.
 * Non-throwing: silently succeeds or fails without disturbing caller.
 */
export function logSearchCall(server: McpServer | undefined, toolName: string, args: unknown, result: unknown): void {
    if (!isQueryLoggingEnabled()) return;

    try {
        const queryText = extractQueryString(args);
        // Do not log completely empty queries if not meaningful
        if (!queryText && !args) return;

        const { count, firstBook, firstBookId } = extractResultStats(result);
        const hostModel = detectHostModel(server);
        const now = new Date().toISOString();

        const entry: QueryLogEntry = {
            timestamp: now,
            query: queryText,
            search_query: queryText,
            tool: toolName,
            host_model: hostModel,
            result_count: count,
            first_book: firstBook,
            first_book_id: firstBookId,
            origin: "session-log",
        };

        const logFile = resolveQueryLogPath();
        const dir = path.dirname(logFile);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }

        const line = JSON.stringify(entry) + "\n";
        fs.appendFileSync(logFile, line, { encoding: "utf8" });
    } catch (err) {
        // Intentionally silent so search is never degraded or aborted
        if (process.env.DEBUG_SHAMELA_LOG) {
            process.stderr.write(`[shamela-mcp query-logger error] ${String(err)}\n`);
        }
    }
}
