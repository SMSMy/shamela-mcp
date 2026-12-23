/**
 * shamela_tafsir — unified verse tafsir tool.
 *
 * mode:
 *   texts    (default) — fetch attributed tafsir texts for the verse.
 *   coverage           — report downloaded tafsir coverage per book.
 *   curated            — list books from Shamela's curated tafseer.db index.
 */

import { z } from "zod";

import type { AyaIndexStore } from "../ayaIndex/store.js";
import type { Catalog } from "../catalog.js";
import { QURAN_AYA_COUNT } from "../constants.js";
import { badArg } from "../errors.js";
import type { RenderedResponse } from "../format.js";
import type { Helper } from "../helper.js";
import type { PageStore } from "../pages.js";
import { ayaIdFromSurahAya, ayatInSurah } from "../quran.js";
import { ResponseFormatInput } from "../schemas.js";
import type { ServiceStore } from "../services.js";
import {
    getTafseerOfAyaInput,
    runGetTafseerOfAya,
    type GetTafseerOfAyaOutput,
} from "./getTafseerOfAya.js";
import {
    getTafseerTextsInput,
    runGetTafseerTexts,
    type GetTafseerTextsOutput,
} from "./getTafseerTexts.js";
import {
    listTafsirsForAyaInput,
    runListTafsirsForAya,
    type ListTafsirsForAyaOutput,
} from "./listTafsirsForAya.js";

export const TAFSIR_MODES = ["texts", "coverage", "curated"] as const;
export type TafsirMode = (typeof TAFSIR_MODES)[number];

export const tafsirInputShape = {
    mode: z
        .enum(TAFSIR_MODES)
        .default("texts")
        .describe("texts (default), coverage, or curated."),
    aya_id: z.number().int().min(1).max(QURAN_AYA_COUNT).optional().describe("Aya ID (1-6236)."),
    surah: z.number().int().min(1).max(114).optional().describe("Surah number (1-114)."),
    aya: z.number().int().min(1).optional().describe("Aya within surah."),
    book_ids: z
        .array(z.number().int().positive())
        .optional()
        .describe("texts only: restrict to these tafsir book IDs."),
    max_sources: z
        .number()
        .int()
        .min(1)
        .max(10)
        .optional()
        .describe("texts only: max sources (1-10, default 5)."),
    downloaded_only: z
        .boolean()
        .optional()
        .describe("curated only: downloaded books only (default true)."),
    limit: z
        .number()
        .int()
        .min(1)
        .max(200)
        .optional()
        .describe("coverage only: rows to return (1-200, default 50)."),
    offset: z.number().int().min(0).optional().describe("coverage only: rows to skip (default 0)."),
    ...ResponseFormatInput,
};
export const tafsirInput = z.object(tafsirInputShape).strict();
export type TafsirInput = z.infer<typeof tafsirInput>;

export type TafsirOutput = GetTafseerTextsOutput | ListTafsirsForAyaOutput | GetTafseerOfAyaOutput;

export function validateTafsirInput(args: TafsirInput): void {
    const mode = args.mode ?? "texts";
    const conflicts: string[] = [];

    const hasAyaId = args.aya_id !== undefined;
    const hasSurah = args.surah !== undefined;
    const hasAya = args.aya !== undefined;
    if (hasAyaId && (hasSurah || hasAya)) {
        conflicts.push("Provide either `aya_id` or `surah` + `aya`, not both.");
    }
    if (hasSurah && !hasAya) conflicts.push("`surah` requires `aya`.");
    if (hasAya && !hasSurah) conflicts.push("`aya` requires `surah`.");
    if (hasSurah && hasAya && args.surah !== undefined && args.aya !== undefined) {
        if (ayaIdFromSurahAya(args.surah, args.aya) === null) {
            const max = ayatInSurah(args.surah);
            conflicts.push(
                max === null
                    ? `\`surah\` ${args.surah} is out of range (1-114).`
                    : `\`aya\` ${args.aya} is out of range for surah ${args.surah} (1-${max}).`,
            );
        }
    }
    if (!hasAyaId && !(hasSurah && hasAya)) {
        conflicts.push("Provide either `aya_id` or both `surah` and `aya`.");
    }

    if (mode !== "texts") {
        if (args.book_ids !== undefined) conflicts.push("`book_ids` is only valid with mode='texts'.");
        if (args.max_sources !== undefined) conflicts.push("`max_sources` is only valid with mode='texts'.");
    }
    if (mode !== "coverage") {
        if (args.limit !== undefined) conflicts.push("`limit` is only valid with mode='coverage'.");
        if (args.offset !== undefined) conflicts.push("`offset` is only valid with mode='coverage'.");
    }
    if (mode !== "curated" && args.downloaded_only !== undefined) {
        conflicts.push("`downloaded_only` is only valid with mode='curated'.");
    }

    if (conflicts.length > 0) {
        throw badArg(`Invalid shamela_tafsir parameters: ${conflicts.join(" ")}`);
    }
}

export async function runTafsir(
    helper: Helper,
    catalog: Catalog,
    services: ServiceStore,
    pages: PageStore,
    ayaIndex: AyaIndexStore | null,
    args: TafsirInput,
): Promise<RenderedResponse<TafsirOutput>> {
    validateTafsirInput(args);
    const mode = args.mode ?? "texts";
    const locator =
        args.aya_id !== undefined
            ? { aya_id: args.aya_id }
            : { surah: args.surah!, aya: args.aya! };

    if (mode === "texts") {
        return runGetTafseerTexts(
            helper,
            catalog,
            services,
            pages,
            ayaIndex,
            getTafseerTextsInput.parse({
                ...locator,
                ...(args.book_ids !== undefined ? { book_ids: args.book_ids } : {}),
                max_sources: args.max_sources ?? 5,
                response_format: args.response_format,
            }),
        );
    }
    if (mode === "coverage") {
        return runListTafsirsForAya(
            catalog,
            services,
            pages,
            helper,
            ayaIndex,
            listTafsirsForAyaInput.parse({
                ...locator,
                limit: args.limit ?? 50,
                offset: args.offset ?? 0,
                response_format: args.response_format,
            }),
        );
    }
    return runGetTafseerOfAya(
        catalog,
        services,
        getTafseerOfAyaInput.parse({
            ...locator,
            downloaded_only: args.downloaded_only ?? true,
            response_format: args.response_format,
        }),
    );
}
