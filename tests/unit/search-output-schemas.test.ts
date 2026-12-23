/**
 * Validate every shamela_search mode's response against the unified output
 * schema through the real MCP server validation path — without needing a
 * local Shamela install. This catches a field emitted by one mode but missing
 * from OUTPUT_SCHEMAS.shamela_search (which would fail under
 * additionalProperties: false in production).
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

import {
    createServer,
    type Backend,
    type Helper,
} from "../../src/server/index.js";

const BOOK_ID = 9942;
const PAGE_ID = 17;

const bookRecord = {
    book_id: BOOK_ID,
    book_name: "الأصول من علم الأصول",
    book_category: 1,
    book_date: 700,
    main_author: 57,
    authors: [57],
    major_ondisk: 1,
};

const rawPageHit = {
    book_id: BOOK_ID,
    page_id: PAGE_ID,
    matched_in: ["body", "foot"],
    snippet_body: "قال <mark>الكلام</mark>",
    snippet_foot: "حاشية",
    snippet_comment: "تعليق",
};

const searchPagesEnvelope = (query: string) => ({
    query,
    normalized_tokens: ["test"],
    offset: 0,
    total_hits: 1,
    returned: 1,
    has_more: true,
    next_offset: 1,
    scope_count: -1,
    coverage: {
        by_book_key: { [String(BOOK_ID)]: 1 },
        total_seen: 1,
        at_cap: false,
        basis: "all_results",
    },
    results: [rawPageHit],
});

const stubHelper: Helper = {
    request: async <T = unknown>(cmd: string, params?: unknown): Promise<T> => {
        const p = (params ?? {}) as Record<string, unknown>;
        switch (cmd) {
            case "search_pages": {
                const options = (p.options ?? {}) as Record<string, unknown>;
                const q = String(p.query ?? "");
                if (options.skip_coverage === true) {
                    // Exact stage-1 or boolean subquery probe.
                    return {
                        query: q,
                        normalized_tokens: ["test"],
                        offset: 0,
                        total_hits: 1,
                        returned: 1,
                        has_more: false,
                        scope_count: -1,
                        coverage: searchPagesEnvelope(q).coverage,
                        results: [rawPageHit],
                    } as T;
                }
                return searchPagesEnvelope(q) as T;
            }
            case "search_phrase":
                return {
                    total_hits: 1,
                    returned: 1,
                    has_more: true,
                    next_offset: 1,
                    results: [rawPageHit],
                    dropped_tokens: ["extra"],
                } as T;
            case "search_boolean":
                return {
                    total_hits: 1,
                    returned: 1,
                    has_more: true,
                    next_offset: 1,
                    results: [{ ...rawPageHit, matched_terms: ["الوقف"] }],
                } as T;
            case "get_pages_batch":
                return {
                    book_id: BOOK_ID,
                    results: [
                        {
                            page_id: PAGE_ID,
                            found: true,
                            body: "قال عِلْم بالكسر",
                            foot: "حاشية",
                            comment: "",
                        },
                    ],
                } as T;
            default:
                throw new Error(`unexpected helper command: ${cmd}`);
        }
    },
    ping: async () => ({ pong: true as const, java_version: "stub" }),
    ready: async () => ({ pong: true as const, java_version: "stub" }),
    close: () => {},
};

const stubCatalog = {
    downloadedBookIds: () => new Set<number>([BOOK_ID]),
    bookRecord: (id: number) => (id === BOOK_ID ? bookRecord : undefined),
    mainAuthorName: () => "ابن عثيمين",
    categoryPath: () => ["الفقه"],
    isDownloaded: () => true,
    confirmOnDisk: () => true,
};

const stubPages = {
    printedPages: async (_bookId: number, pageIds: number[]) =>
        new Map(pageIds.map((id) => [id, String(id)])),
    printedPage: async (_bookId: number, pageId: number) => String(pageId),
};

const stubBackend = {
    helper: stubHelper,
    catalog: stubCatalog,
    pages: stubPages,
    services: {},
    ayaIndex: {},
    paths: {},
} as unknown as Backend;

let client: Client;

beforeAll(async () => {
    const server = createServer(async () => stubBackend);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: "search-output-schema-test", version: "1.0.0" }, { capabilities: {} });
    await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
});

afterAll(async () => {
    await client.close();
});

interface CallResult {
    isError?: boolean;
    structuredContent?: Record<string, unknown>;
    content: Array<{ type: string; text?: string }>;
}

describe("shamela_search output schema across all five modes (stub backend, real MCP wire)", () => {
    const cases: Array<{
        label: string;
        args: Record<string, unknown>;
        check: (sc: Record<string, unknown>) => void;
    }> = [
        {
            label: "pages",
            args: { query: "الكلام", limit: 3, response_format: "json" },
            check: (sc) => {
                expect(sc.total_hits).toBe(1);
                expect(sc.results).toHaveLength(1);
                expect(sc.coverage).toBeDefined();
            },
        },
        {
            label: "phrase",
            args: { mode: "phrase", query: "خيار المجلس", limit: 3, response_format: "json" },
            check: (sc) => {
                expect(sc.mode).toBe("phrase");
                expect(sc.dropped_tokens).toEqual(["extra"]);
            },
        },
        {
            label: "near",
            args: {
                mode: "near",
                query: "بيع قبض",
                distance: 5,
                options: { search_in: ["body", "foot"] },
                limit: 3,
                response_format: "json",
            },
            check: (sc) => {
                expect(sc.mode).toBe("near");
                expect(sc.distance).toBe(5);
            },
        },
        {
            label: "exact",
            args: {
                mode: "exact",
                query: "عِلْم",
                options: { preserve_diacritics: true },
                limit: 3,
                response_format: "json",
            },
            check: (sc) => {
                expect(sc.preserve).toEqual({
                    preserve_diacritics: true,
                    preserve_hamza: false,
                    preserve_digits: false,
                });
                expect(sc.results).toHaveLength(1);
            },
        },
        {
            label: "boolean",
            args: {
                mode: "boolean",
                all_of: ["الوقف"],
                any_of: ["المسجد"],
                none_of: ["البيع"],
                limit: 3,
                response_format: "json",
            },
            check: (sc) => {
                expect(sc.all_of).toEqual(["الوقف"]);
                expect(sc.total_in_window).toBe(1);
                expect(Array.isArray(sc.subqueries)).toBe(true);
            },
        },
    ];

    for (const c of cases) {
        it(`${c.label} response passes the unified outputSchema validation`, async () => {
            const result = (await client.callTool({
                name: "shamela_search",
                arguments: c.args,
            })) as CallResult;
            expect(result.isError, result.content[0]?.text ?? "").toBeFalsy();
            expect(result.structuredContent).toBeDefined();
            c.check(result.structuredContent!);
        });
    }
});
