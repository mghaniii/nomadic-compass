import { describe, expect, it } from "vitest";
import { sanitizeAiText } from "./sanitize";

describe("sanitizeAiText", () => {
  it("mengganti em dash yang dipisah spasi dengan tanda hubung", () => {
    expect(sanitizeAiText("Halo — apa kabar?")).toBe("Halo - apa kabar?");
  });

  it("mengganti en dash dan varian tanda pisah tipografis lain", () => {
    expect(sanitizeAiText("A – B")).toBe("A - B");
    expect(sanitizeAiText("A ― B")).toBe("A - B");
    expect(sanitizeAiText("A ‒ B")).toBe("A - B");
  });

  it("menghasilkan tanda hubung tanpa spasi untuk kata yang menempel", () => {
    expect(sanitizeAiText("kata—kata")).toBe("kata-kata");
  });

  it("menjaga rentang angka tetap rapat", () => {
    expect(sanitizeAiText("Tahun 2020—2025")).toBe("Tahun 2020-2025");
    expect(sanitizeAiText("Tahun 2020 – 2025")).toBe("Tahun 2020-2025");
  });

  it("mengubah em dash di awal baris menjadi bullet tanda hubung", () => {
    expect(sanitizeAiText("— poin pertama\n— poin kedua")).toBe(
      "- poin pertama\n- poin kedua"
    );
  });

  it("membuang tanda pisah yang menggantung di akhir baris", () => {
    expect(sanitizeAiText("Kalimat selesai —\nLanjut")).toBe(
      "Kalimat selesai\nLanjut"
    );
  });

  it("membersihkan seluruh kemunculan dalam satu teks", () => {
    expect(sanitizeAiText("A — B — C")).toBe("A - B - C");
  });

  it("membersihkan em dash di antara dua kata dengan spasi di sekitarnya", () => {
    expect(
      sanitizeAiText(
        "Dalam urusan peta, datum itu kita pakai untuk menyebut acuan bentuk dan ukuran Bumi yang kita sepakati bersama — titik nol dan patokan dasarnya."
      )
    ).toBe(
      "Dalam urusan peta, datum itu kita pakai untuk menyebut acuan bentuk dan ukuran Bumi yang kita sepakati bersama - titik nol dan patokan dasarnya."
    );
  });

  it("tidak mengubah teks yang tidak memiliki tanda pisah", () => {
    const text = "Tidak ada simbol apa pun di sini. 100% aman!";
    expect(sanitizeAiText(text)).toBe(text);
  });

  it("tidak rusak untuk string kosong", () => {
    expect(sanitizeAiText("")).toBe("");
  });

  it("tetap menghasilkan JSON valid saat dipakai pada konten JSON", () => {
    const raw = JSON.stringify({ hermesReply: "Mantap — lanjutkan!" });
    const parsed = JSON.parse(sanitizeAiText(raw)) as { hermesReply: string };
    expect(parsed.hermesReply).toBe("Mantap - lanjutkan!");
  });
});
