/**
 * shamela_find — unified catalogue lookup.
 *
 * target:
 *   all     (default) — resolve a name fragment to book/author IDs (resolve).
 *   books             — search the book catalogue.
 *   authors           — search the author catalogue.
 */

import { z } from "zod";

import type { Catalog } from "../catalog.js";
import { MAX_LIMIT } from "../constants.js";
import { badArg } from "../errors.js";
import type { RenderedResponse } from "../format.js";
import type { Helper } from "../helper.js";
import {
    OptionsInputShape,
    ResponseFormatInput,
    ScopeInputShape,
} from "../schemas.js";
import {
    resolveInput,
    runResolve,
    type ResolveOutput,
} from "./resolve.js";
import {
    runSearchAuthors,
    searchAuthorsInput,
    type SearchAuthorsOutput,
} from "./searchAuthors.js";
import {
    runSearchBooks,
    searchBooksInput,
    type SearchBooksOutput,
} from "./searchBooks.js";

export const FIND_TARGETS = ["all", "books", "authors"] as const;
export type FindTarget = (typeof FIND_TARGETS)[number];

const SearchBooksScopeShape = {
    author_ids: ScopeInputShape.author_ids,
    category_ids: ScopeInputShape.category_ids,
    period_from: ScopeInputShape.period_from,
    period_to: ScopeInputShape.period_to,
    downloaded_only: ScopeInputShape.downloaded_only,
};

export const findInputShape = {
    target: z
        .enum(FIND_TARGETS)
        .default("all")
        .describe("all (resolve, default), books (book catalogue), or authors (author catalogue)."),
    query: z.string().min(1).describe("Name fragment or text (Arabic or Latin)."),
    type: z
        .enum(["any", "book", "author"])
        .optional()
        .describe("Resolve only (target='all'): any, book, or author."),
    scope: z
        .object(SearchBooksScopeShape)
        .strict()
        .optional()
        .describe("Books only: scope filter."),
    options: z
        .object(OptionsInputShape)
        .strict()
        .optional()
        .describe("Books/authors only: search options."),
    limit: z
        .number()
        .int()
        .min(1)
        .max(MAX_LIMIT)
        .optional()
        .describe("Max results (1-20 for all; 1-100 otherwise; defaults 5/20)."),
    offset: z.number().int().min(0).optional().describe("Books/authors only: rows to skip."),
    ...ResponseFormatInput,
};
export const findInput = z.object(findInputShape).strict();
export type FindInput = z.infer<typeof findInput>;

export type FindOutput = ResolveOutput | SearchBooksOutput | SearchAuthorsOutput;

export function validateFindInput(args: FindInput): void {
    const target = args.target ?? "all";
    const conflicts: string[] = [];
    if (target === "all") {
        if (args.scope !== undefined) conflicts.push("`scope` is only valid with target='books'.");
        if (args.options !== undefined) {
            conflicts.push("`options` is only valid with target='books' or target='authors'.");
        }
        if (args.offset !== undefined) {
            conflicts.push("`offset` is only valid with target='books' or target='authors'.");
        }
        if (args.limit !== undefined && args.limit > 20) {
            conflicts.push("`limit` must be between 1 and 20 when target='all'.");
        }
    } else {
        if (args.type !== undefined) {
            conflicts.push("`type` is only valid with target='all'.");
        }
        if (target === "authors" && args.scope !== undefined) {
            conflicts.push("`scope` is only valid with target='books'.");
        }
    }
    if (conflicts.length > 0) {
        throw badArg(`Invalid shamela_find parameters: ${conflicts.join(" ")}`);
    }
}

export async function runFind(
    helper: Helper,
    catalog: Catalog,
    args: FindInput,
): Promise<RenderedResponse<FindOutput>> {
    validateFindInput(args);
    const target = args.target ?? "all";

    if (target === "all") {
        return runResolve(
            helper,
            catalog,
            resolveInput.parse({
                query: args.query,
                type: args.type ?? "any",
                limit: args.limit ?? 5,
                response_format: args.response_format,
            }),
        );
    }
    if (target === "books") {
        return runSearchBooks(
            helper,
            catalog,
            searchBooksInput.parse({
                query: args.query,
                ...(args.scope !== undefined ? { scope: args.scope } : {}),
                ...(args.options !== undefined ? { options: args.options } : {}),
                limit: args.limit ?? 20,
                offset: args.offset ?? 0,
                response_format: args.response_format,
            }),
        );
    }
    return runSearchAuthors(
        helper,
        catalog,
        searchAuthorsInput.parse({
            query: args.query,
            ...(args.options !== undefined ? { options: args.options } : {}),
            limit: args.limit ?? 20,
            offset: args.offset ?? 0,
            response_format: args.response_format,
        }),
    );
}
