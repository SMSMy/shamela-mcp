import { describe, it, expect, vi } from "vitest";

import type { Catalog } from "../../src/server/catalog.js";
import { ShamelaError } from "../../src/server/errors.js";
import type { Helper } from "../../src/server/helper.js";
import type { PageRow, PageStore } from "../../src/server/pages.js";
import { getBookInput, runGetBook } from "../../src/server/tools/getBook.js";
import { getBookSectionInput, runGetBookSection } from "../../src/server/tools/getBookSection.js";
import { getPagesRangeInput, runGetPagesRange } from "../../src/server/tools/getPagesRange.js";
import { validateFindInput, findInput } from "../../src/server/tools/find.js";
import { validateHadithInput, hadithInput } from "../../src/server/tools/hadith.js";
import { validateListBooksInput, listBooksInput } from "../../src/server/tools/listBooks.js";
import { validateQuranInput, quranInput } from "../../src/server/tools/quran.js";
import { parsePrintedPage, readInput, runRead, validateReadInput } from "../../src/server/tools/read.js";
import { validateTafsirInput, tafsirInput } from "../../src/server/tools/tafsir.js";

function expectBadArg(fn: () => unknown, fragment: string): void {
    let err: unknown;
    try {
        fn();
    } catch (e) {
        err = e;
    }
    expect(err).toBeInstanceOf(ShamelaError);
    expect((err as ShamelaError).code).toBe("BAD_ARG");
    expect((err as ShamelaError).message).toContain(fragment);
}

async function expectShamelaCode(promise: Promise<unknown>, code: string, fragment?: string): Promise<void> {
    let err: unknown;
    try {
        await promise;
    } catch (e) {
        err = e;
    }
    expect(err).toBeInstanceOf(ShamelaError);
    expect((err as ShamelaError).code).toBe(code);
    if (fragment) expect((err as ShamelaError).message).toContain(fragment);
}

describe("shamela_read parameter validation", () => {
    it("rejects conflicting read modes and options before touching a backend", () => {
        expectBadArg(
            () => validateReadInput(readInput.parse({ book_id: 1, page_id: 2, printed_page: 3 })),
            "either `page_id` or `printed_page`",
        );
        expectBadArg(
            () => validateReadInput(readInput.parse({ book_id: 1, start_page_id: 2, title_id: 3 })),
            "`start_page_id` cannot be combined with `title_id`",
        );
        expectBadArg(
            () =>
                validateReadInput(
                    readInput.parse({ book_id: 1, pages: [{ book_id: 1, page_id: 2 }] }),
                ),
            "cannot be combined with `pages`",
        );
        expectBadArg(
            () =>
                validateReadInput(
                    readInput.parse({ pages: [{ book_id: 1, page_id: 2 }], body_part: 2 }),
                ),
            "only valid for single-page reads",
        );
        expectBadArg(
            () => validateReadInput(readInput.parse({ book_id: 1, page_id: 2, count: 5 })),
            "`count` is only valid with start_page_id",
        );
        expectBadArg(
            () => validateReadInput(readInput.parse({ book_id: 1, title_id: 2, count: 5 })),
            "`count` is only valid with start_page_id",
        );
        expectBadArg(
            () => validateReadInput(readInput.parse({ book_id: 1, page_id: 2, max_pages: 5 })),
            "`max_pages` is only valid with title_id",
        );
        expectBadArg(
            () => validateReadInput(readInput.parse({ book_id: 1, start_page_id: 2, max_pages: 5 })),
            "`max_pages` is only valid with title_id",
        );
        expectBadArg(
            () => validateReadInput(readInput.parse({ book_id: 1, page_id: 2, part: "1" })),
            "`part` is only valid with printed_page",
        );
        expectBadArg(
            () => validateReadInput(readInput.parse({ book_id: 1 })),
            "Provide one read mode",
        );
        expectBadArg(
            () => validateReadInput(readInput.parse({ page_id: 2 })),
            "`book_id` is required",
        );
        expectBadArg(
            () => validateReadInput(readInput.parse({ book_id: 1, printed_page: "abc" })),
            "printed_page",
        );
        expectBadArg(
            () =>
                validateReadInput(
                    readInput.parse({ book_id: 1, printed_page: "1/ 17", part: "2" }),
                ),
            "conflicts with the part",
        );
        expectBadArg(
            () => validateReadInput(readInput.parse({ book_id: 1, page_id: 2, around_radius: 120 })),
            "`around_radius` is only valid with `around_phrase`",
        );
    });

    it("accepts each valid single-purpose form", () => {
        expect(() => validateReadInput(readInput.parse({ book_id: 1, page_id: 2 }))).not.toThrow();
        expect(() =>
            validateReadInput(readInput.parse({ book_id: 1, page_id: 2, around_phrase: "الكلام", around_radius: 120 })),
        ).not.toThrow();
        expect(() =>
            validateReadInput(readInput.parse({ book_id: 1, printed_page: "1/ 17" })),
        ).not.toThrow();
        expect(() =>
            validateReadInput(readInput.parse({ book_id: 1, start_page_id: 2 })),
        ).not.toThrow();
        expect(() =>
            validateReadInput(readInput.parse({ book_id: 1, title_id: 2, max_pages: 10 })),
        ).not.toThrow();
        expect(() =>
            validateReadInput(
                readInput.parse({ pages: [{ book_id: 1, page_id: 2 }], keep_html: true }),
            ),
        ).not.toThrow();
    });

    it("caps batch reads at 8 pages in the schema", () => {
        const nine = Array.from({ length: 9 }, (_, i) => ({ book_id: 1, page_id: i + 1 }));
        expect(() => readInput.parse({ pages: nine })).toThrow();
        expect(parsePrintedPage("٢/ ١٧")).toEqual({ printed: 17, derivedPart: "2" });
        expect(parsePrintedPage(17)).toEqual({ printed: 17, derivedPart: null });
    });
});

describe("shamela_tafsir / find / list_books / quran / hadith parameter validation", () => {
    it("rejects tafsir mode conflicts", () => {
        expectBadArg(() => validateTafsirInput(tafsirInput.parse({})), "Provide either");
        expectBadArg(
            () => validateTafsirInput(tafsirInput.parse({ aya_id: 1, surah: 1, aya: 1 })),
            "not both",
        );
        expectBadArg(() => validateTafsirInput(tafsirInput.parse({ surah: 1 })), "`surah` requires `aya`");
        expectBadArg(
            () => validateTafsirInput(tafsirInput.parse({ mode: "coverage", aya_id: 1, book_ids: [1] })),
            "`book_ids` is only valid with mode='texts'",
        );
        expectBadArg(
            () => validateTafsirInput(tafsirInput.parse({ aya_id: 1, limit: 5 })),
            "`limit` is only valid with mode='coverage'",
        );
        expectBadArg(
            () => validateTafsirInput(tafsirInput.parse({ mode: "coverage", aya_id: 1, downloaded_only: true })),
            "`downloaded_only` is only valid with mode='curated'",
        );
        expect(() =>
            validateTafsirInput(tafsirInput.parse({ mode: "texts", surah: 2, aya: 255, max_sources: 2 })),
        ).not.toThrow();
        expect(() =>
            validateTafsirInput(tafsirInput.parse({ mode: "coverage", aya_id: 262, limit: 10, offset: 0 })),
        ).not.toThrow();
        expect(() =>
            validateTafsirInput(tafsirInput.parse({ mode: "curated", aya_id: 262, downloaded_only: false })),
        ).not.toThrow();
        expectBadArg(
            () => validateTafsirInput(tafsirInput.parse({ surah: 1, aya: 8 })),
            "out of range",
        );
        expect(() => validateTafsirInput(tafsirInput.parse({ surah: 1, aya: 7 }))).not.toThrow();
    });

    it("rejects find target/option conflicts", () => {
        expectBadArg(
            () => validateFindInput(findInput.parse({ query: "x", target: "books", type: "book" })),
            "`type` is only valid with target='all'",
        );
        expectBadArg(
            () => validateFindInput(findInput.parse({ query: "x", target: "all", scope: { author_ids: [1] } })),
            "`scope` is only valid with target='books'",
        );
        expectBadArg(
            () => validateFindInput(findInput.parse({ query: "x", target: "authors", scope: { author_ids: [1] } })),
            "`scope` is only valid with target='books'",
        );
        expectBadArg(
            () => validateFindInput(findInput.parse({ query: "x", target: "all", options: { morphology: true } })),
            "`options` is only valid with target='books' or target='authors'",
        );
        expectBadArg(
            () => validateFindInput(findInput.parse({ query: "x", target: "all", offset: 2 })),
            "`offset` is only valid with target='books' or target='authors'",
        );
        expectBadArg(
            () => validateFindInput(findInput.parse({ query: "x", target: "all", limit: 21 })),
            "between 1 and 20",
        );
        expect(() =>
            validateFindInput(findInput.parse({ query: "x", target: "all", type: "author" })),
        ).not.toThrow();
        expect(() =>
            validateFindInput(
                findInput.parse({
                    query: "x",
                    target: "books",
                    scope: { downloaded_only: true },
                    options: { morphology: true },
                    limit: 10,
                    offset: 2,
                }),
            ),
        ).not.toThrow();
        expect(() =>
            validateFindInput(findInput.parse({ query: "x", target: "authors", options: { wildcards: true } })),
        ).not.toThrow();
    });

    it("rejects downloaded_only without a temporal filter in list_books", () => {
        expectBadArg(
            () => validateListBooksInput(listBooksInput.parse({ downloaded_only: false })),
            "`downloaded_only` is only valid with a temporal filter",
        );
        expect(() =>
            validateListBooksInput(listBooksInput.parse({ category_id: 1, limit: 5 })),
        ).not.toThrow();
        expect(() =>
            validateListBooksInput(listBooksInput.parse({ composed_from: 600, downloaded_only: true })),
        ).not.toThrow();
        expect(() =>
            validateListBooksInput(listBooksInput.parse({ died_to: 700 })),
        ).not.toThrow();
        expectBadArg(
            () => validateListBooksInput(listBooksInput.parse({ composed_from: 700, composed_to: 600 })),
            "`composed_from` must be less than or equal to `composed_to`",
        );
        expectBadArg(
            () => validateListBooksInput(listBooksInput.parse({ died_from: 800, died_to: 700 })),
            "`died_from` must be less than or equal to `died_to`",
        );
    });

    it("rejects conflicting quran locators and overlong ranges", () => {
        expectBadArg(() => validateQuranInput(quranInput.parse({})), "Provide `query`");
        expectBadArg(
            () => validateQuranInput(quranInput.parse({ query: "x", aya_id: 1 })),
            "cannot be combined with verse locators",
        );
        expectBadArg(
            () => validateQuranInput(quranInput.parse({ aya_id: 1, surah: 1, aya: 1 })),
            "Provide either `aya_id` or `surah` + `aya`",
        );
        expectBadArg(() => validateQuranInput(quranInput.parse({ surah: 1 })), "`surah` requires `aya`");
        expectBadArg(() => validateQuranInput(quranInput.parse({ aya: 1 })), "`aya` requires `surah`");
        expectBadArg(
            () => validateQuranInput(quranInput.parse({ aya_from: 1 })),
            "Provide both `aya_from` and `aya_to`",
        );
        expectBadArg(
            () => validateQuranInput(quranInput.parse({ aya_from: 5, aya_to: 2 })),
            "less than or equal",
        );
        expectBadArg(
            () => validateQuranInput(quranInput.parse({ aya_from: 1, aya_to: 11 })),
            "at most 10 verses",
        );
        expectBadArg(
            () => validateQuranInput(quranInput.parse({ aya_id: 1, options: { wildcards: true } })),
            "`options` is only valid with `query`",
        );
        expectBadArg(
            () => validateQuranInput(quranInput.parse({ aya_id: 1, limit: 5 })),
            "`limit` is only valid with `query`",
        );
        expectBadArg(
            () => validateQuranInput(quranInput.parse({ aya_id: 1, offset: 2 })),
            "`offset` is only valid with `query`",
        );
        expect(() =>
            validateQuranInput(quranInput.parse({ query: "الرحمن", options: { wildcards: true }, limit: 5 })),
        ).not.toThrow();
        expect(() => validateQuranInput(quranInput.parse({ surah: 1, aya: 1 }))).not.toThrow();
        expect(() => validateQuranInput(quranInput.parse({ aya_from: 1, aya_to: 10 }))).not.toThrow();
        expectBadArg(() => validateQuranInput(quranInput.parse({ surah: 1, aya: 8 })), "out of range");
        expect(() => validateQuranInput(quranInput.parse({ surah: 1, aya: 7 }))).not.toThrow();
    });

    it("rejects hadith mode conflicts", () => {
        expectBadArg(() => validateHadithInput(hadithInput.parse({})), "Provide either `query`");
        expectBadArg(
            () => validateHadithInput(hadithInput.parse({ query: "x", hadith_key: 1 })),
            "not both",
        );
        expectBadArg(
            () => validateHadithInput(hadithInput.parse({ hadith_key: 1, max_pages_scanned: 5 })),
            "`max_pages_scanned` is only valid with `query`",
        );
        expectBadArg(
            () => validateHadithInput(hadithInput.parse({ hadith_key: 1, limit: 5 })),
            "`limit` is only valid with `query`",
        );
        expectBadArg(
            () => validateHadithInput(hadithInput.parse({ query: "x", downloaded_only: false })),
            "`downloaded_only` is only valid with `hadith_key`",
        );
        expect(() =>
            validateHadithInput(hadithInput.parse({ query: "x", max_pages_scanned: 5, limit: 3 })),
        ).not.toThrow();
        expect(() =>
            validateHadithInput(hadithInput.parse({ hadith_key: 7, downloaded_only: false })),
        ).not.toThrow();
    });
});

describe("shamela_read printed-page, batch, and budget behavior", () => {
    const book7 = {
        book_id: 7,
        book_name: "كتاب تجريبي",
        book_category: 1,
        book_date: 700,
        main_author: 57,
        authors: [57],
        printed: 1,
        major_ondisk: 1,
    } as never;
    const book8 = {
        book_id: 8,
        book_name: "كتاب ثانٍ",
        book_category: 1,
        book_date: 700,
        main_author: 57,
        authors: [57],
        printed: 1,
        major_ondisk: 1,
    } as never;
    const books = new Map<number, never>([
        [7, book7],
        [8, book8],
    ]);
    const rows = new Map<number, PageRow>([
        [10, { page_id: 10, part: "1", page: 17, number: 1, services_raw: null }],
        [11, { page_id: 11, part: "2", page: 17, number: 2, services_raw: null }],
        [12, { page_id: 12, part: null, page: 20, number: 3, services_raw: null }],
        [21, { page_id: 21, part: null, page: 1, number: 4, services_raw: null }],
    ]);

    const catalog = {
        bookRecord: (id: number) => books.get(id),
        mainAuthorName: () => "مؤلف",
        bookAuthors: () => [{ author_id: 57, author_name: "مؤلف", death_year: 1420 }],
        categoryPath: () => ["الفقه"],
        isDownloaded: (id: number) => id === 7 || id === 8,
        confirmOnDisk: (id: number) => id === 7 || id === 8,
        isFlaggedOnDisk: () => false,
        isSessionDiscovered: () => false,
    } as unknown as Catalog;

    const pages = {
        getPageRow: async (_b: number, id: number) => rows.get(id) ?? null,
        getPagesRows: async (_b: number, ids: number[]) => ids.map((id) => rows.get(id) ?? null),
        pageIdsForPrintedPage: async (_b: number, printed: number) =>
            printed === 17 ? [10, 11] : printed === 20 ? [12] : [],
        printedPage: async (_b: number, id: number) => {
            const r = rows.get(id);
            return r ? String(r.page) : null;
        },
        pageCount: async () => 20,
        getAncestorChain: async () => [
            { title_id: 1, page_id: 1, parent_id: 0, has_children: false },
        ],
        getPagesRange: async (_b: number, start: number, count: number) => {
            const out: PageRow[] = [];
            for (let i = 0; i < count; i++) {
                const r = rows.get(start + i);
                if (r) out.push(r);
            }
            return out;
        },
        getSection: async (_b: number, titleId: number) =>
            titleId === 1
                ? { title_id: 1, parent_id: 0, start_page_id: 10, end_page_id: 10, total_pages: 1 }
                : null,
        getBookParts: async () => [],
        getPageServices: async () => null,
    } as unknown as PageStore;

    const makeHelper = (bodySize = 10, comment = ""): Helper =>
        ({
            request: async (cmd: string, params?: unknown) => {
                const p = (params ?? {}) as Record<string, unknown>;
                if (cmd === "get_pages_batch") {
                    const ids = (p.page_ids as number[]) ?? [];
                    return {
                        book_id: p.book_id,
                        results: ids.map((id) => ({
                            page_id: id,
                            found: true,
                            body: "ب".repeat(bodySize),
                            foot: "حاشية",
                            comment,
                        })),
                    } as never;
                }
                if (cmd === "get_titles_batch") {
                    const ids = (p.title_ids as number[]) ?? [];
                    return { results: ids.map((id) => ({ title_id: id, title_text: "باب" })) } as never;
                }
                throw new Error(`unexpected helper command ${cmd}`);
            },
        }) as unknown as Helper;

    it("reports every matching page for an ambiguous printed number instead of guessing", async () => {
        const r = await runRead(
            makeHelper(),
            catalog,
            pages,
            readInput.parse({ book_id: 7, printed_page: 17, response_format: "json" }),
        );
        const sc = r.structuredContent as {
            ambiguous?: boolean;
            matches?: Array<{ page_id: number; part: string | null }>;
            note?: string;
        };
        expect(sc.ambiguous).toBe(true);
        expect(sc.matches?.map((m) => m.page_id)).toEqual([10, 11]);
        expect(sc.matches?.map((m) => m.part)).toEqual(["1", "2"]);
        expect(sc.note).toContain("لا تُخمَّن");
    });

    it("resolves a unique printed page when part is given or encoded in the label", async () => {
        const withPart = await runRead(
            makeHelper(),
            catalog,
            pages,
            readInput.parse({ book_id: 7, printed_page: 17, part: "2", response_format: "json" }),
        );
        const sc = withPart.structuredContent as {
            page_id?: number;
            resolved_from_printed_page?: boolean;
            requested_printed_page?: number;
        };
        expect(sc.page_id).toBe(11);
        expect(sc.resolved_from_printed_page).toBe(true);
        expect(sc.requested_printed_page).toBe(17);

        const encoded = await runRead(
            makeHelper(),
            catalog,
            pages,
            readInput.parse({ book_id: 7, printed_page: "2/ 17", response_format: "json" }),
        );
        expect((encoded.structuredContent as { page_id?: number }).page_id).toBe(11);

        const arabicPart = await runRead(
            makeHelper(),
            catalog,
            pages,
            readInput.parse({ book_id: 7, printed_page: 17, part: "٢", response_format: "json" }),
        );
        expect((arabicPart.structuredContent as { page_id?: number }).page_id).toBe(11);

        const unique = await runRead(
            makeHelper(),
            catalog,
            pages,
            readInput.parse({ book_id: 7, printed_page: 20, response_format: "json" }),
        );
        expect((unique.structuredContent as { page_id?: number }).page_id).toBe(12);
    });

    it("reports a typed PAGE_NOT_FOUND when no page carries the printed number", async () => {
        await expectShamelaCode(
            runRead(
                makeHelper(),
                catalog,
                pages,
                readInput.parse({ book_id: 7, printed_page: 99, response_format: "json" }),
            ),
            "PAGE_NOT_FOUND",
            "بالرقم المطبوع",
        );
    });

    it("reads a batch across books with citations and respects MULTIPAGE_CHAR_BUDGET", async () => {
        const short = await runRead(
            makeHelper(10),
            catalog,
            pages,
            readInput.parse({
                pages: [
                    { book_id: 7, page_id: 10 },
                    { book_id: 8, page_id: 21 },
                ],
                response_format: "json",
            }),
        );
        const sc = short.structuredContent as {
            returned?: number;
            trimmed?: boolean;
            pages?: Array<{ book_id: number; body: string; foot: string; citation: string }>;
        };
        expect(sc.returned).toBe(2);
        expect(sc.trimmed).toBe(false);
        expect(sc.pages?.map((p) => p.book_id)).toEqual([7, 8]);
        expect(sc.pages?.every((p) => p.body.length > 0 && p.foot.length > 0 && p.citation.length > 0)).toBe(true);

        const long = await runRead(
            makeHelper(7000),
            catalog,
            pages,
            readInput.parse({
                pages: [
                    { book_id: 7, page_id: 10 },
                    { book_id: 8, page_id: 21 },
                ],
                response_format: "json",
            }),
        );
        const scLong = long.structuredContent as {
            returned?: number;
            trimmed?: boolean;
            _display?: string | null;
            pages?: Array<{ page_id: number }>;
        };
        expect(scLong.returned).toBe(1);
        expect(scLong.trimmed).toBe(true);
        expect(scLong._display).toBeTruthy();
        expect(scLong.pages?.[0]?.page_id).toBe(10);
    });

    it("labels hashiya and comment explicitly and never drops the comment", async () => {
        const helper = makeHelper(10, "تعليق المحقق");
        const batch = await runRead(
            helper,
            catalog,
            pages,
            readInput.parse({ pages: [{ book_id: 7, page_id: 10 }] }),
        );
        const batchText = batch.content[0]!.text;
        expect(batchText).toContain("الحاشية");
        expect(batchText).toContain("التعليق");
        expect(batchText).toContain("تعليق المحقق");

        const range = await runGetPagesRange(
            helper,
            catalog,
            pages,
            getPagesRangeInput.parse({ book_id: 7, start_page_id: 10, count: 1 }),
        );
        const rangeText = range.content[0]!.text;
        expect(rangeText).toContain("الحاشية");
        expect(rangeText).toContain("التعليق");
        expect(rangeText).toContain("تعليق المحقق");

        const section = await runGetBookSection(
            helper,
            catalog,
            pages,
            getBookSectionInput.parse({ book_id: 7, title_id: 1, max_pages: 1 }),
        );
        const sectionText = section.content[0]!.text;
        expect(sectionText).toContain("الحاشية");
        expect(sectionText).toContain("التعليق");
        expect(sectionText).toContain("تعليق المحقق");
    });
});

describe("shamela_get_book include_parts", () => {
    const book = {
        book_id: 9,
        book_name: "كتاب - ت فلان - ط دار",
        book_category: 1,
        book_date: 700,
        main_author: 57,
        authors: [57],
        printed: 1,
        major_ondisk: 1,
        major_online: 1,
        pdf_links: null,
        meta_data: { sub_books: [] },
    };
    const makeCatalog = (downloaded: boolean) =>
        ({
            bookRecord: (id: number) => (id === 9 ? book : undefined),
            bookAuthors: () => [{ author_id: 57, author_name: "مؤلف", death_year: 1420 }],
            mainAuthorName: () => "مؤلف",
            categoryPath: () => ["الفقه"],
            isDownloaded: () => downloaded,
            confirmOnDisk: () => downloaded,
            isFlaggedOnDisk: () => false,
            isSessionDiscovered: () => false,
        }) as unknown as Catalog;
    const makePages = () =>
        ({
            pageCount: vi.fn(async () => 100),
            getBookParts: vi.fn(async () => [
                { part: "1", page_count: 100, first_page_id: 1, last_page_id: 100 },
            ]),
            getPagesRange: vi.fn(async () => []),
        }) as unknown as PageStore;
    const helper = { request: vi.fn(async () => ({ results: [] })) } as unknown as Helper;

    it("omits parts by default and includes them when include_parts=true", async () => {
        const pages = makePages();
        const plain = await runGetBook(
            makeCatalog(true),
            pages,
            helper,
            getBookInput.parse({ book_id: 9, response_format: "json" }),
        );
        expect(plain.structuredContent.parts).toBeUndefined();
        expect(pages.getBookParts).not.toHaveBeenCalled();

        const withParts = await runGetBook(
            makeCatalog(true),
            pages,
            helper,
            getBookInput.parse({ book_id: 9, include_parts: true, response_format: "json" }),
        );
        expect(withParts.structuredContent.is_multi_volume).toBe(true);
        expect(withParts.structuredContent.total_pages).toBe(100);
        expect(withParts.structuredContent.parts).toHaveLength(1);
        expect(pages.getBookParts).toHaveBeenCalledWith(9);
    });

    it("requires the book to be downloaded when include_parts=true", async () => {
        await expectShamelaCode(
            runGetBook(
                makeCatalog(false),
                makePages(),
                helper,
                getBookInput.parse({ book_id: 9, include_parts: true }),
            ),
            "BOOK_NOT_DOWNLOADED",
        );
    });
});
