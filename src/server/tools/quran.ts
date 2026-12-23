/**
 * shamela_quran — unified Qur'an search and verse reading.
 *
 * - `query`: text search in the Qur'an (with prefix-variant expansion).
 * - `aya_id` or `surah` + `aya`: read one verse.
 * - `aya_from` + `aya_to` (short range, max 10 verses): read consecutive verses.
 */

import { z } from "zod";

import { MAX_LIMIT, QURAN_AYA_COUNT } from "../constants.js";
import { badArg } from "../errors.js";
import { header, renderResponse, type RenderedResponse } from "../format.js";
import type { Helper } from "../helper.js";
import { num, pick } from "../i18n/labels.js";
import { getAyaLabels } from "../i18n/tools/getAya.js";
import { quranLabels } from "../i18n/tools/quran.js";
import { ayaIdFromSurahAya, ayatInSurah } from "../quran.js";
import { OptionsInputShape, ResponseFormatInput } from "../schemas.js";
import { getAyaInput, runGetAya, type GetAyaOutput } from "./getAya.js";
import { runSearchQuran, searchQuranInput, type SearchQuranOutput } from "./searchQuran.js";

export const QURAN_RANGE_MAX = 10;

export const quranInputShape = {
    query: z.string().min(1).optional().describe("Quranic text query."),
    options: z
        .object({ wildcards: OptionsInputShape.wildcards })
        .strict()
        .optional()
        .describe("Query only: wildcards flag."),
    aya_id: z
        .number()
        .int()
        .min(1)
        .max(QURAN_AYA_COUNT)
        .optional()
        .describe("Cumulative aya ID (1-6236)."),
    surah: z.number().int().min(1).max(114).optional().describe("Surah number (1-114)."),
    aya: z.number().int().min(1).optional().describe("Aya number within the surah."),
    aya_from: z
        .number()
        .int()
        .min(1)
        .max(QURAN_AYA_COUNT)
        .optional()
        .describe("First aya_id of a short verse range (max 10)."),
    aya_to: z
        .number()
        .int()
        .min(1)
        .max(QURAN_AYA_COUNT)
        .optional()
        .describe("Last aya_id of a short verse range (max 10)."),
    limit: z.number().int().min(1).max(MAX_LIMIT).optional().describe("Query only: max hits."),
    offset: z.number().int().min(0).optional().describe("Query only: hits to skip."),
    ...ResponseFormatInput,
};
export const quranInput = z.object(quranInputShape).strict();
export type QuranInput = z.infer<typeof quranInput>;

export interface QuranRangeOutput {
    mode: "range";
    aya_from: number;
    aya_to: number;
    count: number;
    ayat: GetAyaOutput[];
}

export type QuranOutput = SearchQuranOutput | GetAyaOutput | QuranRangeOutput;

export function validateQuranInput(args: QuranInput): void {
    const conflicts: string[] = [];
    const hasQuery = args.query !== undefined;
    const hasAyaId = args.aya_id !== undefined;
    const hasSurah = args.surah !== undefined;
    const hasAya = args.aya !== undefined;
    const hasRange = args.aya_from !== undefined || args.aya_to !== undefined;
    const hasLocator = hasAyaId || hasSurah || hasAya || hasRange;

    if (hasQuery && hasLocator) {
        conflicts.push(
            "`query` cannot be combined with verse locators (aya_id, surah, aya, aya_from, aya_to).",
        );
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
    if (hasAyaId && (hasSurah || hasAya)) {
        conflicts.push("Provide either `aya_id` or `surah` + `aya`, not both.");
    }
    if (hasAyaId && hasRange) conflicts.push("`aya_id` cannot be combined with `aya_from`/`aya_to`.");
    if ((hasSurah || hasAya) && hasRange) {
        conflicts.push("`surah`/`aya` cannot be combined with `aya_from`/`aya_to`.");
    }
    if (hasRange) {
        if (args.aya_from === undefined || args.aya_to === undefined) {
            conflicts.push("Provide both `aya_from` and `aya_to`.");
        } else if (args.aya_from > args.aya_to) {
            conflicts.push("`aya_from` must be less than or equal to `aya_to`.");
        } else if (args.aya_to - args.aya_from + 1 > QURAN_RANGE_MAX) {
            conflicts.push(
                `\`aya_from\`/\`aya_to\` range must be at most ${QURAN_RANGE_MAX} verses.`,
            );
        }
    }
    if (!hasQuery && !hasAyaId && !(hasSurah && hasAya) && !hasRange) {
        conflicts.push(
            "Provide `query` (search), `aya_id`, `surah` + `aya`, or `aya_from` + `aya_to`.",
        );
    }
    if (!hasQuery) {
        if (args.options !== undefined) conflicts.push("`options` is only valid with `query`.");
        if (args.limit !== undefined) conflicts.push("`limit` is only valid with `query`.");
        if (args.offset !== undefined) conflicts.push("`offset` is only valid with `query`.");
    }

    if (conflicts.length > 0) {
        throw badArg(`Invalid shamela_quran parameters: ${conflicts.join(" ")}`);
    }
}

export async function runQuran(
    helper: Helper,
    args: QuranInput,
): Promise<RenderedResponse<QuranOutput>> {
    validateQuranInput(args);

    if (args.query !== undefined) {
        return runSearchQuran(
            helper,
            searchQuranInput.parse({
                query: args.query,
                ...(args.options !== undefined ? { options: args.options } : {}),
                limit: args.limit ?? 20,
                offset: args.offset ?? 0,
                response_format: args.response_format,
            }),
        );
    }

    if (args.aya_from !== undefined && args.aya_to !== undefined) {
        const ayat: GetAyaOutput[] = [];
        for (let id = args.aya_from; id <= args.aya_to; id++) {
            const res = await runGetAya(
                helper,
                getAyaInput.parse({ aya_id: id, response_format: "json" }),
            );
            ayat.push(res.structuredContent);
        }
        const out: QuranRangeOutput = {
            mode: "range",
            aya_from: args.aya_from,
            aya_to: args.aya_to,
            count: ayat.length,
            ayat,
        };
        return renderResponse(out, args.response_format, (data) => {
            const L = pick(quranLabels);
            const A = pick(getAyaLabels);
            const lines = [header(1, L.rangeHeading(num(data.aya_from), num(data.aya_to)))];
            for (const item of data.ayat) {
                lines.push("", header(2, A.heading(item.surah_name, num(item.surah), num(item.aya))));
                if (item.body) {
                    lines.push("", header(3, A.imlaei));
                    lines.push(item.body);
                }
                if (item.amiri) {
                    lines.push("", header(3, A.uthmani));
                    lines.push(item.amiri);
                }
            }
            return lines.join("\n");
        });
    }

    return runGetAya(
        helper,
        getAyaInput.parse({
            ...(args.aya_id !== undefined ? { aya_id: args.aya_id } : { surah: args.surah!, aya: args.aya! }),
            response_format: args.response_format,
        }),
    );
}
