/**
 * The tool surface: 21 tools in full mode, or 2 meta-tools in compact mode
 * (`shamela_describe`, `shamela_call`), plus 6 MCP resources.
 *
 * This module knows nothing about where the server is running. It takes a
 * `BackendProvider` — see `backend.ts` — and hands its parts to the tool
 * implementations under `tools/`. The desktop extension and a remote host both
 * arrive here through `registerAllTools`, so there is one registration list,
 * one set of descriptions, and one wire format for every consumer.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toJsonSchemaCompat } from "@modelcontextprotocol/sdk/server/zod-json-schema-compat.js";
import { z } from "zod";

import {
    createBackendProvider,
    type Backend,
    type BackendProvider,
    type PartialBackend,
    type ShamelaDeps,
} from "./backend.js";
import type { ServerMode, ServerOptions } from "./cli.js";
import { VERSION } from "./constants.js";
import { badArg, errorCode, formatErrorMessage } from "./errors.js";
import { buildGuideSectionText, buildGuideText } from "./guide.js";
import { withNeutralSchemas } from "./schemaCompat.js";
import { logSearchCall } from "./queryLogger.js";

import {
    getAuthorInputShape,
    runGetAuthor,
} from "./tools/getAuthor.js";
import { getBookInputShape, runGetBook } from "./tools/getBook.js";
import {
    getCitationInputShape,
    runGetCitation,
} from "./tools/getCitation.js";
import { getTocInputShape, runGetToc } from "./tools/getToc.js";
import {
    listCategoriesInput,
    listCategoriesInputShape,
    runListCategories,
} from "./tools/listCategories.js";
import {
    searchTitlesInputShape,
    runSearchTitles,
} from "./tools/searchTitles.js";
import { healthInput, healthInputShape, runHealth } from "./tools/health.js";
import { messages } from "./i18n/index.js";
import { OUTPUT_SCHEMAS } from "./outputSchemas.js";
import { runSuggestDownload, suggestDownloadInputShape } from "./tools/suggestDownload.js";
import { runVerifyQuote, verifyQuoteInputShape } from "./tools/verifyQuote.js";
import { runScanConsensus, scanConsensusInputShape } from "./tools/scanConsensus.js";
import { runResearchScope, researchScopeInputShape } from "./tools/researchScope.js";
import { rootStatsInputShape, runRootStats } from "./tools/rootStats.js";
import { guideInputShape, runGuide } from "./tools/guide.js";
import { skillInputShape, runSkill } from "./tools/skill.js";
import { searchInputShape, runSearch, validateSearchInput, type SearchInput, type SearchMode } from "./tools/search.js";
import { readInputShape, runRead, validateReadInput, type ReadInput } from "./tools/read.js";
import { tafsirInputShape, runTafsir, validateTafsirInput, type TafsirInput } from "./tools/tafsir.js";
import { findInputShape, runFind, validateFindInput, type FindInput } from "./tools/find.js";
import { listBooksInputShape, runListBooks, validateListBooksInput, type ListBooksInput } from "./tools/listBooks.js";
import { quranInputShape, runQuran, validateQuranInput, type QuranInput } from "./tools/quran.js";
import { hadithInputShape, runHadith, validateHadithInput, type HadithInput } from "./tools/hadith.js";
import type { SkillDocs } from "./skill.js";

const COMMON_ANNOTATIONS = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
} as const;

type ToolResult = {
    content: Array<{ type: "text"; text: string }>;
    structuredContent?: Record<string, unknown>;
    isError?: boolean;
};

interface ToolContext {
    provider: BackendProvider;
    skillDocs: SkillDocs | undefined;
    server: McpServer;
}

interface ToolDef {
    name: string;
    description: string;
    inputShape: Record<string, z.ZodTypeAny>;
    outputSchema: unknown;
    run: (ctx: ToolContext, args: unknown) => Promise<ToolResult>;
}

function wrapErr(err: unknown): ToolResult {
    return {
        isError: true,
        content: [
            {
                type: "text",
                text: `${errorCode(err)}: ${formatErrorMessage(err)}`,
            },
        ],
    };
}

function toolDef<A = unknown>(def: {
    name: string;
    description: string;
    inputShape: Record<string, z.ZodTypeAny>;
    run: (ctx: ToolContext, args: A) => Promise<unknown> | unknown;
}): ToolDef {
    return {
        name: def.name,
        description: def.description,
        inputShape: def.inputShape,
        outputSchema: (OUTPUT_SCHEMAS as Record<string, unknown>)[def.name] as never,
        run: async (ctx, args) => {
            try {
                return (await def.run(ctx, args as A)) as ToolResult;
            } catch (e) {
                return wrapErr(e);
            }
        },
    };
}

/** Full-mode tool registry, in the order tools are listed. */
export const FULL_TOOL_DEFS: ToolDef[] = [
    toolDef<SearchInput>({
        name: "shamela_search",
        description:
            "Search downloaded book pages. Modes: pages (default AND query), phrase (consecutive words), near (proximity), exact (preserve diacritics/hamza/digits), boolean (all_of/any_of/none_of).",
        inputShape: searchInputShape,
        run: async ({ provider }, args) => {
            validateSearchInput(args);
            const b = await provider.get();
            return runSearch(b.helper, b.catalog, b.pages, args);
        },
    }),
    toolDef({
        name: "shamela_search_titles",
        description: "Search chapter and section titles in downloaded books.",
        inputShape: searchTitlesInputShape,
        run: async ({ provider }, args: Parameters<typeof runSearchTitles>[2]) => {
            const b = await provider.get();
            return runSearchTitles(b.helper, b.catalog, args);
        },
    }),
    toolDef<ReadInput>({
        name: "shamela_read",
        description:
            "Read book pages: by page_id, by printed_page (+ part), a consecutive range (start_page_id + count), a chapter/section (title_id), or a batch of up to 8 {book_id, page_id} pairs. Single-page reads support body_part, around_phrase, and include_services.",
        inputShape: readInputShape,
        run: async ({ provider }, args) => {
            validateReadInput(args);
            const b = await provider.get();
            return runRead(b.helper, b.catalog, b.pages, args);
        },
    }),
    toolDef({
        name: "shamela_get_toc",
        description: "Get a book's table of contents tree, or the chapter ancestor chain for a page.",
        inputShape: getTocInputShape,
        run: async ({ provider }, args: Parameters<typeof runGetToc>[3]) => {
            const b = await provider.get();
            return runGetToc(b.helper, b.catalog, b.pages, args);
        },
    }),
    toolDef<FindInput>({
        name: "shamela_find",
        description:
            "Find books or authors by name or text: target=all resolves a name to IDs (default), target=books searches the book catalogue, target=authors searches the author catalogue.",
        inputShape: findInputShape,
        run: async ({ provider }, args) => {
            validateFindInput(args);
            const b = await provider.get();
            return runFind(b.helper, b.catalog, args);
        },
    }),
    toolDef({
        name: "shamela_get_book",
        description: "Get book metadata: title, authors, category, type, dates, download status, and missing citation fields. Set include_parts=true to include volume/part list and page count.",
        inputShape: getBookInputShape,
        run: async ({ provider }, args: Parameters<typeof runGetBook>[3]) => {
            const b = await provider.get();
            return runGetBook(b.catalog, b.pages, b.helper, args);
        },
    }),
    toolDef({
        name: "shamela_get_author",
        description: "Get author metadata (name, death year) and optionally their books.",
        inputShape: getAuthorInputShape,
        run: async ({ provider }, args: Parameters<typeof runGetAuthor>[1]) => {
            const b = await provider.get();
            return runGetAuthor(b.catalog, args);
        },
    }),
    toolDef({
        name: "shamela_list_categories",
        description: "List library categories with book counts and downloaded counts.",
        inputShape: listCategoriesInputShape,
        run: async ({ provider }, args: Parameters<typeof runListCategories>[1]) => {
            const b = await provider.get();
            return runListCategories(b.catalog, args);
        },
    }),
    toolDef<ListBooksInput>({
        name: "shamela_list_books",
        description:
            "List books. With any temporal bound (composed_from/composed_to or died_from/died_to) filters the catalogue by Shamela book_date and/or main-author death year; without one lists downloaded books (category_id, etc.). Note: book_date is not a composition year.",
        inputShape: listBooksInputShape,
        run: async ({ provider }, args) => {
            validateListBooksInput(args);
            const b = await provider.get();
            return runListBooks(b.catalog, b.pages, args);
        },
    }),
    toolDef({
        name: "shamela_get_citation",
        description: "Format a citation in shamela, short, or full style.",
        inputShape: getCitationInputShape,
        run: async ({ provider }, args: Parameters<typeof runGetCitation>[2]) => {
            const b = await provider.get();
            return runGetCitation(b.catalog, b.pages, args);
        },
    }),
    toolDef<QuranInput>({
        name: "shamela_quran",
        description:
            "Search the Qur'an by text (query, prefix-expanded), or read verses by aya_id, surah+aya, or a short aya_from/aya_to range (max 10).",
        inputShape: quranInputShape,
        run: async ({ provider }, args) => {
            validateQuranInput(args);
            const b = await provider.get();
            return runQuran(b.helper, args);
        },
    }),
    toolDef<TafsirInput>({
        name: "shamela_tafsir",
        description:
            "Tafsir of a verse: mode=texts fetches attributed tafsir texts (default), mode=coverage reports downloaded tafsir coverage per book, mode=curated lists Shamela's curated tafseer.db index.",
        inputShape: tafsirInputShape,
        run: async ({ provider }, args) => {
            validateTafsirInput(args);
            const b = await provider.get();
            return runTafsir(b.helper, b.catalog, b.services, b.pages, b.ayaIndex, args);
        },
    }),
    toolDef<HadithInput>({
        name: "shamela_hadith",
        description:
            "Find a hadith by text (query) with takhrij across downloaded books, or list books citing a numeric hadith_key.",
        inputShape: hadithInputShape,
        run: async ({ provider }, args) => {
            validateHadithInput(args);
            const b = await provider.get();
            return runHadith(b.helper, b.catalog, b.pages, b.services, args);
        },
    }),
    toolDef({
        name: "shamela_health",
        description: "Self-diagnostics: server version, catalog/downloaded counts, and a read spot-check.",
        inputShape: healthInputShape,
        run: async ({ provider }, args: Parameters<typeof runHealth>[4]) => {
            let b: Backend | null = null;
            let partial: PartialBackend | null = null;
            try {
                b = await provider.get();
            } catch (startupError) {
                partial = await provider.partial(startupError);
            }
            if (b) {
                return runHealth(b.catalog, b.pages, b.helper, b.ayaIndex, args, undefined, b.paths);
            }
            return runHealth(
                partial!.catalog,
                partial!.pages,
                null,
                null,
                args,
                { startupError: partial!.startupError, paths: partial!.paths },
            );
        },
    }),
    toolDef({
        name: "shamela_root_stats",
        description: "Profile the distribution of an Arabic root across downloaded books (morphological search).",
        inputShape: rootStatsInputShape,
        run: async ({ provider }, args: Parameters<typeof runRootStats>[2]) => {
            const b = await provider.get();
            return runRootStats(b.helper, b.catalog, args);
        },
    }),
    toolDef({
        name: "shamela_guide",
        description: "Return the extension guide (sections: all/الكل, rules/القواعد, tools/الأدوات, tips/النصائح).",
        inputShape: guideInputShape,
        run: (_ctx, args: Parameters<typeof runGuide>[0]) => runGuide(args),
    }),
    toolDef({
        name: "shamela_suggest_download",
        description: "Check a book in the full catalogue: downloaded, available to download, or unavailable.",
        inputShape: suggestDownloadInputShape,
        run: async ({ provider }, args: Parameters<typeof runSuggestDownload>[1]) => {
            const b = await provider.get();
            return runSuggestDownload(b.catalog, args);
        },
    }),
    toolDef({
        name: "shamela_verify_quote",
        description: "Verify a quotation against its credited page or the downloaded library (verbatim/differs/partial/not_found/unverifiable).",
        inputShape: verifyQuoteInputShape,
        run: async ({ provider }, args: Parameters<typeof runVerifyQuote>[3]) => {
            const b = await provider.get();
            return runVerifyQuote(b.helper, b.catalog, b.pages, args);
        },
    }),
    toolDef({
        name: "shamela_scan_consensus",
        description: "Scan agreement/disagreement formulas around a subject to locate where it is settled or disputed.",
        inputShape: scanConsensusInputShape,
        run: async ({ provider }, args: Parameters<typeof runScanConsensus>[3]) => {
            const b = await provider.get();
            return runScanConsensus(b.helper, b.catalog, b.pages, args);
        },
    }),
    toolDef({
        name: "shamela_research_scope",
        description: "Measure term coverage per madhhab with found/silent/cannot_tell status per school.",
        inputShape: researchScopeInputShape,
        run: async ({ provider }, args: Parameters<typeof runResearchScope>[2]) => {
            const b = await provider.get();
            return runResearchScope(b.helper, b.catalog, args);
        },
    }),
    toolDef({
        name: "shamela_skill",
        description: "Return the embedded researcher skill (sections: all/الكل, skill/المهارة, rules/القواعد, tools/الأدوات).",
        inputShape: skillInputShape,
        run: ({ skillDocs }, args: Parameters<typeof runSkill>[0]) => runSkill(args, skillDocs),
    }),
];

/** Names of every full-mode tool (used by manifest/skill drift guards). */
export const FULL_TOOL_NAMES: string[] = FULL_TOOL_DEFS.map((d) => d.name);

const TOOL_BY_NAME = new Map(FULL_TOOL_DEFS.map((d) => [d.name, d]));

/** Legacy single-purpose search names accepted by compact-mode `shamela_call`. */
export const LEGACY_SEARCH_ALIASES: Record<string, SearchMode> = {
    shamela_search_pages: "pages",
    shamela_search_phrase: "phrase",
    shamela_search_exact: "exact",
    shamela_search_boolean: "boolean",
};

export interface LegacyToolAlias {
    tool: string;
    note: string;
    mapArgs?: (rawArgs: Record<string, unknown>) => Record<string, unknown>;
}

function isSearchToolName(name: string): boolean {
    return name === "shamela_search" || name.startsWith("shamela_search_");
}

function mapSearchAliasArgs(
    toolName: string,
    rawArgs: Record<string, unknown>,
): Record<string, unknown> {
    const legacyMode = LEGACY_SEARCH_ALIASES[toolName]!;
    const mode =
        toolName === "shamela_search_phrase" && rawArgs.mode === "near" ? "near" : legacyMode;

    if (toolName === "shamela_search_exact") {
        const { preserve, ...rest } = rawArgs;
        const existingOptions =
            typeof rest.options === "object" && rest.options !== null
                ? (rest.options as Record<string, unknown>)
                : {};
        const options = {
            ...existingOptions,
            ...(typeof preserve === "object" && preserve !== null
                ? (preserve as Record<string, unknown>)
                : {}),
        };
        return { ...rest, mode: "exact", options };
    }

    if (toolName === "shamela_search_phrase" || toolName === "shamela_search_boolean") {
        const { search_in, ...rest } = rawArgs;
        const existingOptions =
            typeof rest.options === "object" && rest.options !== null
                ? (rest.options as Record<string, unknown>)
                : {};
        const options =
            search_in !== undefined ? { ...existingOptions, search_in } : rest.options;
        return {
            ...rest,
            mode,
            ...(options !== undefined ? { options } : {}),
        };
    }

    return { ...rawArgs, mode };
}

/**
 * Every old single-purpose tool name, mapped to its unified replacement so
 * compact-mode `shamela_call` / `shamela_describe` keep old calls working.
 */
export const LEGACY_TOOL_ALIASES: Record<string, LegacyToolAlias> = {
    shamela_search_pages: {
        tool: "shamela_search",
        note: '"shamela_search_pages" is a legacy alias for shamela_search with mode="pages".',
        mapArgs: (a) => mapSearchAliasArgs("shamela_search_pages", a),
    },
    shamela_search_phrase: {
        tool: "shamela_search",
        note: '"shamela_search_phrase" is a legacy alias for shamela_search with mode="phrase" (or "near").',
        mapArgs: (a) => mapSearchAliasArgs("shamela_search_phrase", a),
    },
    shamela_search_exact: {
        tool: "shamela_search",
        note: '"shamela_search_exact" is a legacy alias for shamela_search with mode="exact".',
        mapArgs: (a) => mapSearchAliasArgs("shamela_search_exact", a),
    },
    shamela_search_boolean: {
        tool: "shamela_search",
        note: '"shamela_search_boolean" is a legacy alias for shamela_search with mode="boolean".',
        mapArgs: (a) => mapSearchAliasArgs("shamela_search_boolean", a),
    },
    shamela_get_page: {
        tool: "shamela_read",
        note: '"shamela_get_page" is a legacy alias for shamela_read.',
    },
    shamela_get_pages_range: {
        tool: "shamela_read",
        note: '"shamela_get_pages_range" is a legacy alias for shamela_read (start_page_id + count).',
    },
    shamela_get_book_section: {
        tool: "shamela_read",
        note: '"shamela_get_book_section" is a legacy alias for shamela_read (title_id).',
    },
    shamela_get_page_services: {
        tool: "shamela_read",
        note: '"shamela_get_page_services" is a legacy alias for shamela_read with include_services=true.',
        mapArgs: (a) => ({ ...a, include_services: true }),
    },
    shamela_get_tafseer_texts: {
        tool: "shamela_tafsir",
        note: '"shamela_get_tafseer_texts" is a legacy alias for shamela_tafsir with mode="texts".',
        mapArgs: (a) => ({ ...a, mode: "texts" }),
    },
    shamela_list_tafsirs_for_aya: {
        tool: "shamela_tafsir",
        note: '"shamela_list_tafsirs_for_aya" is a legacy alias for shamela_tafsir with mode="coverage".',
        mapArgs: (a) => ({ ...a, mode: "coverage" }),
    },
    shamela_get_tafseer_of_aya: {
        tool: "shamela_tafsir",
        note: '"shamela_get_tafseer_of_aya" is a legacy alias for shamela_tafsir with mode="curated".',
        mapArgs: (a) => ({ ...a, mode: "curated" }),
    },
    shamela_resolve: {
        tool: "shamela_find",
        note: '"shamela_resolve" is a legacy alias for shamela_find with target="all".',
        mapArgs: (a) => ({ ...a, target: "all" }),
    },
    shamela_search_books: {
        tool: "shamela_find",
        note: '"shamela_search_books" is a legacy alias for shamela_find with target="books".',
        mapArgs: (a) => ({ ...a, target: "books" }),
    },
    shamela_search_authors: {
        tool: "shamela_find",
        note: '"shamela_search_authors" is a legacy alias for shamela_find with target="authors".',
        mapArgs: (a) => ({ ...a, target: "authors" }),
    },
    shamela_list_downloaded_books: {
        tool: "shamela_list_books",
        note: '"shamela_list_downloaded_books" is a legacy alias for shamela_list_books.',
    },
    shamela_books_by_period: {
        tool: "shamela_list_books",
        note: '"shamela_books_by_period" is a legacy alias for shamela_list_books (with temporal bounds).',
    },
    shamela_search_quran: {
        tool: "shamela_quran",
        note: '"shamela_search_quran" is a legacy alias for shamela_quran (by query).',
    },
    shamela_get_aya: {
        tool: "shamela_quran",
        note: '"shamela_get_aya" is a legacy alias for shamela_quran (by aya_id or surah+aya).',
    },
    shamela_search_hadith: {
        tool: "shamela_hadith",
        note: '"shamela_search_hadith" is a legacy alias for shamela_hadith (by query).',
    },
    shamela_get_books_for_hadith: {
        tool: "shamela_hadith",
        note: '"shamela_get_books_for_hadith" is a legacy alias for shamela_hadith (by hadith_key).',
    },
    shamela_get_book_parts: {
        tool: "shamela_get_book",
        note: '"shamela_get_book_parts" is a legacy alias for shamela_get_book with include_parts=true.',
        mapArgs: (a) => ({ ...a, include_parts: true }),
    },
};

function mapLegacyCall(toolName: string, rawArgs: Record<string, unknown>): {
    name: string;
    args: Record<string, unknown>;
} {
    const alias = LEGACY_TOOL_ALIASES[toolName];
    if (!alias) return { name: toolName, args: rawArgs };
    return { name: alias.tool, args: alias.mapArgs ? alias.mapArgs(rawArgs) : rawArgs };
}

function toInputSchemaJson(shape: Record<string, z.ZodTypeAny>): Record<string, unknown> {
    const obj = z.object(shape).strict();
    const json = toJsonSchemaCompat(obj, { strictUnions: true, pipeStrategy: "input" });
    if (json && typeof json === "object" && "$schema" in json) {
        delete (json as Record<string, unknown>)["$schema"];
    }
    return json;
}

function registerFullTools(
    server: McpServer,
    provider: BackendProvider,
    skillDocs: SkillDocs | undefined,
    L: ReturnType<typeof messages>,
): void {
    for (const def of FULL_TOOL_DEFS) {
        const wrappedHandler = async (args: unknown) => {
            const res = await def.run({ provider, skillDocs, server }, args);
            try {
                if (isSearchToolName(def.name)) {
                    logSearchCall(server, def.name, args, res);
                }
            } catch {
                // Logging must never interrupt a search.
            }
            return res;
        };

        server.registerTool(
            def.name,
            {
                title:
                    (L.toolTitles as Record<string, string>)[def.name] ?? def.name,
                description: def.description,
                outputSchema: def.outputSchema as never,
                // Mirror the advertised `additionalProperties: false`: the SDK
                // validates raw shapes with a non-strict object unless wrapped.
                inputSchema: z.object(def.inputShape).strict(),
                annotations: COMMON_ANNOTATIONS,
            },
            wrappedHandler,
        );
    }
}

function registerCompactTools(
    server: McpServer,
    provider: BackendProvider,
    skillDocs: SkillDocs | undefined,
    L: ReturnType<typeof messages>,
): void {
    const describeInputShape = {
        tool: z.string().min(1).optional().describe("Tool name; omit to list all tools."),
        tools: z
            .array(z.string().min(1))
            .min(1)
            .max(10)
            .optional()
            .describe("Tool names to describe in one call (max 10)."),
    };
    const callInputShape = {
        tool: z.string().min(1).describe("Tool name."),
        arguments: z.record(z.unknown()).optional().describe("Arguments object for the tool."),
    };

    const describeOne = (requestedRaw: string): Record<string, unknown> => {
        const requested = requestedRaw.trim();
        const alias = LEGACY_TOOL_ALIASES[requested];
        const canonical = alias ? alias.tool : requested;
        const def = TOOL_BY_NAME.get(canonical);
        if (!def) {
            throw badArg(
                `Unknown tool "${requested}". Use shamela_describe with no arguments to list available tools.`,
            );
        }
        return {
            name: def.name,
            description: def.description,
            inputSchema: toInputSchemaJson(def.inputShape),
            ...(alias ? { note: alias.note } : {}),
        };
    };

    server.registerTool(
        "shamela_describe",
        {
            title: (L.compactToolTitles as Record<string, string>).shamela_describe ?? "Describe tools",
            description:
                "Compact mode: list available tools, or describe one or more tools' input schemas.",
            inputSchema: z.object(describeInputShape).strict(),
            annotations: COMMON_ANNOTATIONS,
        },
        async (args: { tool?: string; tools?: string[] }) => {
            try {
                if (args.tool !== undefined && args.tools !== undefined) {
                    throw badArg("Provide either `tool` or `tools`, not both.");
                }
                if (args.tools !== undefined) {
                    const payloads = args.tools.map((name) => describeOne(name));
                    return {
                        content: [{ type: "text" as const, text: JSON.stringify(payloads, null, 2) }],
                        structuredContent: { tools: payloads } as unknown as Record<string, unknown>,
                    };
                }
                if (args.tool === undefined) {
                    const tools = FULL_TOOL_DEFS.map((d) => ({
                        name: d.name,
                        description: d.description,
                    }));
                    return {
                        content: [
                            {
                                type: "text" as const,
                                text: tools.map((t) => `${t.name}: ${t.description}`).join("\n"),
                            },
                        ],
                        structuredContent: { mode: "compact", tools } as unknown as Record<string, unknown>,
                    };
                }

                const payload = describeOne(args.tool);
                return {
                    content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
                    structuredContent: payload,
                };
            } catch (e) {
                return wrapErr(e);
            }
        },
    );

    server.registerTool(
        "shamela_call",
        {
            title: (L.compactToolTitles as Record<string, string>).shamela_call ?? "Call tool",
            description: "Compact mode: invoke a tool by name with its arguments object.",
            inputSchema: z.object(callInputShape).strict(),
            annotations: COMMON_ANNOTATIONS,
        },
        async (args: { tool: string; arguments?: Record<string, unknown> }) => {
            try {
                const requested = args.tool.trim();
                if (requested === "shamela_describe" || requested === "shamela_call") {
                    throw badArg("shamela_call cannot invoke the compact meta-tools; call an underlying tool instead.");
                }
                const rawArgs = (args.arguments ?? {}) as Record<string, unknown>;
                const mapped = mapLegacyCall(requested, rawArgs);
                const def = TOOL_BY_NAME.get(mapped.name);
                if (!def) {
                    throw badArg(
                        `Unknown tool "${requested}". Use shamela_describe to list available tools.`,
                    );
                }
                const parsed = z.object(def.inputShape).strict().safeParse(mapped.args);
                if (!parsed.success) {
                    const detail = parsed.error.issues
                        .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
                        .join("; ");
                    throw badArg(`Invalid arguments for ${def.name}: ${detail}`);
                }
                const res = await def.run({ provider, skillDocs, server }, parsed.data);
                try {
                    if (isSearchToolName(def.name)) {
                        logSearchCall(server, def.name, parsed.data, res);
                    }
                } catch {
                    // Logging must never interrupt a search.
                }
                return res;
            } catch (e) {
                return wrapErr(e);
            }
        },
    );
}

function registerResources(
    server: McpServer,
    provider: BackendProvider,
    L: ReturnType<typeof messages>,
): void {
    server.registerResource(
        "categories",
        "shamela://categories",
        { title: L.resources.categories.title, description: L.resources.categories.description, mimeType: "application/json" },
        async (uri) => {
            const b = await provider.get();
            const r = runListCategories(b.catalog, listCategoriesInput.parse({ include_counts: true, response_format: "json" }));
            return { contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(r.structuredContent, null, 2) }] };
        },
    );
    server.registerResource(
        "downloaded",
        "shamela://downloaded",
        { title: L.resources.downloaded.title, description: L.resources.downloaded.description, mimeType: "application/json" },
        async (uri) => {
            const b = await provider.get();
            const tally = new Map<number, number>();
            const books = Array.from(b.catalog.downloadedBookIds()).map((id) => {
                const rec = b.catalog.bookRecord(id);
                const cid = rec?.book_category ?? -1;
                tally.set(cid, (tally.get(cid) ?? 0) + 1);
                return {
                    book_id: id,
                    book_name: rec?.book_name ?? null,
                    author_name: rec ? b.catalog.mainAuthorName(rec) : null,
                    category_id: rec?.book_category ?? null,
                    category: rec ? b.catalog.categoryPath(rec.book_category)[0] ?? null : null,
                    book_date: rec?.book_date ?? null,
                };
            });
            const by_category = Array.from(tally.entries())
                .map(([cid, count]) => ({
                    category_id: cid >= 0 ? cid : null,
                    category_name: cid >= 0 ? b.catalog.category(cid)?.category_name ?? String(cid) : null,
                    count,
                }))
                .sort((x, y) => y.count - x.count);
            return { contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify({ total: books.length, by_category, books }, null, 2) }] };
        },
    );
    server.registerResource(
        "guide",
        "shamela://guide",
        { title: L.resources.guide.title, description: L.resources.guide.description, mimeType: "text/markdown" },
        async (uri) => ({ contents: [{ uri: uri.href, mimeType: "text/markdown", text: buildGuideText() }] }),
    );
    server.registerResource(
        "rules",
        "shamela://rules",
        { title: L.resources.rules.title, description: L.resources.rules.description, mimeType: "text/markdown" },
        async (uri) => ({ contents: [{ uri: uri.href, mimeType: "text/markdown", text: buildGuideSectionText("القواعد") }] }),
    );
    server.registerResource(
        "schema",
        "shamela://schema",
        { title: L.resources.schema.title, description: L.resources.schema.description, mimeType: "text/markdown" },
        async (uri) => ({ contents: [{ uri: uri.href, mimeType: "text/markdown", text: L.schemaDoc }] }),
    );
    server.registerResource(
        "status",
        "shamela://status",
        { title: L.resources.status.title, description: L.resources.status.description, mimeType: "application/json" },
        async (uri) => {
            const b = await provider.get();
            const r = await runHealth(
                b.catalog,
                b.pages,
                b.helper,
                b.ayaIndex,
                healthInput.parse({ response_format: "json" }),
                undefined,
                b.paths,
            );
            return { contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(r.structuredContent, null, 2) }] };
        },
    );
}

function registerTools(
    server: McpServer,
    provider: BackendProvider,
    skillDocs: SkillDocs | undefined,
    mode: ServerMode,
): McpServer {
    // One catalogue for the whole server: the language is settled before any
    // tool is registered, and cannot change while the process runs.
    const L = messages();

    // Whatever transport this server is given, its schemas go out without a
    // dialect declaration — see schemaCompat.ts for the client that refused
    // them otherwise.
    const originalConnect = server.connect.bind(server);
    server.connect = (transport) => originalConnect(withNeutralSchemas(transport));

    if (mode === "compact") {
        registerCompactTools(server, provider, skillDocs, L);
    } else {
        registerFullTools(server, provider, skillDocs, L);
    }
    registerResources(server, provider, L);
    return server;
}

const SERVER_MODE = Symbol("shamela.serverMode");

/**
 * A bare MCP server carrying this project's identity, capabilities and model
 * instructions — the same three a host would otherwise have to copy.
 *
 * `options.instructions === false` omits `instructions` entirely from the
 * initialize response (`--no-instructions`).
 */
export function createMcpServer(options: ServerOptions = {}): McpServer {
    const L = messages();
    const mode: ServerMode = options.mode ?? "full";
    const instructions =
        options.instructions === false
            ? undefined
            : mode === "compact"
              ? L.compactInstructions
              : L.instructions;
    const server = new McpServer(
        { name: "shamela", version: VERSION },
        {
            capabilities: { tools: {}, resources: {} },
            ...(instructions !== undefined ? { instructions } : {}),
        },
    );
    (server as unknown as Record<symbol, unknown>)[SERVER_MODE] = mode;
    return server;
}

function serverModeOf(server: McpServer): ServerMode | undefined {
    return (server as unknown as Record<symbol, ServerMode | undefined>)[SERVER_MODE];
}

/**
 * Register the tool surface on a server the caller owns.
 *
 * This is the entry point for anyone embedding this library. `deps` carries
 * everything environment-specific — where the Shamela install is, how to read
 * its SQLite, how to reach the search helper — and nothing else is required.
 */
export function registerAllTools(
    server: McpServer,
    deps: ShamelaDeps,
    options: ServerOptions = {},
): BackendProvider {
    const provider = createBackendProvider(deps);
    const mode = options.mode ?? serverModeOf(server) ?? "full";
    registerTools(server, provider, deps.skillDocs, mode);
    return provider;
}

/**
 * Build a server around a backend that already exists.
 *
 * The tests use this: they construct one backend for the whole suite and would
 * otherwise pay a JVM cold start per file. `getPartialBackend` is what
 * `shamela_health` falls back to when `getBackend` throws; hosts that can still
 * read SQLite when the helper is unavailable should pass it, since without one
 * the health report loses everything it could still have said.
 */
export function createServer(
    getBackend: () => Promise<Backend>,
    getPartialBackend?: (startupError: unknown) => Promise<PartialBackend>,
    skillDocs?: SkillDocs,
    options: ServerOptions = {},
): McpServer {
    const mode = options.mode ?? "full";
    return registerTools(
        createMcpServer({ ...options, mode }),
        {
            get: getBackend,
            partial: async (startupError) =>
                getPartialBackend
                    ? getPartialBackend(startupError)
                    : { catalog: null, pages: null, paths: null, startupError },
            close: () => {},
        },
        skillDocs,
        mode,
    );
}

/**
 * Count what was actually registered, rather than trusting a number typed into
 * a log line. The hand-written count had already drifted once, and a startup
 * line that misreports the tool set is the least useful place to be wrong.
 */
export function countRegistered(server: McpServer): { tools: number; resources: number } {
    const bag = server as unknown as {
        _registeredTools?: Record<string, unknown>;
        _registeredResources?: Record<string, unknown>;
        _registeredResourceTemplates?: Record<string, unknown>;
    };
    return {
        tools: Object.keys(bag._registeredTools ?? {}).length,
        resources:
            Object.keys(bag._registeredResources ?? {}).length +
            Object.keys(bag._registeredResourceTemplates ?? {}).length,
    };
}
