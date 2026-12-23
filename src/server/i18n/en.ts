/**
 * English — a translation of `ar.ts`, never a parallel original.
 *
 * The mission this serves is a narrow one: students who read classical Arabic
 * but do not read modern Arabic prose comfortably, and who would otherwise meet
 * the extension through an interface they cannot navigate. So the terms of the
 * discipline keep their Arabic alongside the English — a reader who knows what
 * a *matn* is should not have to guess that "main text" means it.
 *
 * The catalogue's shape comes from Arabic, so a key added there and forgotten
 * here is a compile error, not a blank string in someone's session.
 */

import type { Messages } from "./ar.js";
import { guideEn } from "./guide.en.js";

export const en: Messages = {
    instructions: `Connected to the user's local Maktabah al-Shamela library (read-only): attribute only texts returned by tools, distinguish matn (body) from footnote (foot), and cite with shamela_get_citation.
Load detailed research rules on demand via shamela_guide (section="rules") or shamela_skill; use shamela_search (with mode) for page text, shamela_read for pages/chapters, shamela_find for catalogues, shamela_tafsir, shamela_quran, and shamela_hadith.`,

    compactInstructions: `Connected to the user's local Maktabah al-Shamela library (read-only) in compact mode: call shamela_describe to discover tools, then shamela_call to run them.
Attribute only texts returned by tools, distinguish matn from footnote, cite with shamela_get_citation, and load detailed rules via shamela_guide when needed.`,

    schemaDoc: `# Shamela data model (a summary for developers)
- **master.db**: the index of books, authors and categories. Table \`book\`: book_id, book_name, book_category, book_date, authors, major_ondisk (the book is downloaded).
- **book/<id%1000>/<id>.db**: one database per book. Table \`page\` (id, part, page, number, services) and table \`title\` (the chapter index).
- **service/{tafseer,hadeeth,trajim}.db**: the linking tables — \`service(key_id, book_id, page_id)\` and \`inservice(book, user_excluded)\`. key_id is the aya_id for tafsir, and a hadith key for hadith.
- **Lucene indexes**: page texts (body/foot/comment), chapter titles, authors and verses — read by the Java helper.
- Read-only; Shamela's files are never written to.`,

    guide: guideEn,

    guideUnknownSection: (requested: string, available: string[]) =>
        `No guide section called "${requested}"; the sections are: ${available.join(", ")} — the full guide is shown instead.`,

    skillUnknownSection: (requested: string, available: string[]) =>
        `No skill section called "${requested}"; the sections are: ${available.join(", ")} — the full skill is shown instead.`,

    skillUnavailable:
        "The researcher skill texts are not embedded in this server build (the host supplied none at registration); install the official extension bundle, or use shamela_guide for the user-facing guide instead.",

    toolTitles: {
        shamela_search: "Search inside books",
        shamela_search_titles: "Search chapter headings",
        shamela_read: "Read pages and chapters",
        shamela_get_toc: "Read a book's table of contents",
        shamela_find: "Find books and authors in the catalogues",
        shamela_get_book: "Book details and volumes",
        shamela_get_author: "Author details",
        shamela_list_categories: "List categories",
        shamela_list_books: "List books and filter by period",
        shamela_get_citation: "Build a citation",
        shamela_quran: "Qur'an search and verses",
        shamela_tafsir: "Tafsir texts and coverage",
        shamela_hadith: "Hadith search and citations",
        shamela_health: "Check the Shamela server",
        shamela_root_stats: "How far a root reaches in the library",
        shamela_guide: "How to use this extension",
        shamela_skill: "Built-in researcher skill",
        shamela_verify_quote: "Check a quotation against its page",
        shamela_scan_consensus: "Find where a question is settled or disputed",
        shamela_research_scope: "Coverage receipt across the four schools",
        shamela_suggest_download: "Find a book you do not have",
    },

    compactToolTitles: {
        shamela_describe: "Describe library tools (compact mode)",
        shamela_call: "Call a library tool (compact mode)",
    },

    resources: {
        categories: {
            title: "Library categories",
            description: "Shamela's categories, with how many books each holds and how many are downloaded.",
        },
        downloaded: {
            title: "Downloaded books",
            description: "The books actually on this machine (the ones search can reach).",
        },
        guide: {
            title: "How to use this extension",
            description: "A user's guide: every tool with example requests in plain language, and research tips.",
        },
        rules: {
            title: "Research and attribution rules",
            description: "Detailed rules for searching, attribution, and citation (read on demand).",
        },
        schema: { title: "Shamela data model", description: "A short description of Shamela's data layout, for developers." },
        status: { title: "Shamela server status", description: "Self-check: version, counters, and whether the library reads." },
    },

    errors: {
        bookNotFound: (bookId: number) => `Book ${bookId} is not in the catalogue.`,
        bookNotDownloaded: (name: string) =>
            `Book ${name} is not downloaded on this machine. Download it from the Shamela application first.`,
        bookIndexPending: (name: string) =>
            `Book ${name} was downloaded during this session, and the search engine reads its indexes at startup. ` +
            `Restart the Claude application to reach its text; its catalogue data and index are available now.`,
        bookRefNamed: (bookName: string, bookId: number) => `"${bookName}" (${bookId})`,
        bookRefBare: (bookId: number) => `${bookId}`,
        authorNotFound: (authorId: number) => `Author ${authorId} is not in the catalogue.`,
        categoryNotFound: (categoryId: number) => `Category ${categoryId} does not exist.`,
        pageNotFound: (bookId: number, pageId: number) => `Page ${pageId} does not exist in book ${bookId}.`,
        titleNotFound: (bookId: number, titleId: number) => `Heading ${titleId} does not exist in book ${bookId}.`,
        emptyScope: (lines: string) => `The scope you gave covers no books. Diagnostics:\n${lines}`,
        engineTooOld: (installRoot: string) =>
            `The Maktabah al-Shamela installation at ${installRoot} is too old to run the search engine this extension needs. ` +
            `Update the Shamela application to its latest version, then restart the Claude application. ` +
            `(The extension uses the search engine that ships with the application itself; it does not carry its own.)`,
        indexNotReady: (detail: string) =>
            `Shamela's search indexes could not be opened. ` +
            `Check that the application is not in the middle of downloading a book or rebuilding an index, then try again. ` +
            `Technical detail: ${detail}`,
        serviceKeyNotFound: (service: string, key: number) =>
            `No books are indexed for key ${key} in the ${service} service.`,
        serviceEmpty: (service: string) =>
            `The ${service} service index is empty on this machine — no book is enrolled in it, so NO key can resolve, whichever you try. Download musnad hadith collections from the Shamela app to build it, or rely on the printed takhrij in the books' footnotes via shamela_hadith.`,
    },

    startup: {
        notFound: (probedLines: string) =>
            `No Maktabah al-Shamela 4 installation was found. These paths were checked:\n${probedLines}\n\n` +
            `If it is installed, set the "Shamela folder" field in the extension's settings ` +
            `(or the SHAMELA_INSTALL_ROOT environment variable) to the installation folder — ` +
            `the one containing the database and app subfolders.`,
        probe: {
            valid: "valid",
            empty: "empty path",
            notAbsolute: "could not be resolved to an absolute path",
            missing: "does not exist",
            unreadable: (detail: string) => `could not be inspected: ${detail}`,
            notADirectory: "not a directory",
            noDatabaseDir: "no database subfolder",
            noAppDir: "no app subfolder",
        },
        jreOverrideInvalid: (value: string) =>
            `SHAMELA_JRE is set to ${value}, which does not point at a usable Java executable.`,
        jreNotFound: (appDir: string, probed: string) =>
            `The Java that ships with the Shamela application could not be found in ${appDir}. Checked: ${probed}. ` +
            `If the application is installed, update it to the latest version and restart Claude, ` +
            `or set the SHAMELA_JRE environment variable to a Java executable (advanced).`,
        luceneDirNotFound: (probed: string) =>
            `The search engine folder that ships with the Shamela application could not be found. Checked: ${probed}. ` +
            `Make sure the application is fully installed and up to date, then restart Claude.`,
        luceneDirEmpty: (dir: string) =>
            `The search engine folder ${dir} contains no .jar files, so the installation is incomplete. ` +
            `Reinstall or update the Shamela application, then restart Claude.`,
        helperCrashedTwice:
            "The Java helper has crashed more than once and will not be restarted. Restart Claude to try again.",
        javaTooOld:
            "The Java that ships with the Shamela application is too old to run the search engine. " +
            "Update the Shamela application, then restart Claude.",
        helperExitedFinal: (reason: string) =>
            `The Java helper stopped (${reason}). It has crashed more than once and will not be restarted.`,
        helperExitedRetry: (reason: string) =>
            `The Java helper stopped (${reason}). It will be restarted on the next request.`,
        helperDead: "The Java helper is not running.",
        helperTimeout: (cmd: string, timeoutMs: number) =>
            `The helper did not answer the ${cmd} command within ${timeoutMs} ms.`,
    },
};
