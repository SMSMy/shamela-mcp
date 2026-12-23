import { describe, it, expect } from "vitest";

import type { Catalog } from "../../src/server/catalog.js";
import { ShamelaError } from "../../src/server/errors.js";
import type { Helper } from "../../src/server/helper.js";
import type { PageStore } from "../../src/server/pages.js";
import {
    runSearch,
    searchInput,
    validateSearchInput,
} from "../../src/server/tools/search.js";

async function expectBadArg(promise: Promise<unknown>, fragment: string): Promise<void> {
    let err: unknown;
    try {
        await promise;
    } catch (e) {
        err = e;
    }
    expect(err).toBeInstanceOf(ShamelaError);
    const shamelaErr = err as ShamelaError;
    expect(shamelaErr.code).toBe("BAD_ARG");
    expect(shamelaErr.message).toContain(fragment);
}

describe("shamela_search unified input schema", () => {
    it("defaults mode to pages and applies pagination/format defaults", () => {
        expect(searchInput.parse({})).toEqual({
            mode: "pages",
            limit: 20,
            offset: 0,
            response_format: "markdown",
        });
    });

    it("accepts all five modes with their mode-specific fields", () => {
        expect(searchInput.parse({ mode: "phrase", query: "خيار المجلس" }).mode).toBe("phrase");
        expect(
            searchInput.parse({ mode: "near", query: "بيع قبض", distance: 7 }).distance,
        ).toBe(7);
        expect(
            searchInput.parse({
                mode: "exact",
                query: "عِلْم",
                options: { preserve_diacritics: true },
            }).mode,
        ).toBe("exact");
        expect(
            searchInput.parse({
                mode: "boolean",
                all_of: ["الوقف"],
                any_of: ["المسجد"],
                none_of: ["البيع"],
            }).mode,
        ).toBe("boolean");
    });

    it("rejects unknown modes and unknown top-level keys", () => {
        expect(() => searchInput.parse({ mode: "fuzzy", query: "x" })).toThrow();
        expect(() => searchInput.parse({ mode: "pages", query: "x", bogus: true })).toThrow();
    });
});

describe("runSearch validation", () => {
    const helper = {} as Helper;
    const catalog = {} as Catalog;
    const pages = {} as PageStore;

    it("requires query for pages, phrase, near, and exact", async () => {
        for (const mode of ["pages", "phrase", "near"] as const) {
            await expectBadArg(
                runSearch(helper, catalog, pages, searchInput.parse({ mode })),
                "requires a non-empty 'query'",
            );
        }
        await expectBadArg(
            runSearch(
                helper,
                catalog,
                pages,
                searchInput.parse({
                    mode: "exact",
                    options: { preserve_hamza: true },
                }),
            ),
            "requires a non-empty 'query'",
        );
    });

    it("reports mode conflicts before missing-query errors", async () => {
        // Common model mistake: boolean params without mode='boolean'.
        await expectBadArg(
            runSearch(
                helper,
                catalog,
                pages,
                searchInput.parse({ all_of: ["الوقف"], none_of: ["البيع"] }),
            ),
            "mode='boolean'",
        );
        try {
            await runSearch(
                helper,
                catalog,
                pages,
                searchInput.parse({ all_of: ["الوقف"], none_of: ["البيع"] }),
            );
            throw new Error("expected BAD_ARG");
        } catch (e) {
            expect((e as Error).message).not.toContain("requires a non-empty");
        }
        // preserve_* without mode='exact' should point to exact mode, not query.
        await expectBadArg(
            runSearch(
                helper,
                catalog,
                pages,
                searchInput.parse({ options: { preserve_diacritics: true } }),
            ),
            "mode='exact'",
        );
    });

    it("requires at least one preserve flag in exact mode", async () => {
        await expectBadArg(
            runSearch(helper, catalog, pages, searchInput.parse({ mode: "exact", query: "عِلْم" })),
            "preserve_*",
        );
    });

    it("requires all_of or any_of in boolean mode", async () => {
        await expectBadArg(
            runSearch(helper, catalog, pages, searchInput.parse({ mode: "boolean" })),
            "all_of",
        );
    });

    it("rejects boolean parameters outside boolean mode instead of ignoring them", async () => {
        for (const key of ["all_of", "any_of", "none_of"] as const) {
            await expectBadArg(
                runSearch(
                    helper,
                    catalog,
                    pages,
                    searchInput.parse({ query: "الوقف", [key]: ["البيع"] }),
                ),
                "mode='boolean'",
            );
        }
    });

    it("rejects preserve_* outside exact mode", async () => {
        await expectBadArg(
            runSearch(
                helper,
                catalog,
                pages,
                searchInput.parse({
                    query: "عِلْم",
                    options: { preserve_diacritics: true },
                }),
            ),
            "mode='exact'",
        );
    });

    it("rejects distance outside near mode (including phrase)", async () => {
        await expectBadArg(
            runSearch(
                helper,
                catalog,
                pages,
                searchInput.parse({ mode: "phrase", query: "خيار المجلس", distance: 5 }),
            ),
            "mode='near'",
        );
    });

    it("rejects query and pages-only options outside their modes", async () => {
        await expectBadArg(
            runSearch(
                helper,
                catalog,
                pages,
                searchInput.parse({ mode: "boolean", query: "الوقف", all_of: ["الوقف"] }),
            ),
            "`query` is not used with mode='boolean'",
        );
        await expectBadArg(
            runSearch(
                helper,
                catalog,
                pages,
                searchInput.parse({
                    mode: "phrase",
                    query: "خيار المجلس",
                    attributed_to: 57,
                }),
            ),
            "attributed_to",
        );
        await expectBadArg(
            runSearch(
                helper,
                catalog,
                pages,
                searchInput.parse({
                    mode: "phrase",
                    query: "خيار المجلس",
                    options: { morphology: true },
                }),
            ),
            "mode='pages'",
        );
        await expectBadArg(
            runSearch(
                helper,
                catalog,
                pages,
                searchInput.parse({
                    mode: "exact",
                    query: "عِلْم",
                    options: { preserve_diacritics: true, search_in: ["body"] },
                }),
            ),
            "search_in",
        );
    });

    it("accepts valid combinations without conflict", () => {
        expect(() =>
            validateSearchInput(
                searchInput.parse({
                    mode: "near",
                    query: "بيع قبض",
                    distance: 7,
                    options: { search_in: ["body"] },
                    scope: { book_ids: [9942] },
                }),
            ),
        ).not.toThrow();
        expect(() =>
            validateSearchInput(
                searchInput.parse({
                    mode: "exact",
                    query: "عِلْم",
                    options: { preserve_diacritics: true },
                }),
            ),
        ).not.toThrow();
        // Default search_in in reversed order is equivalent to ["body", "foot"].
        expect(() =>
            validateSearchInput(
                searchInput.parse({
                    mode: "exact",
                    query: "عِلْم",
                    options: { preserve_diacritics: true, search_in: ["foot", "body"] },
                }),
            ),
        ).not.toThrow();
        expect(() =>
            validateSearchInput(
                searchInput.parse({
                    mode: "boolean",
                    all_of: ["الوقف"],
                    options: { search_in: ["foot"] },
                }),
            ),
        ).not.toThrow();
        expect(() =>
            validateSearchInput(
                searchInput.parse({
                    query: "الاستصناع",
                    attributed_to: 57,
                    options: { morphology: true, search_in: ["body", "foot"] },
                }),
            ),
        ).not.toThrow();
    });
});

describe("runSearch mode routing", () => {
    const calls: Array<{ cmd: string; params: Record<string, unknown> }> = [];

    const emptyPagesEnvelope = (query: string) => ({
        query,
        normalized_tokens: ["test"],
        offset: 0,
        total_hits: 0,
        returned: 0,
        has_more: false,
        scope_count: -1,
        coverage: { by_book_key: {}, total_seen: 0, at_cap: false, basis: "all_results" },
        results: [],
    });

    const helper = {
        request: async (cmd: string, params: Record<string, unknown>) => {
            calls.push({ cmd, params });
            if (cmd === "search_pages") {
                return emptyPagesEnvelope(String(params.query ?? ""));
            }
            if (cmd === "search_phrase" || cmd === "search_boolean") {
                return { total_hits: 0, returned: 0, has_more: false, results: [] };
            }
            throw new Error(`unexpected helper command ${cmd}`);
        },
    } as unknown as Helper;

    const catalog = {
        downloadedBookIds: () => new Set<number>(),
    } as unknown as Catalog;

    const pages = {
        printedPages: async () => new Map<number, string | null>(),
    } as unknown as PageStore;

    it("routes pages mode to search_pages", async () => {
        calls.length = 0;
        const r = await runSearch(
            helper,
            catalog,
            pages,
            searchInput.parse({ query: "الكلام", response_format: "json" }),
        );
        expect(r.structuredContent).toMatchObject({ total_hits: 0 });
        expect(calls[0]).toMatchObject({ cmd: "search_pages", params: { query: "الكلام" } });
    });

    it("routes phrase and near modes to search_phrase with the right parameters", async () => {
        calls.length = 0;
        const phrase = await runSearch(
            helper,
            catalog,
            pages,
            searchInput.parse({ mode: "phrase", query: "خيار المجلس", response_format: "json" }),
        );
        expect(phrase.structuredContent).toMatchObject({ mode: "phrase", distance: 5 });
        expect(calls[0]).toMatchObject({
            cmd: "search_phrase",
            params: { query: "خيار المجلس", mode: "phrase", distance: 5 },
        });

        calls.length = 0;
        const near = await runSearch(
            helper,
            catalog,
            pages,
            searchInput.parse({
                mode: "near",
                query: "بيع قبض",
                distance: 7,
                options: { search_in: ["body"] },
                response_format: "json",
            }),
        );
        expect(near.structuredContent).toMatchObject({ mode: "near", distance: 7 });
        expect(calls[0]).toMatchObject({
            cmd: "search_phrase",
            params: {
                query: "بيع قبض",
                mode: "near",
                distance: 7,
                options: { search_in: ["body"] },
            },
        });
    });

    it("routes exact mode to search_pages with preserve flags from options", async () => {
        calls.length = 0;
        const r = await runSearch(
            helper,
            catalog,
            pages,
            searchInput.parse({
                mode: "exact",
                query: "عِلْم",
                options: { preserve_diacritics: true },
                response_format: "json",
            }),
        );
        expect(r.structuredContent).toMatchObject({
            query: "عِلْم",
            preserve: { preserve_diacritics: true, preserve_hamza: false, preserve_digits: false },
        });
        expect(calls[0]?.cmd).toBe("search_pages");
    });

    it("routes boolean mode to search_boolean with all_of/any_of/none_of", async () => {
        calls.length = 0;
        const r = await runSearch(
            helper,
            catalog,
            pages,
            searchInput.parse({
                mode: "boolean",
                all_of: ["الوقف"],
                any_of: ["المسجد"],
                none_of: ["البيع"],
                response_format: "json",
            }),
        );
        expect(r.structuredContent).toMatchObject({
            all_of: ["الوقف"],
            any_of: ["المسجد"],
            none_of: ["البيع"],
        });
        expect(calls[0]).toMatchObject({
            cmd: "search_boolean",
            params: { all_of: ["الوقف"], any_of: ["المسجد"], none_of: ["البيع"] },
        });
    });
});
