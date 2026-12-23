/**
 * shamela_read — unified page/book reading tool.
 *
 * Merges the single-page, consecutive-range, chapter-section and page-services
 * tools, and adds printed-page lookup and bounded batch reads of non-consecutive
 * pages. Underlying readers (`runGetPage`, `runGetPagesRange`,
 * `runGetBookSection`, `runGetPageServices`) remain the single implementations.
 */

import { z } from "zod";

import type { BookRecord, Catalog } from "../catalog.js";
import { formatShortCitation } from "../citation.js";
import { MULTIPAGE_CHAR_BUDGET } from "../constants.js";
import { badArg, pageNotFound, ShamelaError } from "../errors.js";
import { header, renderResponse, westernizeDigits, type RenderedResponse } from "../format.js";
import { requireDownloadedBook } from "../gate.js";
import type { Helper } from "../helper.js";
import { num, pick } from "../i18n/labels.js";
import { getPageLabels } from "../i18n/tools/getPage.js";
import { getPagesRangeLabels } from "../i18n/tools/getPagesRange.js";
import { readLabels } from "../i18n/tools/read.js";
import { trimPagesByBudget } from "../longtext.js";
import type { PageRow, PageStore } from "../pages.js";
import { ResponseFormatInput } from "../schemas.js";
import { getBookSectionInput, runGetBookSection } from "./getBookSection.js";
import { getPageInput, runGetPage, type GetPageOutput } from "./getPage.js";
import { getPageServicesInput, runGetPageServices, type GetPageServicesOutput } from "./getPageServices.js";
import { getPagesRangeInput, runGetPagesRange } from "./getPagesRange.js";

export const readInputShape = {
    book_id: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Book ID (single, printed, range, or section mode)."),
    page_id: z.number().int().positive().optional().describe("Internal page ID for a single-page read."),
    printed_page: z
        .union([z.number().int().positive(), z.string().min(1)])
        .optional()
        .describe(
            "Printed page number for a single-page read (numbering restarts per volume; pair with part, e.g. part: 2).",
        ),
    part: z
        .union([z.string().min(1), z.number().int().positive()])
        .optional()
        .describe(
            "Volume/part label for printed_page (e.g. part: 2); multi-volume books repeat printed page numbers in each part.",
        ),
    start_page_id: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("First page ID for a consecutive range."),
    count: z
        .number()
        .int()
        .min(1)
        .max(20)
        .optional()
        .describe("Pages to fetch with start_page_id (1-20, default 5)."),
    title_id: z.number().int().positive().optional().describe("Chapter title ID for a section read."),
    max_pages: z
        .number()
        .int()
        .min(1)
        .max(100)
        .optional()
        .describe("Max pages for a section read (1-100, default 30)."),
    pages: z
        .array(
            z
                .object({
                    book_id: z.number().int().positive(),
                    page_id: z.number().int().positive(),
                })
                .strict(),
        )
        .min(1)
        .max(8)
        .optional()
        .describe("Up to 8 non-consecutive {book_id, page_id} pairs."),
    keep_html: z.boolean().default(false).describe("Keep inline HTML markers."),
    body_part: z.number().int().min(1).optional().describe("1-based part for a long body (default 1)."),
    around_phrase: z.string().min(2).optional().describe("Return a window around this phrase."),
    around_radius: z
        .number()
        .int()
        .min(40)
        .max(2000)
        .optional()
        .describe("Characters either side of around_phrase (40-2000, default 300)."),
    include_services: z
        .boolean()
        .optional()
        .describe("Include aya/hadith/isnad service annotations for a single page."),
    ...ResponseFormatInput,
};
export const readInput = z.object(readInputShape).strict();
export type ReadInput = z.infer<typeof readInput>;

export type ReadSingleOutput = GetPageOutput &
    Partial<GetPageServicesOutput> & {
        services?: GetPageServicesOutput;
        resolved_from_printed_page?: boolean;
        requested_printed_page?: number;
        requested_part?: string | null;
    };

export interface PrintedPageMatch {
    page_id: number;
    printed_page: string | null;
    part: string | null;
    page: number | null;
}

export interface ReadPrintedMatchesOutput {
    mode: "printed_page";
    ambiguous: true;
    book_id: number;
    book_name: string;
    author_name: string | null;
    requested_printed_page: number;
    requested_part: string | null;
    matches: PrintedPageMatch[];
    note: string;
}

export interface BatchReadPage {
    book_id: number;
    book_name: string;
    author_name: string | null;
    page_id: number;
    printed_page: string | null;
    part: string | null;
    body: string;
    foot: string;
    comment: string;
    citation: string;
    citation_auto_numbered: boolean;
}

export interface ReadBatchOutput {
    mode: "pages";
    requested_count: number;
    returned: number;
    trimmed: boolean;
    _display: string | null;
    pages: BatchReadPage[];
}

export type ReadOutput =
    | ReadSingleOutput
    | ReadPrintedMatchesOutput
    | ReadBatchOutput
    | Awaited<ReturnType<typeof runGetPagesRange>>["structuredContent"]
    | Awaited<ReturnType<typeof runGetBookSection>>["structuredContent"];

const HTML_TAG_RE = /<[^>]+>/g;

export function parsePrintedPage(value: number | string): {
    printed: number;
    derivedPart: string | null;
} {
    if (typeof value === "number") {
        if (!Number.isInteger(value) || value < 1) {
            throw badArg(pick(readLabels).invalidPrinted(String(value)));
        }
        return { printed: value, derivedPart: null };
    }
    const normalized = westernizeDigits(value.trim());
    const withPart = /^(\d+)\s*\/\s*(\d+)$/.exec(normalized);
    if (withPart) {
        const printed = Number(withPart[2]);
        if (!Number.isInteger(printed) || printed < 1) {
            throw badArg(pick(readLabels).invalidPrinted(value));
        }
        return { printed, derivedPart: withPart[1]! };
    }
    if (!/^\d+$/.test(normalized) || Number(normalized) < 1) {
        throw badArg(pick(readLabels).invalidPrinted(value));
    }
    return { printed: Number(normalized), derivedPart: null };
}

export function parsePrintedNumber(value: number | string): number {
    return parsePrintedPage(value).printed;
}

function normalizePart(value: string | number): string {
    return westernizeDigits(String(value).trim());
}

/**
 * Validate mode selection and reject parameters belonging to another read mode
 * before the backend is touched.
 */
export function validateReadInput(args: ReadInput): void {
    const conflicts: string[] = [];
    const hasPagesList = args.pages !== undefined;
    const hasPageId = args.page_id !== undefined;
    const hasPrinted = args.printed_page !== undefined;
    const hasRange = args.start_page_id !== undefined;
    const hasSection = args.title_id !== undefined;
    const hasSingle = hasPageId || hasPrinted;
    const hasSingleOnly =
        args.body_part !== undefined ||
        args.around_phrase !== undefined ||
        args.around_radius !== undefined ||
        args.include_services !== undefined;

    if (hasPrinted) {
        const parsed = parsePrintedPage(args.printed_page!);
        if (parsed.derivedPart !== null && args.part !== undefined && normalizePart(args.part) !== parsed.derivedPart) {
            conflicts.push("`part` conflicts with the part encoded in `printed_page`.");
        }
    }
    if (args.around_radius !== undefined && args.around_phrase === undefined) {
        conflicts.push("`around_radius` is only valid with `around_phrase`.");
    }

    if (hasPagesList) {
        if (args.book_id !== undefined) {
            conflicts.push("`book_id` cannot be combined with `pages`; each item carries its own book_id.");
        }
        if (hasPageId || hasPrinted || hasRange || hasSection) {
            conflicts.push("`pages` cannot be combined with page_id, printed_page, start_page_id, or title_id.");
        }
        if (args.count !== undefined) conflicts.push("`count` is only valid with start_page_id.");
        if (args.max_pages !== undefined) conflicts.push("`max_pages` is only valid with title_id.");
        if (args.part !== undefined) conflicts.push("`part` is only valid with printed_page.");
        if (hasSingleOnly) {
            conflicts.push(
                "`body_part`, `around_phrase`, `around_radius`, and `include_services` are only valid for single-page reads.",
            );
        }
    } else {
        if (args.book_id === undefined) {
            conflicts.push("`book_id` is required unless `pages` batch mode is used.");
        }
        if (hasPageId && hasPrinted) conflicts.push("Provide either `page_id` or `printed_page`, not both.");
        if (hasRange && hasSection) conflicts.push("`start_page_id` cannot be combined with `title_id`.");
        if (hasSingle && hasRange) conflicts.push("Single-page parameters cannot be combined with `start_page_id`.");
        if (hasSingle && hasSection) conflicts.push("Single-page parameters cannot be combined with `title_id`.");
        if (!hasPageId && !hasPrinted && !hasRange && !hasSection) {
            conflicts.push("Provide one read mode: page_id, printed_page, start_page_id, title_id, or pages.");
        }
        if (!hasSingle) {
            if (hasSingleOnly) {
                conflicts.push(
                    "`body_part`, `around_phrase`, `around_radius`, and `include_services` are only valid for single-page reads.",
                );
            }
        }
        if (!hasRange && args.count !== undefined) {
            conflicts.push("`count` is only valid with start_page_id.");
        }
        if (!hasSection && args.max_pages !== undefined) {
            conflicts.push("`max_pages` is only valid with title_id.");
        }
        if (!hasPrinted && args.part !== undefined) {
            conflicts.push("`part` is only valid with printed_page.");
        }
    }

    if (conflicts.length > 0) {
        throw badArg(`Invalid shamela_read parameters: ${conflicts.join(" ")}`);
    }
}

async function renderSingleRead(
    helper: Helper,
    catalog: Catalog,
    pages: PageStore,
    args: ReadInput,
    resolvedPageId: number,
    extras?: Partial<ReadSingleOutput>,
): Promise<RenderedResponse<ReadSingleOutput>> {
    const wantsServices = args.include_services === true;
    const pageRes = await runGetPage(
        helper,
        catalog,
        pages,
        getPageInput.parse({
            book_id: args.book_id!,
            page_id: resolvedPageId,
            keep_html: args.keep_html,
            body_part: args.body_part ?? 1,
            ...(args.around_phrase !== undefined ? { around_phrase: args.around_phrase } : {}),
            around_radius: args.around_radius ?? 300,
            response_format: wantsServices ? "markdown" : args.response_format,
        }),
    );
    let payload: ReadSingleOutput = { ...pageRes.structuredContent, ...extras };
    let markdown = pageRes.content[0]!.text;

    if (wantsServices) {
        const servicesRes = await runGetPageServices(
            catalog,
            pages,
            getPageServicesInput.parse({
                book_id: args.book_id!,
                page_id: resolvedPageId,
                response_format: "markdown",
            }),
        );
        payload = {
            ...payload,
            ...servicesRes.structuredContent,
            services: servicesRes.structuredContent,
        };
        markdown = `${markdown}\n\n${servicesRes.content[0]!.text}`;
    }

    if (wantsServices || extras) {
        return renderResponse(payload, args.response_format, () => markdown);
    }
    return pageRes as RenderedResponse<ReadSingleOutput>;
}

async function runBatchRead(
    helper: Helper,
    catalog: Catalog,
    pages: PageStore,
    args: ReadInput,
): Promise<RenderedResponse<ReadBatchOutput>> {
    const items = args.pages!;
    interface BookGroup {
        rec: BookRecord;
        mainAuthor: ReturnType<Catalog["bookAuthors"]>[number] | null;
        pageIds: number[];
    }
    const groups = new Map<number, BookGroup>();
    for (const item of items) {
        let group = groups.get(item.book_id);
        if (!group) {
            const rec = requireDownloadedBook(catalog, item.book_id);
            group = { rec, mainAuthor: catalog.bookAuthors(rec)[0] ?? null, pageIds: [] };
            groups.set(item.book_id, group);
        }
        group.pageIds.push(item.page_id);
    }

    const rowsByBook = new Map<number, Map<number, PageRow>>();
    const contentByBook = new Map<
        number,
        Map<number, { body: string; foot: string; comment: string }>
    >();
    for (const [bookId, group] of groups) {
        const rows = await pages.getPagesRows(bookId, group.pageIds);
        const rowMap = new Map<number, PageRow>();
        rows.forEach((row, i) => {
            if (row) rowMap.set(group.pageIds[i]!, row);
        });
        rowsByBook.set(bookId, rowMap);

        const batch = await helper.request<{
            results: Array<{ page_id: number; body: string; foot: string; comment: string }>;
        }>("get_pages_batch", { book_id: bookId, page_ids: group.pageIds });
        contentByBook.set(
            bookId,
            new Map((batch.results ?? []).map((r) => [r.page_id, r])),
        );
    }

    const stripIfHtml = (s: string) =>
        args.keep_html ? s : s.replace(HTML_TAG_RE, "").replace(/\r/g, "\n");

    const allPages: BatchReadPage[] = [];
    for (const item of items) {
        const group = groups.get(item.book_id)!;
        const row = rowsByBook.get(item.book_id)?.get(item.page_id);
        if (!row) throw pageNotFound(item.book_id, item.page_id);
        const c = contentByBook.get(item.book_id)?.get(item.page_id) ?? {
            body: "",
            foot: "",
            comment: "",
        };
        const printed = await pages.printedPage(item.book_id, item.page_id);
        allPages.push({
            book_id: item.book_id,
            book_name: group.rec.book_name,
            author_name: catalog.mainAuthorName(group.rec),
            page_id: item.page_id,
            printed_page: printed,
            part: row.part,
            body: stripIfHtml(c.body),
            foot: stripIfHtml(c.foot),
            comment: stripIfHtml(c.comment),
            citation: formatShortCitation(group.rec, group.mainAuthor, {
                page_id: item.page_id,
                part: row.part,
                page: row.page,
            }),
            citation_auto_numbered: group.rec.printed !== 1,
        });
    }

    const { kept, trimmed } = trimPagesByBudget(allPages, MULTIPAGE_CHAR_BUDGET);
    const L = pick(readLabels);
    const out: ReadBatchOutput = {
        mode: "pages",
        requested_count: items.length,
        returned: kept.length,
        trimmed,
        _display: trimmed ? L.batchTrimmed(num(kept.length), num(items.length)) : null,
        pages: kept,
    };

    return renderResponse(out, args.response_format, (data) => {
        const P = pick(getPageLabels);
        const R = pick(getPagesRangeLabels);
        const lines = [header(1, L.batchHeading(num(data.returned)))];
        if (data._display) lines.push("", `> *${data._display}*`);
        for (const p of data.pages) {
            lines.push("", header(2, p.book_name));
            if (p.author_name) lines.push(`*${p.author_name}*`);
            lines.push(
                header(3, R.page(p.printed_page ? num(p.printed_page) : null, String(p.page_id))),
            );
            if (p.body) lines.push(p.body);
            if (p.foot) lines.push("", header(3, P.hashiya), p.foot);
            if (p.comment) lines.push("", header(3, P.comment), p.comment);
            lines.push("", `- **${P.citation}**: ${p.citation}`);
            if (p.citation_auto_numbered) lines.push(P.autoNumbered);
        }
        return lines.join("\n");
    });
}

async function runPrintedPageRead(
    helper: Helper,
    catalog: Catalog,
    pages: PageStore,
    args: ReadInput,
    bookId: number,
): Promise<RenderedResponse<ReadOutput>> {
    const rec = requireDownloadedBook(catalog, bookId);
    const parsed = parsePrintedPage(args.printed_page!);
    const printedNumber = parsed.printed;
    const explicitPart = args.part !== undefined ? normalizePart(args.part) : null;
    const requestedPart = explicitPart ?? parsed.derivedPart;

    let matchedIds = await pages.pageIdsForPrintedPage(bookId, printedNumber);
    if (requestedPart !== null && matchedIds.length > 0) {
        const rows = await pages.getPagesRows(bookId, matchedIds);
        matchedIds = matchedIds.filter((_id, i) => (rows[i]?.part ?? null) === requestedPart);
    }

    const L = pick(readLabels);
    if (matchedIds.length === 0) {
        throw new ShamelaError(
            "PAGE_NOT_FOUND",
            L.printedNotFound(String(bookId), num(printedNumber), requestedPart),
        );
    }

    if (matchedIds.length > 1) {
        const rows = await pages.getPagesRows(bookId, matchedIds);
        const matches: PrintedPageMatch[] = [];
        for (let i = 0; i < matchedIds.length; i++) {
            const id = matchedIds[i]!;
            const row = rows[i];
            const printed = await pages.printedPage(bookId, id);
            matches.push({
                page_id: id,
                printed_page: printed,
                part: row?.part ?? null,
                page: row?.page ?? null,
            });
        }
        const out: ReadPrintedMatchesOutput = {
            mode: "printed_page",
            ambiguous: true,
            book_id: bookId,
            book_name: rec.book_name,
            author_name: catalog.mainAuthorName(rec),
            requested_printed_page: printedNumber,
            requested_part: requestedPart,
            matches,
            note: L.ambiguousNote(num(printedNumber), num(matches.length)),
        };
        return renderResponse(out, args.response_format, (data) => {
            const lines = [header(1, data.book_name)];
            if (data.author_name) lines.push(`*${data.author_name}*`);
            lines.push("", `> *${data.note}*`, "");
            for (const m of data.matches) {
                lines.push(
                    L.matchLine(
                        String(m.page_id),
                        m.printed_page ? num(m.printed_page) : null,
                        m.part,
                    ),
                );
            }
            return lines.join("\n");
        });
    }

    return renderSingleRead(helper, catalog, pages, args, matchedIds[0]!, {
        resolved_from_printed_page: true,
        requested_printed_page: printedNumber,
        requested_part: requestedPart,
    });
}

export async function runRead(
    helper: Helper,
    catalog: Catalog,
    pages: PageStore,
    args: ReadInput,
): Promise<RenderedResponse<ReadOutput>> {
    validateReadInput(args);

    if (args.pages !== undefined) {
        return runBatchRead(helper, catalog, pages, args);
    }
    if (args.printed_page !== undefined) {
        return runPrintedPageRead(helper, catalog, pages, args, args.book_id!);
    }
    if (args.page_id !== undefined) {
        return renderSingleRead(helper, catalog, pages, args, args.page_id);
    }
    if (args.start_page_id !== undefined) {
        return runGetPagesRange(
            helper,
            catalog,
            pages,
            getPagesRangeInput.parse({
                book_id: args.book_id!,
                start_page_id: args.start_page_id,
                count: args.count ?? 5,
                keep_html: args.keep_html,
                response_format: args.response_format,
            }),
        );
    }
    return runGetBookSection(
        helper,
        catalog,
        pages,
        getBookSectionInput.parse({
            book_id: args.book_id!,
            title_id: args.title_id!,
            max_pages: args.max_pages ?? 30,
            keep_html: args.keep_html,
            response_format: args.response_format,
        }),
    );
}
