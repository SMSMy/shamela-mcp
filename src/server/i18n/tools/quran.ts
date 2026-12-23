import type { Slice } from "../labels.js";

/** Wording for shamela_quran's short verse-range mode. */
export const quranLabels: Slice<{
    rangeHeading: (from: string, to: string) => string;
}> = {
    ar: {
        rangeHeading: (from, to) => `الآيات ${from}–${to}`,
    },
    en: {
        rangeHeading: (from, to) => `Verses ${from}–${to}`,
    },
};
