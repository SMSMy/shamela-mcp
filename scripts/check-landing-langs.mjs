#!/usr/bin/env node
/**
 * Guards the bilingual English/Arabic landing page in docs/index.html against
 * drift:
 *
 * 1. Language parity — every translatable block carries both an Arabic and an
 *    English span, and neither side is empty.
 * 2. Real tool catalogue — the page lists exactly the 21 tools registered in
 *    manifest.json, each as a searchable card.
 * 3. No legacy tool names — names removed when the surface was unified must not
 *    leak back into the public page.
 *
 * Usage: node scripts/check-landing-langs.mjs
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const file = path.join(repoRoot, "docs", "index.html");

const html = fs.readFileSync(file, "utf8");
const manifest = JSON.parse(fs.readFileSync(path.join(repoRoot, "manifest.json"), "utf8"));
const register = fs.readFileSync(path.join(repoRoot, "src", "server", "register.ts"), "utf8");

const LANGS = ["ar", "en"];
let bad = 0;
const fail = (msg) => {
  bad++;
  console.log(`[FAIL] ${msg}`);
};
const ok = (msg) => console.log(`[OK]  ${msg}`);

// --- 1. Bilingual parity -----------------------------------------------------
const spans = {};
for (const l of LANGS) {
  const openCount = (html.match(new RegExp(`<span class="lang-${l}"`, "g")) ?? []).length;
  const markup = new RegExp(`<span class="lang-${l}"[^>]*>([\\s\\S]*?)<\\/span>`, "g");
  const matches = [...html.matchAll(markup)];
  const empty = matches.filter((m) => m[1].replace(/<[^>]+>/g, "").trim() === "").length;
  spans[l] = { openCount, matched: matches.length, empty };
  if (matches.length === 0) fail(`${l}: no language spans found`);
  if (empty > 0) fail(`${l}: ${empty} empty language span(s)`);
  if (openCount !== matches.length) fail(`${l}: ${openCount - matches.length} span(s) not matched`);
}

const arCount = spans.ar.matched;
const enCount = spans.en.matched;
if (arCount !== enCount) {
  fail(`language parity mismatch: ar has ${arCount} blocks, en has ${enCount}`);
} else if (arCount > 0) {
  ok(`Arabic/English parity: ${arCount} paired blocks, no empty strings`);
}

// --- 2. Real 21-tool catalogue ----------------------------------------------
const manifestTools = Array.isArray(manifest.tools) ? manifest.tools.map((t) => t.name) : [];
if (manifestTools.length !== 21) {
  fail(`manifest.json declares ${manifestTools.length} tools, expected 21`);
} else {
  ok(`manifest.json declares 21 tools`);
}

const missingFromPage = manifestTools.filter((name) => !html.includes(name));
if (missingFromPage.length > 0) {
  fail(`tools missing from docs/index.html: ${missingFromPage.join(", ")}`);
} else {
  ok(`all ${manifestTools.length} manifest tools appear on the page`);
}

const cardNames = [...html.matchAll(/data-tool="(shamela_[a-z0-9_]+)"/g)].map((m) => m[1]);
const uniqueCards = new Set(cardNames);
if (uniqueCards.size !== manifestTools.length) {
  fail(`tool catalogue cards: found ${uniqueCards.size}, expected ${manifestTools.length}`);
} else if (manifestTools.some((name) => !uniqueCards.has(name))) {
  const missingCards = manifestTools.filter((name) => !uniqueCards.has(name));
  fail(`manifest tools without a card: ${missingCards.join(", ")}`);
} else {
  ok(`tool catalogue renders all 21 tools as cards`);
}

// --- 3. No removed legacy tool names ----------------------------------------
const legacyBlock = register.slice(
  register.indexOf("export const LEGACY_TOOL_ALIASES"),
  register.indexOf("function mapLegacyCall"),
);
const legacyNames = [
  ...new Set([...legacyBlock.matchAll(/^\s{4}(shamela_[a-z0-9_]+):\s*\{/gm)].map((m) => m[1])),
];
if (legacyNames.length === 0) {
  fail("could not read LEGACY_TOOL_ALIASES from src/server/register.ts");
} else {
  const leaked = legacyNames.filter((name) => html.includes(name));
  if (leaked.length > 0) {
    fail(`legacy tool names leaked into docs/index.html: ${leaked.join(", ")}`);
  } else {
    ok(`no legacy tool names (${legacyNames.length} checked) appear in docs/index.html`);
  }
}

console.log("");
if (bad) {
  console.error(`${bad} check(s) failed for docs/index.html.`);
  process.exit(1);
}
console.log("docs/index.html is bilingual (ar/en) and matches the real 21-tool surface.");
