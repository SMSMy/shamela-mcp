/**
 * Shared Zod fragments composed into tool input schemas.
 * Per `docs/architecture.md` §"Schemas (locked)".
 */

import { z } from "zod";

import { DEFAULT_LIMIT, MAX_LIMIT } from "./constants.js";

/** Pagination — composed into every list/search tool's input. */
export const PaginationInput = {
    limit: z.number().int().min(1).max(MAX_LIMIT).default(DEFAULT_LIMIT),
    offset: z.number().int().min(0).default(0),
};

/** Response format — composed into every tool that produces output. */
export const ResponseFormatInput = {
    response_format: z.enum(["markdown", "json"]).default("markdown"),
};

/** Scope filter — composed into search_pages, search_titles, search_books. */
export const ScopeInputShape = {
    book_ids: z.array(z.number().int().positive()).optional(),
    author_ids: z.array(z.number().int().positive()).optional(),
    category_ids: z.array(z.number().int().positive()).optional(),
    period_from: z.number().int().min(1).max(2000).optional(),
    period_to: z.number().int().min(1).max(2000).optional(),
    period_basis: z.enum(["composed", "died", "either"]).optional().describe("composed|died|either"),
    madhhab: z.array(z.enum(["hanafi", "maliki", "shafii", "hanbali"])).optional(),
    downloaded_only: z.boolean().default(false),
};

export const ScopeInput = z.object(ScopeInputShape).strict();
export type ScopeInputType = z.infer<typeof ScopeInput>;

/** Search options — composed into search_pages, search_titles, search_books, search_authors. */
export const OptionsInputShape = {
    morphology: z.boolean().default(false).describe("Root expansion."),
    wildcards: z.boolean().default(false).describe("* and ? wildcards."),
    preserve_diacritics: z.boolean().default(false).describe("Exact mode only."),
    preserve_hamza: z.boolean().default(false).describe("Exact mode only."),
    preserve_digits: z.boolean().default(false).describe("Exact mode only."),
    search_in: z
        .array(z.enum(["body", "foot", "comment"]))
        .default(["body", "foot"])
        .describe("Sections to search."),
};

export const OptionsInput = z.object(OptionsInputShape).strict().default({});
export type OptionsInputType = z.infer<typeof OptionsInput>;
