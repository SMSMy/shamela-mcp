/**
 * shamela_search — the unified page-text search tool.
 *
 * Replaces the four overlapping page-search tools (search_pages, search_phrase,
 * search_exact, search_boolean) with one tool and a `mode` parameter:
 *   pages | phrase | near | exact | boolean
 *
 * The underlying implementations are unchanged; this module only routes and
 * adapts arguments so the MCP surface stays small and unambiguous.
 */

import { z } from "zod";

import type { Catalog } from "../catalog.js";
import { badArg } from "../errors.js";
import type { RenderedResponse } from "../format.js";
import type { Helper } from "../helper.js";
import type { PageStore } from "../pages.js";
import {
    OptionsInputShape,
    PaginationInput,
    ResponseFormatInput,
    ScopeInputShape,
} from "../schemas.js";
import { runSearchBoolean, type SearchBooleanOutput } from "./searchBoolean.js";
import { runSearchExact, type SearchExactOutput } from "./searchExact.js";
import { runSearchPages, type SearchPagesOutput } from "./searchPages.js";
import { runSearchPhrase, type SearchPhraseOutput } from "./searchPhrase.js";

export const SEARCH_MODES = ["pages", "phrase", "near", "exact", "boolean"] as const;
export type SearchMode = (typeof SEARCH_MODES)[number];

export const searchInputShape = {
    mode: z
        .enum(["pages", "phrase", "near", "exact", "boolean"])
        .default("pages")
        .describe("Search mode: pages, phrase, near, exact, or boolean."),
    query: z.string().min(1).optional().describe("Query text (pages/phrase/near/exact)."),
    all_of: z
        .array(z.string().min(1))
        .optional()
        .describe(
            "Boolean AND terms; a multi-word term matches at page level, not as a consecutive phrase (use mode='phrase' for word order).",
        ),
    any_of: z.array(z.string().min(1)).optional().describe("Boolean OR terms."),
    none_of: z.array(z.string().min(1)).optional().describe("Boolean NOT terms."),
    distance: z.number().int().min(1).max(50).optional().describe("Max word gap (mode=near)."),
    options: z
        .object(OptionsInputShape)
        .strict()
        .optional()
        .describe("Search options; preserve_* flags apply in exact mode."),
    attributed_to: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Author ID for provenance tagging (pages mode)."),
    scope: z.object(ScopeInputShape).strict().optional().describe("Scope filter."),
    ...PaginationInput,
    ...ResponseFormatInput,
};
export const searchInput = z.object(searchInputShape).strict();
export type SearchInput = z.infer<typeof searchInput>;

export type SearchOutput =
    | SearchPagesOutput
    | SearchPhraseOutput
    | SearchExactOutput
    | SearchBooleanOutput;

function requireQuery(args: SearchInput, mode: string): string {
    if (args.query === undefined || args.query.trim() === "") {
        throw badArg(`mode='${mode}' requires a non-empty 'query'.`);
    }
    return args.query;
}

/**
 * Mode-specific argument validation, callable before touching the backend so
 * invalid or conflicting requests fail fast with BAD_ARG.
 */
export function validateSearchInput(args: SearchInput): void {
    const mode = args.mode ?? "pages";

    // Reject parameters belonging to a different mode before checking required
    // fields, so common mistakes (e.g. passing all_of/none_of without setting
    // mode='boolean') surface the actionable mode guidance instead of a
    // confusing missing-query error.
    const conflicts: string[] = [];

    const booleanParams = [
        ["all_of", args.all_of],
        ["any_of", args.any_of],
        ["none_of", args.none_of],
    ]
        .filter(([, value]) => value !== undefined)
        .map(([name]) => `\`${name}\``);
    if (mode !== "boolean" && booleanParams.length > 0) {
        conflicts.push(
            `${booleanParams.join("/")} only valid with mode='boolean' (set mode='boolean').`,
        );
    }
    if (mode === "boolean" && args.query !== undefined) {
        conflicts.push("`query` is not used with mode='boolean'; pass `all_of`/`any_of`/`none_of` instead.");
    }
    if (mode !== "near" && args.distance !== undefined) {
        conflicts.push("`distance` is only valid with mode='near'.");
    }
    if (mode !== "pages" && args.attributed_to !== undefined) {
        conflicts.push("`attributed_to` is only valid with mode='pages'.");
    }

    const opts = args.options;
    if (opts) {
        const preserveUsed =
            opts.preserve_diacritics === true ||
            opts.preserve_hamza === true ||
            opts.preserve_digits === true;
        if (mode !== "exact" && preserveUsed) {
            conflicts.push("`options.preserve_*` flags are only valid with mode='exact'.");
        }
        if (mode !== "pages" && (opts.morphology === true || opts.wildcards === true)) {
            conflicts.push("`options.morphology` and `options.wildcards` are only valid with mode='pages'.");
        }
        if (mode === "exact") {
            const si = opts.search_in;
            const unique = new Set(si);
            const isDefaultSearchIn =
                si.length === 2 && unique.size === 2 && unique.has("body") && unique.has("foot");
            if (!isDefaultSearchIn) {
                conflicts.push(
                    "`options.search_in` is not supported with mode='exact' (it always searches body and foot).",
                );
            }
        }
    }

    if (conflicts.length > 0) {
        throw badArg(`Conflicting parameters for mode='${mode}': ${conflicts.join(" ")}`);
    }

    if (mode === "pages" || mode === "phrase" || mode === "near" || mode === "exact") {
        requireQuery(args, mode);
    }
    if (mode === "exact") {
        const hasPreserve =
            args.options?.preserve_diacritics === true ||
            args.options?.preserve_hamza === true ||
            args.options?.preserve_digits === true;
        if (!hasPreserve) {
            throw badArg(
                "mode='exact' requires at least one preserve_* flag in `options` (preserve_diacritics, preserve_hamza, or preserve_digits).",
            );
        }
    }
    if (mode === "boolean") {
        const allOf = args.all_of ?? [];
        const anyOf = args.any_of ?? [];
        if (allOf.length === 0 && anyOf.length === 0) {
            throw badArg("At least one of `all_of` or `any_of` must contain a term.");
        }
    }
}

export async function runSearch(
    helper: Helper,
    catalog: Catalog,
    pages: PageStore,
    args: SearchInput,
): Promise<RenderedResponse<SearchOutput>> {
    validateSearchInput(args);
    const mode = args.mode ?? "pages";
    const response_format = args.response_format ?? "markdown";
    const limit = args.limit ?? 20;
    const offset = args.offset ?? 0;

    switch (mode) {
        case "pages": {
            const query = requireQuery(args, mode);
            return runSearchPages(helper, catalog, pages, {
                query,
                scope: args.scope,
                options: args.options,
                attributed_to: args.attributed_to,
                limit,
                offset,
                response_format,
            });
        }
        case "phrase":
        case "near": {
            const query = requireQuery(args, mode);
            const search_in = args.options?.search_in ?? ["body", "foot"];
            return runSearchPhrase(helper, catalog, pages, {
                query,
                mode,
                distance: args.distance ?? 5,
                search_in,
                scope: args.scope,
                limit,
                offset,
                response_format,
            });
        }
        case "exact": {
            const query = requireQuery(args, mode);
            const preserve = {
                preserve_diacritics: args.options?.preserve_diacritics ?? false,
                preserve_hamza: args.options?.preserve_hamza ?? false,
                preserve_digits: args.options?.preserve_digits ?? false,
            };
            return runSearchExact(helper, catalog, pages, {
                query,
                preserve,
                scope: args.scope,
                limit,
                offset,
                response_format,
            });
        }
        case "boolean": {
            const search_in = args.options?.search_in ?? ["body", "foot"];
            return runSearchBoolean(helper, catalog, pages, {
                all_of: args.all_of ?? [],
                any_of: args.any_of ?? [],
                none_of: args.none_of ?? [],
                scope: args.scope,
                search_in,
                limit,
                offset,
                response_format,
            });
        }
    }
}
