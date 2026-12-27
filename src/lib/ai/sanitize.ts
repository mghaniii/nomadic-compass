/**
 * Pembersih teks keluaran LLM.
 *
 * Model bahasa sering menyisipkan tanda pisah tipografis (em dash "—",
 * en dash "–", dan sejenisnya) di dalam kalimat. Pengguna meminta simbol
 * tersebut tidak muncul pada teks chat, jadi semua variannya dinormalisasi
 * menjadi tanda hubung ASCII biasa ("-") dengan mempertahankan spasi yang
 * wajar.
 */

// U+2012 figure dash, U+2013 en dash, U+2014 em dash, U+2015 horizontal bar,
// U+2E3A/U+2E3B two/three-em dash, U+FE31/U+FE32/U+FE58 presentation forms.
const DASH_CLASS = "\\u2012-\\u2015\\u2E3A\\u2E3B\\uFE31\\uFE32\\uFE58";
const DASH_RE = new RegExp(
  `([^\\S\\r\\n]*)([${DASH_CLASS}]+)([^\\S\\r\\n]*)`,
  "g"
);

export function sanitizeAiText(text: string): string {
  if (!text) return text;

  return text.replace(
    DASH_RE,
    (
      match,
      before: string,
      _dash: string,
      after: string,
      offset: number,
      whole: string
    ) => {
      const prev = offset > 0 ? whole[offset - 1] : "";
      const end = offset + match.length;
      const next = end < whole.length ? whole[end] : "";
      const atLineStart = offset === 0 || prev === "\n" || prev === "\r";
      const atLineEnd = end >= whole.length || next === "\n" || next === "\r";

      // Rentang angka: "2020—2025" atau "2020 – 2025" -> "2020-2025".
      if (/\d/.test(prev) && /\d/.test(next)) return "-";

      // Tanda pisah di ujung baris/kalimat: buang agar tidak menggantung.
      if (atLineEnd) return "";

      // Tanda pisah di awal baris berfungsi sebagai bullet: "— item" -> "- item".
      if (atLineStart) return "- ";

      // Tanda pisah yang dipisah spasi di tengah kalimat: "kata — kata" -> "kata - kata".
      if (before.length > 0 || after.length > 0) return " - ";

      // Menempel antar kata: "kata—kata" -> "kata-kata".
      return "-";
    }
  );
}
