import type { Slice } from "../labels.js";

/** Wording for the parts of shamela_read that have no single-tool slice. */
export const readLabels: Slice<{
    batchHeading: (count: string) => string;
    batchTrimmed: (kept: string, requested: string) => string;
    ambiguousNote: (printed: string, count: string) => string;
    matchLine: (pageId: string, printed: string | null, part: string | null) => string;
    printedNotFound: (bookId: string, printed: string, part: string | null) => string;
    invalidPrinted: (raw: string) => string;
}> = {
    ar: {
        batchHeading: (count) => `قراءة دفعية لـ ${count} صفحة`,
        batchTrimmed: (kept, requested) =>
            `اقتُصِر على ${kept} من ${requested} صفحة لضبط الحجم؛ ضيِّق الدفعة أو اطلب صفحات أقل.`,
        ambiguousNote: (printed, count) =>
            `الرقم المطبوع ${printed} يطابق ${count} صفحات في هذا الكتاب؛ فلا تُخمَّن صفحة واحدة. حدِّد \`part\` أو استعمل \`page_id\` مباشرةً.`,
        matchLine: (pageId, printed, part) =>
            `- page_id=${pageId}${printed ? ` — ص ${printed}` : ""}${part ? ` (الجزء ${part})` : ""}`,
        printedNotFound: (bookId, printed, part) =>
            `لا توجد صفحة بالرقم المطبوع ${printed} في الكتاب ${bookId}${part ? ` (الجزء ${part})` : ""}.`,
        invalidPrinted: (raw) => `قيمة printed_page «${raw}» ليست رقم صفحة صحيحًا.`,
    },
    en: {
        batchHeading: (count) => `Batch read of ${count} ${count === "1" ? "page" : "pages"}`,
        batchTrimmed: (kept, requested) =>
            `Kept ${kept} of ${requested} pages to stay within the size budget; narrow the batch or request fewer pages.`,
        ambiguousNote: (printed, count) =>
            `Printed page ${printed} matches ${count} pages in this book; no single page is guessed. Pass \`part\` or use \`page_id\` directly.`,
        matchLine: (pageId, printed, part) =>
            `- page_id=${pageId}${printed ? ` — p. ${printed}` : ""}${part ? ` (part ${part})` : ""}`,
        printedNotFound: (bookId, printed, part) =>
            `No page has printed number ${printed} in book ${bookId}${part ? ` (part ${part})` : ""}.`,
        invalidPrinted: (raw) => `printed_page value "${raw}" is not a valid positive page number.`,
    },
};
