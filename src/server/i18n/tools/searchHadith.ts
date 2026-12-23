import type { Slice } from "../labels.js";

/** Wording for shamela_search_hadith. Arabic first; English translates it. */
export const searchHadithLabels: Slice<{
    heading: (query: string) => string;
    summary: (matches: string, scanned: string) => string;
    /** The hadith service keys carried by one matched page. */
    hadithKeys: (keys: string[]) => string;
    takhrijHeading: string;
    /** One key and the books that carry it. */
    keyLine: (key: string, books: string[]) => string;
    /** Said under a hit whose book file is missing (issue #47). Word for word
     *  the sentence search_pages uses: one library state, one answer. */
    unreadableHit: string;
    /** Marks a takhrij book already present in the local library. */
    downloadedTag: string;
    /** Shown when text matches exist but takhrij is empty (no key linkage in hadeeth.db). */
    noTakhrij: string;
    /**
     * Which field a snippet came from. The hashiya is the editor's or
     * commentator's speech, never the author's, and a hit that exists only
     * there must not read as the author's words.
     */
    matnLabel: string;
    hashiyaLabel: string;
}> = {
    ar: {
        heading: (query) => `بحث عن حديث: «${query}»`,
        summary: (matches, scanned) =>
            `**${matches}** صفحة فيها نص الحديث (فُحصت ${scanned} منها للمفاتيح).`,
        hadithKeys: (keys) => `*مفاتيح الحديث: ${keys.join("، ")}*`,
        takhrijHeading: "التخريج عبر الكتب (من مفاتيح الخدمة)",
        keyLine: (key, books) => `- **مفتاح ${key}**: ${books.join("؛ ")}`,
        unreadableHit: "⚠️ ملف الكتاب غير موجود على القرص — لن تنجح قراءته",
        downloadedTag: " (منزَّل)",
        matnLabel: "المتن:",
        hashiyaLabel: "الحاشية (كلام المحقِّق لا المصنِّف):",
        noTakhrij:
            "لا يوجد ربط مفاتيح حديث في قاعدة البيانات «hadeeth.db» لهذه المواضع رغم وجود نتائج نصية؛ راجع التخريج المطبوع في المقتطفات أعلاه إن وُجد.",
    },
    en: {
        heading: (query) => `Hadith search: "${query}"`,
        summary: (matches, scanned) =>
            `**${matches}** ${plural(matches, "page carries", "pages carry")} the hadith text (${scanned} of them scanned for keys).`,
        hadithKeys: (keys) => `*Hadith keys: ${keys.join(", ")}*`,
        takhrijHeading: "Takhrij across books (from service keys)",
        keyLine: (key, books) => `- **Key ${key}**: ${books.join("; ")}`,
        unreadableHit: "⚠️ the book's file is not on disk — reading it will fail",
        downloadedTag: " (downloaded)",
        matnLabel: "Matn:",
        hashiyaLabel: "Hashiya (the editor's words, not the author's):",
        noTakhrij:
            "No hadith-key linkage exists in hadeeth.db for these loci despite the text matches; check the printed takhrij in the snippets above if present.",
    },
};

/** English agrees the noun (and its verb) with the count; the Arabic counted noun does not move. */
function plural(count: string, one: string, many: string): string {
    return count === "1" ? one : many;
}
