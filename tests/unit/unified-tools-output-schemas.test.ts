/**
 * Validate every unified tool (all modes) and every legacy alias through the
 * real MCP server wire validation with a stub backend. This catches fields
 * missing from OUTPUT_SCHEMAS without requiring a local Shamela install.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

import {
    createServer,
    LEGACY_TOOL_ALIASES,
    type Backend,
    type Helper,
} from "../../src/server/index.js";
import type { AuthorRecord, BookRecord, CategoryRecord } from "../../src/server/catalog.js";
import type { PageRow } from "../../src/server/pages.js";

const BOOK_ID = 9942;
const BOOK2_ID = 9943;
const OLD_BOOK_ID = 100;

type StubBook = BookRecord;

function book(
    book_id: number,
    book_name: string,
    book_category: number,
    book_date: number,
    main_author: number,
): StubBook {
    return {
        book_id,
        book_name,
        book_category,
        book_type: 1,
        book_date,
        authors_csv: String(main_author),
        main_author,
        printed: 1,
        group_id: null,
        hidden: 0,
        major_online: 1,
        minor_online: 0,
        major_ondisk: 1,
        minor_ondisk: 0,
        pdf_links: null,
        meta_data: { sub_books: [] },
        parent: null,
    };
}

const books = new Map<number, StubBook>([
    [BOOK_ID, book(BOOK_ID, "الأصول من علم الأصول", 3, 700, 57)],
    [BOOK2_ID, book(BOOK2_ID, "تفسير تجريبي", 3, 700, 58)],
    [OLD_BOOK_ID, book(OLD_BOOK_ID, "كتاب قديم", 1, 350, 58)],
]);

const authors = new Map<number, AuthorRecord>([
    [57, { author_id: 57, author_name: "ابن عثيمين", death_year: 1421, death_text: null }],
    [58, { author_id: 58, author_name: "مؤلف قديم", death_year: 350, death_text: null }],
]);

const categories = new Map<number, CategoryRecord>([
    [1, { category_id: 1, category_name: "الفقه", category_order: 1 }],
    [3, { category_id: 3, category_name: "التفسير", category_order: 2 }],
]);

const rowsByBook = new Map<number, PageRow[]>([
    [
        BOOK_ID,
        [
            { page_id: 17, part: "1", page: 17, number: 1, services_raw: null },
            { page_id: 18, part: "1", page: 18, number: 2, services_raw: null },
            { page_id: 19, part: "1", page: 19, number: 3, services_raw: null },
        ],
    ],
    [
        BOOK2_ID,
        [
            { page_id: 5, part: "1", page: 5, number: 1, services_raw: null },
            { page_id: 6, part: "2", page: 5, number: 2, services_raw: null },
        ],
    ],
]);

const stubCatalog = {
    bookRecord: (id: number) => books.get(id),
    authorRecord: (id: number) => authors.get(id),
    mainAuthorName: (rec: StubBook) =>
        rec.main_author !== null ? (authors.get(rec.main_author)?.author_name ?? null) : null,
    bookAuthors: (rec: StubBook) =>
        rec.main_author !== null ? [authors.get(rec.main_author)].filter(Boolean) : [],
    category: (id: number) => categories.get(id),
    categoryPath: (id: number | null) => {
        const c = id !== null ? categories.get(id) : undefined;
        return c ? [c.category_name] : [];
    },
    isDownloaded: (id: number) => books.has(id),
    confirmOnDisk: (id: number) => books.has(id),
    isFlaggedOnDisk: () => false,
    isSessionDiscovered: () => false,
    downloadedBookIds: () => new Set<number>(books.keys()),
    allBooks: () => books.values(),
    booksInCategory: (cid: number) =>
        Array.from(books.values())
            .filter((b) => b.book_category === cid)
            .map((b) => b.book_id),
    booksByAuthorId: (aid: number) =>
        Array.from(books.values())
            .filter((b) => b.main_author === aid)
            .map((b) => b.book_id),
    bookCount: () => books.size,
};

function findRow(bookId: number, pageId: number): PageRow | undefined {
    return rowsByBook.get(bookId)?.find((r) => r.page_id === pageId);
}

const stubPages = {
    getPageRow: async (bookId: number, pageId: number) => findRow(bookId, pageId) ?? null,
    getPagesRows: async (bookId: number, ids: number[]) =>
        ids.map((id) => findRow(bookId, id) ?? null),
    pageIdsForPrintedPage: async (bookId: number, printed: number) =>
        (rowsByBook.get(bookId) ?? []).filter((r) => r.page === printed).map((r) => r.page_id),
    printedPage: async (bookId: number, pageId: number) => {
        const r = findRow(bookId, pageId);
        if (!r) return null;
        return r.part ? `${r.part}/ ${r.page}` : r.page !== null ? String(r.page) : null;
    },
    printedPages: async (bookId: number, pageIds: number[]) => {
        const out = new Map<number, string | null>();
        for (const id of pageIds) {
            const r = findRow(bookId, id);
            out.set(id, r ? (r.part ? `${r.part}/ ${r.page}` : String(r.page)) : null);
        }
        return out;
    },
    pageCount: async (bookId: number) =>
        bookId === OLD_BOOK_ID ? 10 : (rowsByBook.get(bookId)?.length ?? 0),
    getAncestorChain: async () => [
        { title_id: 1, page_id: 17, parent_id: 0, has_children: false },
    ],
    getPagesRange: async (bookId: number, startPageId: number, count: number) =>
        (rowsByBook.get(bookId) ?? [])
            .filter((r) => r.page_id >= startPageId)
            .slice(0, count),
    getBookParts: async (bookId: number) => {
        const rows = rowsByBook.get(bookId) ?? [];
        if (bookId === BOOK_ID) return [];
        const parts = new Map<string, PageRow[]>();
        for (const r of rows) {
            if (!r.part) continue;
            const list = parts.get(r.part) ?? [];
            list.push(r);
            parts.set(r.part, list);
        }
        return Array.from(parts.entries()).map(([part, list]) => ({
            part,
            page_count: list.length,
            first_page_id: list[0]!.page_id,
            last_page_id: list[list.length - 1]!.page_id,
        }));
    },
    getPageServices: async (bookId: number, pageId: number) =>
        bookId === BOOK_ID && pageId === 17
            ? { ayat: [1], hadeeth: [1], esnad: ["إسناد"], raw: { stub: true } }
            : null,
    getSection: async (bookId: number, titleId: number) => {
        if (bookId !== BOOK_ID || titleId !== 1) return null;
        return {
            title_id: 1,
            parent_id: 0,
            start_page_id: 17,
            end_page_id: 19,
            total_pages: 3,
        };
    },
    allTitleRows: async () => [],
    bookHasContent: async (bookId: number) => bookId !== OLD_BOOK_ID || true,
};

const stubServices = {
    getBooksForKey: async (name: string, keyId: number) => {
        if (name === "tafseer" && keyId === 1) {
            return [{ book_id: BOOK_ID, page_id: 17 }];
        }
        if (name === "hadeeth" && keyId === 1) {
            return [
                { book_id: BOOK_ID, page_id: 17 },
                { book_id: BOOK2_ID, page_id: 5 },
            ];
        }
        return [];
    },
    isEmpty: async (name: string) => name === "hadeeth" && false,
    listInService: async (name: string) => (name === "tafseer" ? [BOOK_ID] : []),
};

const rawPageHit = {
    book_id: BOOK_ID,
    page_id: 17,
    matched_in: ["body"],
    snippet_body: "قال <mark>الكلام</mark>",
    snippet_foot: "حاشية",
    snippet_comment: "تعليق",
};

const stubHelper: Helper = {
    request: async <T = unknown>(cmd: string, params?: unknown): Promise<T> => {
        const p = (params ?? {}) as Record<string, unknown>;
        switch (cmd) {
            case "get_pages_batch": {
                const ids = (p.page_ids as number[]) ?? [];
                return {
                    book_id: p.book_id,
                    results: ids.map((id) => ({
                        page_id: id,
                        found: true,
                        body: `نص الصفحة ${id}`,
                        foot: `حاشية الصفحة ${id}`,
                        comment: "",
                    })),
                } as T;
            }
            case "get_titles_batch": {
                const ids = (p.title_ids as number[]) ?? [];
                return {
                    results: ids.map((id) => ({ title_id: id, title_text: "الباب الأول" })),
                } as T;
            }
            case "get_aya": {
                const id = Number(p.aya_id);
                return {
                    aya_id: id,
                    found: true,
                    body: `نص الآية ${id}`,
                    amiri: `رسم الآية ${id}`,
                    majma: null,
                } as T;
            }
            case "resolve": {
                const type = String(p.type ?? "any");
                return {
                    query: String(p.query ?? ""),
                    normalized_tokens: ["ابن"],
                    books: type === "author" ? [] : [{ id: BOOK_ID, score: 5 }],
                    authors: type === "book" ? [] : [{ id: 57, score: 5 }],
                } as T;
            }
            case "search_books":
                return {
                    query: String(p.query ?? ""),
                    normalized_tokens: ["علم"],
                    offset: 0,
                    total_hits: 1,
                    returned: 1,
                    has_more: false,
                    coverage: { by_book_key: { [String(BOOK_ID)]: 1 }, total_seen: 1 },
                    results: [{ book_id: BOOK_ID, snippet: "<mark>الأصول</mark>" }],
                } as T;
            case "search_authors":
                return {
                    query: String(p.query ?? ""),
                    normalized_tokens: ["ابن"],
                    offset: 0,
                    total_hits: 1,
                    returned: 1,
                    has_more: false,
                    results: [{ author_id: 57, snippet: "<mark>ابن</mark> عثيمين" }],
                } as T;
            case "search_quran":
                return {
                    query: String(p.query ?? ""),
                    normalized_tokens: ["بسم", "الله"],
                    offset: 0,
                    total_hits: 1,
                    returned: 1,
                    has_more: false,
                    results: [{ aya_id: 1, body: "بسم الله", snippet_body: "<mark>بسم الله</mark>" }],
                } as T;
            case "search_pages": {
                const options = (p.options ?? {}) as Record<string, unknown>;
                const q = String(p.query ?? "");
                const results =
                    q === "بلا تخريج"
                        ? [
                              {
                                  ...rawPageHit,
                                  page_id: 18,
                                  matched_in: ["body"],
                                  snippet_body: "نص حديث بلا مفاتيح",
                                  snippet_foot: "",
                              },
                          ]
                        : [rawPageHit];
                return {
                    query: q,
                    normalized_tokens: ["test"],
                    offset: 0,
                    total_hits: 1,
                    returned: 1,
                    has_more: false,
                    scope_count: -1,
                    coverage: {
                        by_book_key: { [String(BOOK_ID)]: 1 },
                        total_seen: 1,
                        at_cap: false,
                        basis: "all_results",
                    },
                    results,
                } as T;
            }
            case "search_phrase":
                return {
                    total_hits: 1,
                    returned: 1,
                    has_more: false,
                    results: [rawPageHit],
                    dropped_tokens: [],
                } as T;
            case "search_boolean":
                return {
                    total_hits: 1,
                    returned: 1,
                    has_more: false,
                    results: [{ ...rawPageHit, matched_terms: ["الوقف"] }],
                } as T;
            default:
                throw new Error(`unexpected helper command: ${cmd}`);
        }
    },
    ping: async () => ({ pong: true as const, java_version: "stub" }),
    ready: async () => ({ pong: true as const, java_version: "stub" }),
    close: () => {},
};

const stubAyaIndex = {
    get: async () => ({ state: "unavailable", reason: "stub" }),
    resetBudget: () => {},
};

const stubBackend = {
    helper: stubHelper,
    catalog: stubCatalog,
    pages: stubPages,
    services: stubServices,
    ayaIndex: stubAyaIndex,
    paths: { installRoot: "stub", database: "stub", app: "stub" },
} as unknown as Backend;

interface CallResult {
    isError?: boolean;
    structuredContent?: Record<string, unknown>;
    content: Array<{ type: string; text?: string }>;
}

async function connect(mode: "full" | "compact" = "full"): Promise<{ client: Client; close: () => Promise<void> }> {
    const server = createServer(async () => stubBackend, undefined, undefined, { mode });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "unified-tools-output-schema-test", version: "1.0.0" }, { capabilities: {} });
    await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
    return { client, close: () => client.close() };
}

let client: Client;

beforeAll(async () => {
    client = (await connect("full")).client;
});

afterAll(async () => {
    await client.close();
});

describe("unified tools output schemas across all modes (stub backend, real MCP wire)", () => {
    const cases: Array<{
        label: string;
        name: string;
        args: Record<string, unknown>;
        check?: (sc: Record<string, unknown>) => void;
    }> = [
        {
            label: "shamela_read single page",
            name: "shamela_read",
            args: { book_id: BOOK_ID, page_id: 17, response_format: "json" },
            check: (sc) => {
                expect(sc.body).toContain("نص الصفحة 17");
                expect((sc.containing_titles as unknown[]).length).toBe(1);
            },
        },
        {
            label: "shamela_read single page with services",
            name: "shamela_read",
            args: { book_id: BOOK_ID, page_id: 17, include_services: true, response_format: "json" },
            check: (sc) => {
                expect(sc.has_services).toBe(true);
                expect(sc.hadeeth).toEqual([1]);
                expect(sc.services).toBeDefined();
            },
        },
        {
            label: "shamela_read printed_page unique",
            name: "shamela_read",
            args: { book_id: BOOK_ID, printed_page: 17, part: "1", response_format: "json" },
            check: (sc) => {
                expect(sc.page_id).toBe(17);
                expect(sc.resolved_from_printed_page).toBe(true);
                expect(sc.requested_printed_page).toBe(17);
            },
        },
        {
            label: "shamela_read printed_page ambiguous",
            name: "shamela_read",
            args: { book_id: BOOK2_ID, printed_page: 5, response_format: "json" },
            check: (sc) => {
                expect(sc.ambiguous).toBe(true);
                expect((sc.matches as unknown[]).length).toBe(2);
                expect(sc.note).toBeTruthy();
            },
        },
        {
            label: "shamela_read range",
            name: "shamela_read",
            args: { book_id: BOOK_ID, start_page_id: 17, count: 2, response_format: "json" },
            check: (sc) => {
                expect((sc.pages as unknown[]).length).toBe(2);
            },
        },
        {
            label: "shamela_read section",
            name: "shamela_read",
            args: { book_id: BOOK_ID, title_id: 1, response_format: "json" },
            check: (sc) => {
                expect(sc.title_text).toBe("الباب الأول");
                expect((sc.pages as unknown[]).length).toBe(3);
            },
        },
        {
            label: "shamela_read batch",
            name: "shamela_read",
            args: {
                pages: [
                    { book_id: BOOK_ID, page_id: 17 },
                    { book_id: BOOK2_ID, page_id: 5 },
                ],
                response_format: "json",
            },
            check: (sc) => {
                expect(sc.returned).toBe(2);
                const pages = sc.pages as Array<Record<string, unknown>>;
                expect(pages.every((p) => typeof p.citation === "string" && p.citation.length > 0)).toBe(true);
                expect(pages.every((p) => typeof p.body === "string" && p.body.length > 0)).toBe(true);
                expect(pages.every((p) => typeof p.foot === "string")).toBe(true);
            },
        },
        {
            label: "shamela_tafsir texts (default)",
            name: "shamela_tafsir",
            args: { aya_id: 1, max_sources: 2, response_format: "json" },
            check: (sc) => {
                expect(sc.aya_id).toBe(1);
                expect((sc.sources as unknown[]).length).toBe(1);
            },
        },
        {
            label: "shamela_tafsir coverage",
            name: "shamela_tafsir",
            args: { mode: "coverage", aya_id: 1, limit: 10, response_format: "json" },
            check: (sc) => {
                expect((sc.books as unknown[]).length).toBeGreaterThanOrEqual(1);
                expect(sc.totals).toBeDefined();
            },
        },
        {
            label: "shamela_tafsir curated",
            name: "shamela_tafsir",
            args: { mode: "curated", aya_id: 1, downloaded_only: false, response_format: "json" },
            check: (sc) => {
                expect(sc.total).toBe(1);
                expect((sc.results as unknown[]).length).toBe(1);
            },
        },
        {
            label: "shamela_find all (default)",
            name: "shamela_find",
            args: { query: "ابن عثيمين", response_format: "json" },
            check: (sc) => {
                expect((sc.authors as unknown[]).length).toBe(1);
                expect((sc.books as unknown[]).length).toBe(1);
            },
        },
        {
            label: "shamela_find books",
            name: "shamela_find",
            args: {
                target: "books",
                query: "الأصول",
                scope: { downloaded_only: true },
                options: { morphology: true },
                limit: 5,
                offset: 0,
                response_format: "json",
            },
            check: (sc) => {
                expect(sc.total_hits).toBe(1);
                expect((sc.results as unknown[]).length).toBe(1);
            },
        },
        {
            label: "shamela_find authors",
            name: "shamela_find",
            args: { target: "authors", query: "ابن", options: { wildcards: true }, response_format: "json" },
            check: (sc) => {
                expect(sc.total_hits).toBe(1);
                expect((sc.results as unknown[]).length).toBe(1);
            },
        },
        {
            label: "shamela_list_books downloaded (default)",
            name: "shamela_list_books",
            args: { limit: 5, offset: 0, response_format: "json" },
            check: (sc) => {
                expect((sc.books as unknown[]).length).toBe(3);
                expect(sc.total).toBe(3);
            },
        },
        {
            label: "shamela_list_books temporal",
            name: "shamela_list_books",
            args: { composed_from: 300, composed_to: 400, downloaded_only: true, limit: 5, response_format: "json" },
            check: (sc) => {
                expect((sc.books as unknown[]).length).toBe(1);
                expect(sc.filter).toBeDefined();
            },
        },
        {
            label: "shamela_quran search",
            name: "shamela_quran",
            args: { query: "بسم الله", limit: 5, offset: 0, response_format: "json" },
            check: (sc) => {
                expect(sc.total_hits).toBe(1);
                expect((sc.results as unknown[]).length).toBe(1);
            },
        },
        {
            label: "shamela_quran single by aya_id",
            name: "shamela_quran",
            args: { aya_id: 1, response_format: "json" },
            check: (sc) => {
                expect(sc.aya_id).toBe(1);
                expect(sc.body).toBe("نص الآية 1");
            },
        },
        {
            label: "shamela_quran single by surah+aya",
            name: "shamela_quran",
            args: { surah: 1, aya: 1, response_format: "json" },
            check: (sc) => {
                expect(sc.aya_id).toBe(1);
            },
        },
        {
            label: "shamela_quran range",
            name: "shamela_quran",
            args: { aya_from: 1, aya_to: 3, response_format: "json" },
            check: (sc) => {
                expect(sc.mode).toBe("range");
                expect(sc.count).toBe(3);
                expect((sc.ayat as unknown[]).length).toBe(3);
            },
        },
        {
            label: "shamela_hadith query",
            name: "shamela_hadith",
            args: { query: "الحديث", max_pages_scanned: 2, limit: 2, response_format: "json" },
            check: (sc) => {
                expect((sc.matches as unknown[]).length).toBe(1);
                expect((sc.takhrij as unknown[]).length).toBe(1);
            },
        },
        {
            label: "shamela_hadith query with empty takhrij explains the missing linkage",
            name: "shamela_hadith",
            args: { query: "بلا تخريج", max_pages_scanned: 2, limit: 2, response_format: "json" },
            check: (sc) => {
                expect((sc.matches as unknown[]).length).toBe(1);
                expect(sc.takhrij).toEqual([]);
                expect(String(sc.takhrij_note)).toContain("hadeeth.db");
            },
        },
        {
            label: "shamela_hadith hadith_key",
            name: "shamela_hadith",
            args: { hadith_key: 1, downloaded_only: false, response_format: "json" },
            check: (sc) => {
                expect(sc.hadith_key).toBe(1);
                expect((sc.results as unknown[]).length).toBe(2);
            },
        },
        {
            label: "shamela_get_book default (no parts)",
            name: "shamela_get_book",
            args: { book_id: BOOK_ID, response_format: "json" },
            check: (sc) => {
                expect(sc.book_name).toBe("الأصول من علم الأصول");
                expect(sc.parts).toBeUndefined();
            },
        },
        {
            label: "shamela_get_book include_parts=true",
            name: "shamela_get_book",
            args: { book_id: BOOK2_ID, include_parts: true, response_format: "json" },
            check: (sc) => {
                expect(sc.is_multi_volume).toBe(true);
                expect(sc.parts).toBeDefined();
                expect((sc.parts as unknown[]).length).toBe(2);
                expect(sc.total_pages).toBe(2);
            },
        },
    ];

    for (const c of cases) {
        it(`${c.label} passes outputSchema validation`, async () => {
            const result = (await client.callTool({ name: c.name, arguments: c.args })) as CallResult;
            expect(result.isError, result.content[0]?.text ?? "").toBeFalsy();
            expect(result.structuredContent).toBeDefined();
            c.check?.(result.structuredContent!);
        });
    }
});

describe("compact mode legacy aliases (shamela_call)", () => {
    let compactClient: Client;

    beforeAll(async () => {
        compactClient = (await connect("compact")).client;
    });

    afterAll(async () => {
        await compactClient.close();
    });

    it("exposes exactly the two compact meta-tools", async () => {
        const listed = await compactClient.listTools();
        expect(listed.tools.map((t) => t.name).sort()).toEqual(["shamela_call", "shamela_describe"]);
    });

    const legacyArgs: Record<string, Record<string, unknown>> = {
        shamela_search_pages: { query: "الكلام", scope: { book_ids: [BOOK_ID] } },
        shamela_search_phrase: { query: "الكلام لغة", scope: { book_ids: [BOOK_ID] } },
        shamela_search_exact: {
            query: "عِلْم",
            preserve: { preserve_diacritics: true },
            scope: { book_ids: [BOOK_ID] },
        },
        shamela_search_boolean: {
            all_of: ["الوقف"],
            any_of: ["المسجد"],
            scope: { book_ids: [BOOK_ID] },
        },
        shamela_get_page: { book_id: BOOK_ID, page_id: 17 },
        shamela_get_pages_range: { book_id: BOOK_ID, start_page_id: 17, count: 2 },
        shamela_get_book_section: { book_id: BOOK_ID, title_id: 1 },
        shamela_get_page_services: { book_id: BOOK_ID, page_id: 17 },
        shamela_get_tafseer_texts: { aya_id: 1, max_sources: 2 },
        shamela_list_tafsirs_for_aya: { aya_id: 1 },
        shamela_get_tafseer_of_aya: { aya_id: 1 },
        shamela_resolve: { query: "ابن عثيمين" },
        shamela_search_books: { query: "علم" },
        shamela_search_authors: { query: "ابن" },
        shamela_list_downloaded_books: { limit: 5 },
        shamela_books_by_period: { composed_from: 600, composed_to: 700 },
        shamela_search_quran: { query: "بسم الله" },
        shamela_get_aya: { aya_id: 1 },
        shamela_search_hadith: { query: "الحديث", max_pages_scanned: 2 },
        shamela_get_books_for_hadith: { hadith_key: 1 },
        shamela_get_book_parts: { book_id: BOOK2_ID },
    };

    it("maps every declared legacy alias to a working unified tool", async () => {
        expect(Object.keys(LEGACY_TOOL_ALIASES).sort()).toEqual(Object.keys(legacyArgs).sort());
        for (const name of Object.keys(legacyArgs)) {
            const result = (await compactClient.callTool({
                name: "shamela_call",
                arguments: { tool: name, arguments: { ...legacyArgs[name], response_format: "json" } },
            })) as CallResult;
            expect(result.isError, `${name}: ${result.content[0]?.text ?? ""}`).toBeFalsy();
            expect(result.structuredContent, `${name} returned no structured content`).toBeDefined();
        }
    });

    it("shamela_describe reports the canonical tool and note for aliases", async () => {
        const result = (await compactClient.callTool({
            name: "shamela_describe",
            arguments: { tool: "shamela_get_page" },
        })) as CallResult;
        expect(result.isError, result.content[0]?.text ?? "").toBeFalsy();
        const sc = result.structuredContent as { name: string; note?: string; inputSchema: unknown };
        expect(sc.name).toBe("shamela_read");
        expect(sc.note).toContain("legacy alias");
        expect(sc.inputSchema).toBeDefined();
    });
});
