/**
 * shamela_list_books — unified book listing and temporal filtering.
 *
 * With any temporal bound (composed_from/composed_to or died_from/died_to) it
 * runs the catalogue period filter (keeping book_date and main-author death
 * year as separate constraints). Without one it lists the downloaded books.
 */

import { z } from "zod";

import type { Catalog } from "../catalog.js";
import { badArg } from "../errors.js";
import type { RenderedResponse } from "../format.js";
import type { PageStore } from "../pages.js";
import { PaginationInput, ResponseFormatInput } from "../schemas.js";
import {
    booksByPeriodInput,
    runBooksByPeriod,
    type BooksByPeriodOutput,
} from "./booksByPeriod.js";
import {
    listDownloadedBooksInput,
    runListDownloadedBooks,
    type ListDownloadedBooksOutput,
} from "./listDownloadedBooks.js";

export const listBooksInputShape = {
    composed_from: z
        .number()
        .int()
        .min(1)
        .max(2000)
        .optional()
        .describe("Temporal filter: Hijri lower bound on Shamela book_date."),
    composed_to: z
        .number()
        .int()
        .min(1)
        .max(2000)
        .optional()
        .describe("Temporal filter: Hijri upper bound on book_date."),
    died_from: z
        .number()
        .int()
        .min(1)
        .max(2000)
        .optional()
        .describe("Temporal filter: Hijri lower bound on main author death year."),
    died_to: z
        .number()
        .int()
        .min(1)
        .max(2000)
        .optional()
        .describe("Temporal filter: Hijri upper bound on main author death year."),
    category_id: z.number().int().positive().optional().describe("Category ID."),
    downloaded_only: z
        .boolean()
        .optional()
        .describe("Temporal filter only: downloaded books only (default false)."),
    ...PaginationInput,
    ...ResponseFormatInput,
};
export const listBooksInput = z.object(listBooksInputShape).strict();
export type ListBooksInput = z.infer<typeof listBooksInput>;

export type ListBooksOutput = ListDownloadedBooksOutput | BooksByPeriodOutput;

export function hasTemporalFilter(args: ListBooksInput): boolean {
    return (
        args.composed_from !== undefined ||
        args.composed_to !== undefined ||
        args.died_from !== undefined ||
        args.died_to !== undefined
    );
}

export function validateListBooksInput(args: ListBooksInput): void {
    const conflicts: string[] = [];
    if (!hasTemporalFilter(args) && args.downloaded_only !== undefined) {
        conflicts.push(
            "`downloaded_only` is only valid with a temporal filter (composed_from/composed_to or died_from/died_to); without one this tool lists downloaded books only.",
        );
    }
    if (
        args.composed_from !== undefined &&
        args.composed_to !== undefined &&
        args.composed_from > args.composed_to
    ) {
        conflicts.push("`composed_from` must be less than or equal to `composed_to`.");
    }
    if (args.died_from !== undefined && args.died_to !== undefined && args.died_from > args.died_to) {
        conflicts.push("`died_from` must be less than or equal to `died_to`.");
    }
    if (conflicts.length > 0) {
        throw badArg(`Invalid shamela_list_books parameters: ${conflicts.join(" ")}`);
    }
}

export async function runListBooks(
    catalog: Catalog,
    pages: PageStore,
    args: ListBooksInput,
): Promise<RenderedResponse<ListBooksOutput>> {
    validateListBooksInput(args);
    if (hasTemporalFilter(args)) {
        return runBooksByPeriod(
            catalog,
            pages,
            booksByPeriodInput.parse({
                ...(args.composed_from !== undefined ? { composed_from: args.composed_from } : {}),
                ...(args.composed_to !== undefined ? { composed_to: args.composed_to } : {}),
                ...(args.died_from !== undefined ? { died_from: args.died_from } : {}),
                ...(args.died_to !== undefined ? { died_to: args.died_to } : {}),
                ...(args.category_id !== undefined ? { category_id: args.category_id } : {}),
                downloaded_only: args.downloaded_only ?? false,
                limit: args.limit,
                offset: args.offset,
                response_format: args.response_format,
            }),
        );
    }
    return runListDownloadedBooks(
        catalog,
        pages,
        listDownloadedBooksInput.parse({
            ...(args.category_id !== undefined ? { category_id: args.category_id } : {}),
            limit: args.limit,
            offset: args.offset,
            response_format: args.response_format,
        }),
    );
}
