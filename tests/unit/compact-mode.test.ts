import { describe, it, expect } from "vitest";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

import {
    createMcpServer,
    createServer,
    registerAllTools,
    type Backend,
} from "../../src/server/index.js";
import { ar } from "../../src/server/i18n/ar.js";
import { buildGuideSectionText } from "../../src/server/guide.js";

/** A backend nobody is allowed to reach: only pure tools should answer. */
const unusedBackend = async (): Promise<Backend> => {
    throw new Error("backend must not be reached by this test");
};

async function connect(server: ReturnType<typeof createMcpServer>) {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "compact-test", version: "1.0.0" }, { capabilities: {} });
    await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
    return client;
}

describe("initialize instructions trimming and --no-instructions", () => {
    it("sends two-line instructions by default in full mode", async () => {
        const client = await connect(createServer(unusedBackend));
        const instructions = client.getInstructions() ?? "";
        expect(instructions).toBe(ar.instructions);
        expect(instructions.trim().split("\n")).toHaveLength(2);
        expect(instructions).toContain("shamela_search");
        expect(instructions).toContain("shamela_guide");
        await client.close();
    });

    it("omits instructions entirely when disabled", async () => {
        const server = createMcpServer({ instructions: false });
        registerAllTools(server, {
            resolvePaths: async () => {
                throw new Error("not used");
            },
            db: { open: async () => null },
            createHelper: () => {
                throw new Error("not used");
            },
            log: () => {},
        });
        const client = await connect(server);
        expect(client.getInstructions()).toBeUndefined();
        await client.close();
    });

    it("moves detailed search rules into shamela_guide(section='rules') and shamela://rules", async () => {
        const client = await connect(createServer(unusedBackend));

        const guide = (await client.callTool({
            name: "shamela_guide",
            arguments: { section: "rules", response_format: "json" },
        })) as {
            isError?: boolean;
            structuredContent?: { section: string; text: string };
        };
        expect(guide.isError ?? false).toBe(false);
        expect(guide.structuredContent?.section).toBe("القواعد");
        expect(guide.structuredContent?.text).toContain("shamela_get_citation");
        expect(guide.structuredContent?.text).toContain("body");
        expect(guide.structuredContent?.text).toContain("shamela_search");
        expect(guide.structuredContent?.text).toBe(buildGuideSectionText("القواعد"));

        const { resources } = await client.listResources();
        expect(resources.map((r) => r.uri)).toContain("shamela://rules");
        const resource = await client.readResource({ uri: "shamela://rules" });
        const entry = resource.contents[0] as { mimeType?: string; text?: string };
        expect(entry.mimeType).toBe("text/markdown");
        expect(entry.text).toBe(buildGuideSectionText("القواعد"));
        await client.close();
    });
});

describe("compact lazy mode (--mode=compact)", () => {
    it("exposes only shamela_describe and shamela_call", async () => {
        const client = await connect(
            createServer(unusedBackend, undefined, undefined, { mode: "compact" }),
        );
        const { tools } = await client.listTools();
        expect(tools.map((t) => t.name).sort()).toEqual(["shamela_call", "shamela_describe"]);
        expect(JSON.stringify(tools).length).toBeLessThan(3000);
        const instructions = client.getInstructions() ?? "";
        expect(instructions).toBe(ar.compactInstructions);
        expect(instructions.trim().split("\n")).toHaveLength(2);
        await client.close();
    });

    it("omits instructions in compact mode when --no-instructions is set", async () => {
        const client = await connect(
            createServer(unusedBackend, undefined, undefined, {
                mode: "compact",
                instructions: false,
            }),
        );
        expect(client.getInstructions()).toBeUndefined();
        await client.close();
    });

    it("shamela_describe lists all tools and describes a single tool schema", async () => {
        const client = await connect(
            createServer(unusedBackend, undefined, undefined, { mode: "compact" }),
        );

        const list = (await client.callTool({
            name: "shamela_describe",
            arguments: {},
        })) as {
            isError?: boolean;
            structuredContent?: { mode: string; tools: Array<{ name: string; description: string }> };
            content: Array<{ text: string }>;
        };
        expect(list.isError ?? false).toBe(false);
        expect(list.structuredContent?.mode).toBe("compact");
        expect(list.structuredContent?.tools.length).toBe(21);
        expect(list.structuredContent?.tools.some((t) => t.name === "shamela_search")).toBe(true);
        expect(list.content[0]?.text).toContain("shamela_search");

        const one = (await client.callTool({
            name: "shamela_describe",
            arguments: { tool: "shamela_read" },
        })) as {
            isError?: boolean;
            structuredContent?: {
                name: string;
                description: string;
                inputSchema: {
                    type?: string;
                    properties?: Record<string, unknown>;
                    required?: string[];
                };
            };
        };
        expect(one.isError ?? false).toBe(false);
        expect(one.structuredContent?.name).toBe("shamela_read");
        expect(one.structuredContent?.inputSchema.properties).toHaveProperty("book_id");
        expect(one.structuredContent?.inputSchema.properties).toHaveProperty("page_id");
        expect(one.structuredContent?.inputSchema.properties).toHaveProperty("printed_page");
        expect(one.structuredContent?.inputSchema.properties).toHaveProperty("pages");
        expect(one.structuredContent?.inputSchema).not.toHaveProperty("$schema");

        // The compact describe schema is the same wire schema full mode advertises.
        const fullClient = await connect(createServer(unusedBackend));
        const fullTools = await fullClient.listTools();
        const fullRead = fullTools.tools.find((t) => t.name === "shamela_read");
        expect(one.structuredContent?.inputSchema).toEqual(fullRead?.inputSchema);
        await fullClient.close();

        const legacyRead = (await client.callTool({
            name: "shamela_describe",
            arguments: { tool: "shamela_get_page" },
        })) as {
            isError?: boolean;
            structuredContent?: { name: string; note?: string };
        };
        expect(legacyRead.isError ?? false).toBe(false);
        expect(legacyRead.structuredContent?.name).toBe("shamela_read");
        expect(legacyRead.structuredContent?.note).toContain("legacy alias for shamela_read");

        const alias = (await client.callTool({
            name: "shamela_describe",
            arguments: { tool: "shamela_search_pages" },
        })) as {
            isError?: boolean;
            structuredContent?: { name: string; note?: string };
        };
        expect(alias.isError ?? false).toBe(false);
        expect(alias.structuredContent?.name).toBe("shamela_search");
        expect(alias.structuredContent?.note).toContain('mode="pages"');

        const bad = (await client.callTool({
            name: "shamela_describe",
            arguments: { tool: "not_a_tool" },
        })) as { isError?: boolean; content: Array<{ text: string }> };
        expect(bad.isError).toBe(true);
        expect(bad.content[0]?.text).toContain("BAD_ARG");

        const batch = (await client.callTool({
            name: "shamela_describe",
            arguments: { tools: ["shamela_get_page", "shamela_search", "shamela_search_pages"] },
        })) as {
            isError?: boolean;
            structuredContent?: {
                tools: Array<{ name: string; inputSchema: { properties?: Record<string, unknown> }; note?: string }>;
            };
        };
        expect(batch.isError ?? false).toBe(false);
        expect(batch.structuredContent?.tools.map((t) => t.name)).toEqual([
            "shamela_read",
            "shamela_search",
            "shamela_search",
        ]);
        expect(batch.structuredContent?.tools[0]?.inputSchema.properties).toHaveProperty("book_id");
        expect(batch.structuredContent?.tools[1]?.inputSchema.properties).toHaveProperty("mode");
        expect(batch.structuredContent?.tools[2]?.note).toContain('mode="pages"');

        const batchBad = (await client.callTool({
            name: "shamela_describe",
            arguments: { tools: ["shamela_get_page", "not_a_tool"] },
        })) as { isError?: boolean; content: Array<{ text: string }> };
        expect(batchBad.isError).toBe(true);
        expect(batchBad.content[0]?.text).toContain("BAD_ARG");

        const both = (await client.callTool({
            name: "shamela_describe",
            arguments: { tool: "shamela_get_page", tools: ["shamela_search"] },
        })) as { isError?: boolean; content: Array<{ text: string }> };
        expect(both.isError).toBe(true);
        expect(both.content[0]?.text).toContain("either `tool` or `tools`");
        await client.close();
    });

    it("shamela_describe resolves every legacy tool alias to its unified tool", async () => {
        const { LEGACY_TOOL_ALIASES, FULL_TOOL_NAMES } = await import("../../src/server/register.js");
        const client = await connect(
            createServer(unusedBackend, undefined, undefined, { mode: "compact" }),
        );
        try {
            const canonical = new Set(FULL_TOOL_NAMES);
            const aliases = Object.keys(LEGACY_TOOL_ALIASES);
            expect(aliases.length).toBeGreaterThanOrEqual(21);
            for (const legacy of aliases) {
                const r = (await client.callTool({
                    name: "shamela_describe",
                    arguments: { tool: legacy },
                })) as {
                    isError?: boolean;
                    structuredContent?: { name: string; note?: string };
                };
                expect(r.isError ?? false, `${legacy} failed to describe`).toBe(false);
                const name = r.structuredContent?.name ?? "";
                expect(canonical.has(name), `${legacy} mapped to unknown ${name}`).toBe(true);
                expect(r.structuredContent?.note ?? "").toContain("legacy alias");
            }
        } finally {
            await client.close();
        }
    });

    it("shamela_call dispatches pure tools and validates arguments", async () => {
        const client = await connect(
            createServer(unusedBackend, undefined, undefined, { mode: "compact" }),
        );

        const guide = (await client.callTool({
            name: "shamela_call",
            arguments: { tool: "shamela_guide", arguments: { section: "rules" } },
        })) as {
            isError?: boolean;
            structuredContent?: { section: string; text: string };
        };
        expect(guide.isError ?? false).toBe(false);
        expect(guide.structuredContent?.section).toBe("القواعد");
        expect(guide.structuredContent?.text).toContain("shamela_get_citation");

        const unknown = (await client.callTool({
            name: "shamela_call",
            arguments: { tool: "not_a_tool", arguments: {} },
        })) as { isError?: boolean; content: Array<{ text: string }> };
        expect(unknown.isError).toBe(true);
        expect(unknown.content[0]?.text).toContain("BAD_ARG");

        const invalidArgs = (await client.callTool({
            name: "shamela_call",
            arguments: { tool: "shamela_get_page", arguments: { book_id: -1 } },
        })) as { isError?: boolean; content: Array<{ text: string }> };
        expect(invalidArgs.isError).toBe(true);
        expect(invalidArgs.content[0]?.text).toContain("Invalid arguments for shamela_read");

        const recursive = (await client.callTool({
            name: "shamela_call",
            arguments: { tool: "shamela_describe", arguments: {} },
        })) as { isError?: boolean; content: Array<{ text: string }> };
        expect(recursive.isError).toBe(true);
        expect(recursive.content[0]?.text).toContain("BAD_ARG");

        await client.close();
    });

    it("shamela_call maps legacy search tool names to shamela_search modes", async () => {
        const client = await connect(
            createServer(unusedBackend, undefined, undefined, { mode: "compact" }),
        );

        const phraseMissing = (await client.callTool({
            name: "shamela_call",
            arguments: { tool: "shamela_search_phrase", arguments: {} },
        })) as { isError?: boolean; content: Array<{ text: string }> };
        expect(phraseMissing.isError).toBe(true);
        expect(phraseMissing.content[0]?.text).toContain("mode='phrase'");

        const exactNoFlags = (await client.callTool({
            name: "shamela_call",
            arguments: { tool: "shamela_search_exact", arguments: { query: "عِلْم" } },
        })) as { isError?: boolean; content: Array<{ text: string }> };
        expect(exactNoFlags.isError).toBe(true);
        expect(exactNoFlags.content[0]?.text).toContain("mode='exact'");

        const booleanEmpty = (await client.callTool({
            name: "shamela_call",
            arguments: { tool: "shamela_search_boolean", arguments: {} },
        })) as { isError?: boolean; content: Array<{ text: string }> };
        expect(booleanEmpty.isError).toBe(true);
        expect(booleanEmpty.content[0]?.text).toContain("all_of");

        const conflict = (await client.callTool({
            name: "shamela_call",
            arguments: {
                tool: "shamela_search",
                arguments: { query: "الوقف", none_of: ["البيع"] },
            },
        })) as { isError?: boolean; content: Array<{ text: string }> };
        expect(conflict.isError).toBe(true);
        expect(conflict.content[0]?.text).toContain("Conflicting parameters");
        expect(conflict.content[0]?.text).toContain("mode='boolean'");

        // A legacy read name is mapped to shamela_read and its own validation runs
        // before any backend is reached.
        const legacyReadConflict = (await client.callTool({
            name: "shamela_call",
            arguments: {
                tool: "shamela_get_page",
                arguments: { book_id: 9942, page_id: 17, printed_page: 17 },
            },
        })) as { isError?: boolean; content: Array<{ text: string }> };
        expect(legacyReadConflict.isError).toBe(true);
        expect(legacyReadConflict.content[0]?.text).toContain("Invalid shamela_read parameters");

        await client.close();
    });

    it("shamela_call passes skillDocs through to shamela_skill", async () => {
        const docs = {
            skill: "# مهارة\n\nنص المهارة",
            decision: "# القواعد\n\nقاعدة",
            tools: "# الأدوات\n\nأداة",
        };
        const client = await connect(
            createServer(unusedBackend, undefined, docs, { mode: "compact" }),
        );
        const r = (await client.callTool({
            name: "shamela_call",
            arguments: { tool: "shamela_skill", arguments: { section: "rules", response_format: "json" } },
        })) as {
            isError?: boolean;
            structuredContent?: { section: string; text: string };
        };
        expect(r.isError ?? false).toBe(false);
        expect(r.structuredContent?.section).toBe("القواعد");
        expect(r.structuredContent?.text).toContain("قاعدة");
        await client.close();
    });

    it("rejects extra top-level keys in full and compact tool inputs", async () => {
        const fullClient = await connect(createServer(unusedBackend));
        const fullExtra = (await fullClient.callTool({
            name: "shamela_guide",
            arguments: { section: "rules", extra_key: true },
        })) as { isError?: boolean };
        expect(fullExtra.isError).toBe(true);
        await fullClient.close();

        const compactClient = await connect(
            createServer(unusedBackend, undefined, undefined, { mode: "compact" }),
        );
        const describeExtra = (await compactClient.callTool({
            name: "shamela_describe",
            arguments: { extra_key: true },
        })) as { isError?: boolean };
        expect(describeExtra.isError).toBe(true);
        const callExtra = (await compactClient.callTool({
            name: "shamela_call",
            arguments: { tool: "shamela_guide", arguments: {}, extra_key: true },
        })) as { isError?: boolean };
        expect(callExtra.isError).toBe(true);
        await compactClient.close();
    });
});
