/**
 * shamela_hadith — unified hadith lookup.
 *
 * - `query`: search a hadith by its text and resolve cross-collection takhrij.
 * - `hadith_key`: list books citing a numeric hadith key (Shamela hadeeth.db).
 */

import { z } from "zod";

import type { Catalog } from "../catalog.js";
import { MAX_LIMIT } from "../constants.js";
import { badArg } from "../errors.js";
import type { RenderedResponse } from "../format.js";
import type { Helper } from "../helper.js";
import type { PageStore } from "../pages.js";
import { ResponseFormatInput } from "../schemas.js";
import type { ServiceStore } from "../services.js";
import {
    getBooksForHadithInput,
    runGetBooksForHadith,
    type GetBooksForHadithOutput,
} from "./getBooksForHadith.js";
import {
    runSearchHadith,
    searchHadithInput,
    type SearchHadithOutput,
} from "./searchHadith.js";

export const hadithInputShape = {
    query: z.string().min(1).optional().describe("Hadith text or distinctive fragment."),
    max_pages_scanned: z
        .number()
        .int()
        .min(1)
        .max(50)
        .optional()
        .describe("Search mode: matching pages to scan (1-50, default 20)."),
    limit: z
        .number()
        .int()
        .min(1)
        .max(MAX_LIMIT)
        .optional()
        .describe("Search mode: max matches to show (1-100, default 20)."),
    hadith_key: z.number().int().positive().optional().describe("Numeric hadith key."),
    downloaded_only: z
        .boolean()
        .optional()
        .describe("hadith_key mode: downloaded books only (default true)."),
    ...ResponseFormatInput,
};
export const hadithInput = z.object(hadithInputShape).strict();
export type HadithInput = z.infer<typeof hadithInput>;

export type HadithOutput = SearchHadithOutput | GetBooksForHadithOutput;

export function validateHadithInput(args: HadithInput): void {
    const conflicts: string[] = [];
    const hasQuery = args.query !== undefined;
    const hasKey = args.hadith_key !== undefined;

    if (hasQuery && hasKey) {
        conflicts.push("Provide either `query` or `hadith_key`, not both.");
    }
    if (!hasQuery && !hasKey) {
        conflicts.push("Provide either `query` (text search) or `hadith_key` (books citing it).");
    }
    if (!hasQuery) {
        if (args.max_pages_scanned !== undefined) {
            conflicts.push("`max_pages_scanned` is only valid with `query`.");
        }
        if (args.limit !== undefined) conflicts.push("`limit` is only valid with `query`.");
    }
    if (!hasKey && args.downloaded_only !== undefined) {
        conflicts.push("`downloaded_only` is only valid with `hadith_key`.");
    }

    if (conflicts.length > 0) {
        throw badArg(`Invalid shamela_hadith parameters: ${conflicts.join(" ")}`);
    }
}

export async function runHadith(
    helper: Helper,
    catalog: Catalog,
    pages: PageStore,
    services: ServiceStore,
    args: HadithInput,
): Promise<RenderedResponse<HadithOutput>> {
    validateHadithInput(args);

    if (args.query !== undefined) {
        return runSearchHadith(
            helper,
            catalog,
            pages,
            services,
            searchHadithInput.parse({
                query: args.query,
                max_pages_scanned: args.max_pages_scanned ?? 20,
                limit: args.limit ?? 20,
                response_format: args.response_format,
            }),
        );
    }
    return runGetBooksForHadith(
        catalog,
        services,
        getBooksForHadithInput.parse({
            hadith_key: args.hadith_key!,
            downloaded_only: args.downloaded_only ?? true,
            response_format: args.response_format,
        }),
    );
}
