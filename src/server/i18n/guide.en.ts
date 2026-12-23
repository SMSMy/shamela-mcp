/**
 * The user guide in English — a translation of `guide.ar.ts`.
 *
 * Two things are deliberately not translated away. Tool names stay as they are,
 * because they are identifiers the user may want to type. And the technical
 * vocabulary of the discipline keeps its Arabic on first use — *matn*,
 * *hashiya*, *takhrij* — because the reader this exists for knows those words
 * and would be slowed down, not helped, by "main text" and "marginal note".
 *
 * The examples are the part that matters most: they are what a user actually
 * types. They are rewritten as natural English requests, not transliterated
 * Arabic ones.
 */

export const guideEn = {
    intro: `# Guide to the "Search and Study in Maktabah al-Shamela" extension

## Introduction

This MCP extension connects your AI assistant to your own copy of **Maktabah al-Shamela 4** installed on your machine, so you can search, read and cite your downloaded books from inside the conversation. It rests on three principles:

- **The source is local**: the extension reads Shamela's database on your machine directly, with no server of its own in between.
- **Read-only**: the extension never modifies the library's data.
- **Honest attribution**: no text is attributed to a book except from a tool result; the *matn* (main text) is distinguished from the *hashiya* (footnote); and missing data is declared as missing rather than invented.

You do not need to memorise tool names. Write your request in plain language, as you would to a fellow researcher, and the assistant picks the right tool. The examples below are requests you can type as they stand.`,

    rules: `## Research and attribution rules

- Never attribute a text to a book unless it actually came back from a tool result; never complete texts or chains of transmission from your own knowledge.
- Always distinguish the main text (matn / body) from the footnote (hashiya / foot); a footnote is the editor's or commentator's words, not the author's, so do not attribute it to him.
- When citing, use shamela_get_citation, and state when the page numbering is Shamela's own automatic count rather than the printed edition's.
- Never invent publication data (publisher, edition, editor) that is not there; if it is missing, say so.
- Search covers only the books downloaded on the user's machine; no results may mean the book is not downloaded rather than that nothing matches.
- For an exact consecutive phrase, or two words near each other, use shamela_search with mode="phrase" or mode="near" rather than mode="pages".
- Do not flood the user with long text: shamela_read splits a page body (body_part / body_total_parts / body_has_more) and stops ranges, sections and batches at a size budget returning next_start_page_id or _display; when a text runs long, present it in parts or ask the user how they want it.
- The library is heavily categorised (41 categories; tafsir alone is spread across categories 3, 4 and 5), so narrow searching and browsing with the right category_id.
- For tafsir use shamela_tafsir: mode="coverage" reports your downloaded tafsir coverage, mode="texts" (default) fetches attributed commentary from wherever a verse could be located, and mode="curated" uses Shamela's curated tafseer.db index alone (few books). A verse that could not be located is declared unplaced and no page is invented for it.
- Never rule a hadith sound or weak on your own authority; report only a ruling that came back in a tool result (such as an editor's takhrij in a footnote), attributed to whoever made it.
- Before searching a question: make sure of how it is phrased and what it is called by the specialists, separate what is known from what is asked, and ask the user for clarification when the question is ambiguous.
- When comparing the schools of law: search each school's category separately, never one category for all, so that nothing is attributed to a school whose own books were not searched.
- Neutrality on preference: present the schools' positions attributed, with their evidence, and do not adjudicate between them unless the user asks.
- Trace to the original source: when a text you found is quoted at second hand — a passage in an editor's footnote, an attribution inside a commentary — say so, and point the researcher at the original: check its status with shamela_suggest_download (downloaded, so read it directly; offered, so it can be fetched and the search continued there; or not in Shamela, so it must be sought in sources outside it), and prefer reading the original over relying on the quotation wherever possible.
- Distinguish three things in what you present: text quoted verbatim (in quotation marks), your own summary of the author's words, and your own inference — and label the third as yours.
- In classical books whose chapters are untitled (their tables of contents repeat "fasl" with no headings), do not rely on shamela_get_toc alone to navigate; combine it with shamela_search confined to the book via scope.book_ids.
- shamela_guide shows the extension's guide (including its rules, tools and tips sections) when the user asks what it can do or how to use it (even loosely, as in "what can you do?").`,

    tools: `## The extension's tools

### 1. Searching inside books

- **\`shamela_search\`** — the main page-text search tool; choose the mode with \`mode\`: \`pages\` (default AND query with scope, morphology and wildcards), \`phrase\` (consecutive words), \`near\` (proximity with \`distance\`), \`exact\` (preserve diacritics/hamza/digits via \`options.preserve_*\`), or \`boolean\` (\`all_of\`, \`any_of\`, \`none_of\`).
  Example: "Search the books of fiqh for the word istisna'," or "Find عِلْم with exactly those vowels, not عَلَم."
- **\`shamela_search_titles\`** — search the chapter and section headings inside books.
  Example: "Show me the chapters whose headings mention fasting."
- **\`shamela_find\`** — search the catalogues and pin down IDs: \`target="all"\` (default) resolves a name fragment to book/author IDs, \`target="books"\` searches the book catalogue by title, author or bibliographic text, and \`target="authors"\` searches the author catalogue by name or biography. Works before you have downloaded anything.
  Example: "Does Shamela's catalogue have books on legal maxims?" or "Find Ibn Qudama's biography and when he died."

### 2. Qur'an and tafsir

- **\`shamela_quran\`** — unified Qur'an tool: with \`query\` it searches the 6,236 verses (including prefixed forms: searching for صبر also finds بالصبر); with \`aya_id\` or \`surah\` + \`aya\` it fetches one verse in imla'i and 'uthmani scripts and the Mushaf spelling; with \`aya_from\`/\`aya_to\` it reads a short range (up to 10 verses).
  Example: "Search the Qur'an for the word sabr," or "Give me Ayat al-Kursi in the 'uthmani script," or "Read verses 1–5 of al-Baqara."
- **\`shamela_tafsir\`** — unified tafsir tool: \`mode="texts"\` (default) fetches attributed tafsir texts for a verse from every book where it could be located (bounded by \`max_sources\`); \`mode="coverage"\` reports your downloaded tafsir coverage per book with an explicit status for each; \`mode="curated"\` lists the books commenting on a verse from Shamela's curated tafseer.db index alone (few books).
  Example: "Which of my downloaded tafsirs covers verse 255 of al-Baqara?" or "Get me the commentary on 'You alone we worship' from three tafsirs," or "Which books have the tafsir of Ayat al-Kursi in Shamela's index?"

### 3. Hadith

- **\`shamela_hadith\`** — unified hadith tool: with \`query\` it finds a hadith by its wording, its keys and its *takhrij* across your downloaded books; with \`hadith_key\` it lists the books that narrate that hadith number, with their page IDs.
  Example: "Trace the hadith 'actions are but by intentions' for me," or "Which of my downloaded books narrate this same hadith?"

### 4. Reading and browsing

- **\`shamela_read\`** — unified reader: read one page by (\`book_id\` + \`page_id\`) or by its printed number (\`book_id\` + \`printed_page\`, with \`part\` for multi-volume books; when several pages match, all matches are reported instead of guessing); single-page reads support \`body_part\`, \`around_phrase\`, and \`include_services\` for a page's ayat, hadith keys and isnads. It also reads a consecutive range (\`start_page_id\` + \`count\`), a whole chapter (\`title_id\`), or a batch of up to 8 non-consecutive pages (\`pages\`) from different books, with each page's citation, body and footnote.
  Example: "Read me page 17 of al-Usul min 'Ilm al-Usul," or "Read five pages in a row from the beginning," or "Read me the whole chapter on water," or "Read printed pages 12 and 40 from two different books."
- **\`shamela_get_toc\`** — fetch a book's table of contents as a tree, or the chain of chapters containing a given page.
  Example: "Show me the table of contents of Zad al-Mustaqni'."

### 5. Catalogues and metadata

- **\`shamela_list_categories\`** — every category in the library (41 of them), with how many books each holds and how many of those you have downloaded.
  Example: "Show me the library's categories and how many downloaded books I have in each."
- **\`shamela_list_books\`** — unified book list: without a temporal bound it lists the books actually on this machine, filterable by \`category_id\` and content status; with any temporal bound (\`composed_from\`/\`composed_to\` on Shamela's \`book_date\`, or \`died_from\`/\`died_to\` on the main author's death year) it filters the whole catalogue and returns the matching IDs. Note that \`book_date\` is not a composition year — it tracks the original author's death.
  Example: "Which books do I have downloaded in the creed category?" or "Show me books by authors who died in the eighth Hijri century."
- **\`shamela_get_book\`** — a book's details: author, category, type, content status, and Shamela's dating year (which tracks the original author's death, not when the book was written). Set \`include_parts=true\` to include the volume/part list with page counts.
  Example: "Give me the details of Majmu' al-Fatawa, including whether it is multi-volume."
- **\`shamela_get_author\`** — an author's details and the list of their books, with the download status of each.
  Example: "Who was Ibn Qudama, and which of his books are in my library?"
- **\`shamela_get_citation\`** — build a ready citation in three styles: Shamela's default, a short form, or an expanded one.
  Example: "Give me the formatted citation for this page in Shamela's style."

### 6. Statistics

- **\`shamela_root_stats\`** — measure how far an Arabic root reaches across your downloaded library through a morphological search, broken down by category, Hijri century, book and author.
  Example: "How widely does the root sabr spread across my library, by century?"

### 7. Diagnostics and the guide

- **\`shamela_health\`** — a self-check: the server's version, how many books are in the catalogue and how many are downloaded, and a quick verification that the library reads. Use it first if the tools look broken or empty.
  Example: "Check the Shamela extension and make sure it is working."
- **\`shamela_guide\`** — show the extension's guide (this guide) inside the conversation, whole or by section: the rules, the tools or the tips.
  Example: "What can the Shamela extension do?"
- **\`shamela_skill\`** — the built-in researcher skill: the methodological instructions written for the assistant itself (when to narrow or widen, the zero-results protocol, citation honesty, the tools guide), whole or by section: the skill, the rules, or the tools.
  Example: "Load the researcher skill before we start on the question."
- **\`shamela_suggest_download\`** — look a book up in Shamela's full catalogue (downloaded or not) and say what can be done about it: already on your machine, offered for download with its id and its page link, or in the catalogue but not offered, so you must look elsewhere. Useful when a downloaded book cites one you cannot find.
  Example: "The book the editor cited is not in my library — is it available in Shamela?"
- **\`shamela_verify_quote\`** — check a quotation against the page it is credited to: present letter for letter, present with differences in diacritics/hamza/digits (the differences are named), or not found in what was examined. It says whether the wording sits in the author's matn or in the editor's footnote — attributing a footnote to the author is a misattribution however exactly it matches — and it catches the confusion between a page id and a printed page number, which is the commonest fault in a hand-carried citation.
  Example: "This passage is credited to al-Mughni, vol. 4 p. 120 — check it."
- **\`shamela_scan_consensus\`** — find where a question is declared settled and where it is declared open: it sweeps the subject against the fixed formulas of agreement and of disagreement, and returns for each its count, its witnesses, how it falls across the four schools, and its own total in the same scope — so you can tell a school's habit of phrasing from the question's own weight. It gives no verdict: the index cannot see negation or rebuttal, so "he claimed ijmaa, wrongly" carries the formula without asserting it. The witnesses are the evidence.
  Example: "Is wiping over the khuffayn disputed? Show me where the dispute is."
- **\`shamela_research_scope\`** — a coverage receipt: one row per school even where nothing was found, and each row says what its zero means — «silent» if that school's books are here and say nothing, «cannot tell» if none of its books is here at all. In an argument those are opposite conclusions; on a search screen they look identical, which is why this tool exists. It takes synonyms too, because a school that names the question differently is not a school that is silent about it.
  Example: "Before I write that the Malikis never discussed istisnaa — how many of their books do I even have?"`,

    tips: `## Tips for the researcher

**Narrow the scope by category.** The library has 41 categories, and works of tafsir alone are spread across three of them (tafsir; Qur'anic sciences and the principles of tafsir; and tajwid and the readings). Ask for the search to be confined to the right category — "search only the Hanbali fiqh books" — and the results get cleaner and faster.

**Pick the right kind of search.**
- A word and what derives from it: ask for a "morphological search", and searching for صبر finds صابر, يصبر and اصطبار.
- The start of a word, or a pattern: use the wildcards "*" and "?" (they cannot be combined with a morphological search).
- An exact consecutive phrase, or two words near each other: ask for a "phrase" or "proximity" search.
- Diacritics, hamza forms or digit systems: ask for an "exact search".
- Combining and excluding: ask for a boolean search — "containing this and that, but not the other".

**Know the extension's limits (this is its honesty).**
- Search covers only the books downloaded on your machine; the absence of a result does not mean the absence of the opinion from books you have not downloaded.
- The extension never rules a hadith sound or weak on its own authority; it reports what came back in a tool result (such as an editor's *takhrij* in a footnote), and a footnote is the editor's words, not the author's.
- A verse is located in a tafsir either from Shamela's curated index or from an index built from the book's own chapter headings, which together reach most of your downloaded tafsirs rather than a few of them; where it could not be located the coverage tool says so explicitly, and that is no proof the book lacks commentary on the verse. A place is never inferred by matching the wording of the verse, because wording repeated across surahs yields a confident attribution to the wrong page.
- Publication data (edition, publisher, editor) is often missing from Shamela's database, so citations declare what is missing rather than inventing it; and page numbering is declared as such when it is Shamela's own automatic count.

**Fill the gaps in your library before concluding there is nothing.** If you are searching a discipline whose standard works you have not downloaded — the principles of *takhrij*, research method, the principles of tafsir — then an empty result describes your library, not the question. Ask: "Which books are available in Shamela's catalogue in this field?" and they will be listed by name and number; then download what you need from inside the Shamela application and carry on searching in the same session.

For more: the extension's page on GitHub covers installation and the common problems.`,
};
