/**
 * Nomadic Compass — Shared document text extraction helper.
 *
 * Dipakai oleh /api/horizon/ingest (Knowledge Vault) dan
 * /api/horizon/learning-paths/breakdown (Minta AI Potong Modul Belajar Baru)
 * agar ekstraksi teks PDF/TXT/MD tidak duplikat antar endpoint.
 *
 * PDF: 1) Mozilla PDF.js engine via `unpdf`, 2) fallback parser PostScript
 * (FlateDecode + operator Tj/TJ/hex) yang murni regex & zlib.
 */

import zlib from 'zlib';
import { extractText as extractPdfTextUnpdf } from 'unpdf';

export const SYLLABUS_MAX_BYTES = 4 * 1024 * 1024; // 4 MB
export const SYLLABUS_ALLOWED_EXTENSIONS = ['pdf', 'txt', 'md'];

/** Batas waktu ekstraksi teks dokumen (mencegah unpdf menggantung route). */
export const SYLLABUS_EXTRACTION_TIMEOUT_MS = 15_000;

/**
 * Helper to check string contains meaningful human text rather than binary noise
 */
export function isHumanReadable(text: string): boolean {
  if (!text || text.length < 2) return false;
  // Strip common punctuation and spaces
  const clean = text.replace(/[^a-zA-Z0-9\s.,!?:;()\-/'"&]/g, '');
  // At least 60% of characters should be alphanumeric or standard punctuation/spaces
  return clean.length / text.length >= 0.6;
}

/**
 * Fallback PDF text extraction from buffer:
 * 1. Handles FlateDecode compressed binary streams using native zlib.
 * 2. Parses PostScript text operators: (text) Tj and [(text) ... (text)] TJ.
 * 3. Parses hex-encoded strings <...> Tj.
 * 4. Strictly filters out binary stream garbage so only clean human text is indexed.
 */
export function extractPdfTextFallback(buffer: Buffer): string {
  const textBlocks: string[] = [];

  // 1. Check uncompressed text outside streams
  const raw = buffer.toString('latin1');
  const tjRegex = /\(([^)]+)\)\s*T[jJ]/g;
  let match: RegExpExecArray | null;
  while ((match = tjRegex.exec(raw)) !== null) {
    const extracted = match[1].replace(/\\([()\\])/g, '$1').trim();
    if (isHumanReadable(extracted) && extracted.length > 2) {
      textBlocks.push(extracted);
    }
  }

  // 2. Scan and decompress binary FlateDecode streams
  let searchIdx = 0;
  while (searchIdx < buffer.length) {
    const streamStart = buffer.indexOf('stream', searchIdx);
    if (streamStart === -1) break;

    // Stream content starts after 'stream\r\n' or 'stream\n'
    let contentStart = streamStart + 6;
    if (buffer[contentStart] === 0x0d && buffer[contentStart + 1] === 0x0a) {
      contentStart += 2;
    } else if (buffer[contentStart] === 0x0a || buffer[contentStart] === 0x0d) {
      contentStart += 1;
    }

    const streamEnd = buffer.indexOf('endstream', contentStart);
    if (streamEnd === -1) break;

    let contentEnd = streamEnd;
    if (contentEnd > contentStart && buffer[contentEnd - 1] === 0x0a) contentEnd--;
    if (contentEnd > contentStart && buffer[contentEnd - 1] === 0x0d) contentEnd--;

    if (contentEnd > contentStart) {
      const streamSlice = buffer.subarray(contentStart, contentEnd);
      let decompressed: Buffer | null = null;
      try {
        decompressed = zlib.inflateSync(streamSlice);
      } catch {
        try {
          decompressed = zlib.inflateRawSync(streamSlice);
        } catch {
          decompressed = null;
        }
      }

      if (decompressed) {
        const decStr = decompressed.toString('latin1');

        // Extract from (text) Tj
        const decTjRegex = /\(([^)]+)\)\s*T[jJ]/g;
        let decMatch: RegExpExecArray | null;
        while ((decMatch = decTjRegex.exec(decStr)) !== null) {
          const extracted = decMatch[1].replace(/\\([()\\])/g, '$1').trim();
          if (isHumanReadable(extracted) && extracted.length > 1) {
            textBlocks.push(extracted);
          }
        }

        // Extract from [(part1) kerning (part2)] TJ
        const decTjArrayRegex = /\[([^\]]+)\]\s*TJ/g;
        let arrayMatch: RegExpExecArray | null;
        while ((arrayMatch = decTjArrayRegex.exec(decStr)) !== null) {
          const inside = arrayMatch[1];
          const tokenRegex = /\(([^)]*)\)|(-?\d+(?:\.\d+)?)/g;
          let tokenMatch: RegExpExecArray | null;
          let parsedLine = '';
          while ((tokenMatch = tokenRegex.exec(inside)) !== null) {
            if (tokenMatch[1] !== undefined) {
              parsedLine += tokenMatch[1].replace(/\\([()\\])/g, '$1');
            } else if (tokenMatch[2] !== undefined) {
              const kerningVal = parseFloat(tokenMatch[2]);
              if (kerningVal <= -150 && !parsedLine.endsWith(' ')) {
                parsedLine += ' ';
              }
            }
          }
          const cleanedLine = parsedLine.replace(/\s+/g, ' ').trim();
          if (isHumanReadable(cleanedLine) && cleanedLine.length > 2) {
            textBlocks.push(cleanedLine);
          }
        }

        // Extract from hex strings <00410042> Tj
        const hexRegex = /<([0-9a-fA-F]{4,})>\s*T[jJ]/g;
        let hexMatch: RegExpExecArray | null;
        while ((hexMatch = hexRegex.exec(decStr)) !== null) {
          const hex = hexMatch[1];
          let decoded = '';
          for (let i = 0; i < hex.length; i += 2) {
            const code = parseInt(hex.slice(i, i + 2), 16);
            if (code >= 32 && code <= 126) {
              decoded += String.fromCharCode(code);
            }
          }
          if (isHumanReadable(decoded) && decoded.length > 2) {
            textBlocks.push(decoded);
          }
        }
      }
    }

    searchIdx = streamEnd + 9;
  }

  // Deduplicate and join into clean readable text
  return textBlocks
    .map((t) => t.replace(/\s{2,}/g, ' ').trim())
    .filter((t) => t.length > 1)
    .join(' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export type ExtractedDocumentKind = 'pdf' | 'text';

export interface ExtractedDocument {
  kind: ExtractedDocumentKind;
  text: string;
}

/**
 * Balapan sebuah promise dengan tenggat waktu agar tugas berat (mis. unpdf
 * pada PDF besar) tidak menggantung request. Promise yang kalah tetap
 * berjalan di latar (tidak ada AbortController), tetapi hasilnya diabaikan.
 */
export async function withExtractionTimeout<T>(
  task: Promise<T>,
  timeoutMs: number,
  timeoutMessage: string
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs);
  });
  try {
    return await Promise.race([task, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Extract plain text from an uploaded learning document (PDF/TXT/MD).
 * Returns empty `text` when the document yields no readable characters;
 * callers decide how to surface that (reject or warn).
 */
export async function extractPdfTextFromBuffer(buffer: Buffer): Promise<string> {
  // 1. Primary: Mozilla PDF.js standard engine (unpdf) for CID/Unicode/Tables
  let text = '';
  try {
    const { text: unpdfText } = await extractPdfTextUnpdf(new Uint8Array(buffer));
    const fullText = (Array.isArray(unpdfText) ? unpdfText.join('\n\n') : unpdfText || '').trim();
    if (fullText.length > 15) {
      text = fullText;
    }
  } catch (unpdfErr) {
    console.warn('[extract-document] unpdf extraction notice:', unpdfErr);
  }

  // 2. Secondary fallback: native PostScript stream parser
  if (!text || text.length < 15) {
    text = extractPdfTextFallback(buffer);
  }

  return text.trim();
}

export async function extractFileText(file: File): Promise<ExtractedDocument> {
  const ext = (file.name.split('.').pop() || '').toLowerCase();

  if (ext === 'pdf') {
    const buffer = Buffer.from(await file.arrayBuffer());
    return { kind: 'pdf', text: await extractPdfTextFromBuffer(buffer) };
  }

  return { kind: 'text', text: (await file.text()).trim() };
}

/** Ekstraksi PDF dari buffer dengan tenggat waktu agar route/job tidak menggantung. */
export async function extractPdfTextFromBufferWithTimeout(
  buffer: Buffer,
  timeoutMs: number = SYLLABUS_EXTRACTION_TIMEOUT_MS
): Promise<string> {
  return withExtractionTimeout(
    extractPdfTextFromBuffer(buffer),
    timeoutMs,
    'Ekstraksi teks dari berkas PDF memakan waktu terlalu lama.'
  );
}

/**
 * Versi extractFileText dengan tenggat waktu (default 15 detik) agar dokumen
 * yang ekstraksinya terlalu berat ditolang dengan 400, bukan menggantung.
 */
export async function extractFileTextWithTimeout(
  file: File,
  timeoutMs: number = SYLLABUS_EXTRACTION_TIMEOUT_MS
): Promise<ExtractedDocument> {
  return withExtractionTimeout(
    extractFileText(file),
    timeoutMs,
    'Ekstraksi teks dari berkas memakan waktu terlalu lama. Coba unggah berkas yang lebih kecil.'
  );
}

/**
 * Karakter kontrol yang tidak boleh masuk ke antarmuka atau database:
 * C0/C1 (kecuali \t \n), zero-width, soft hyphen, dan penanda arah teks
 * (bidi override U+202E dsb.) yang kerap dipakai menyamarkan teks jubleshooting.
 * Biang keladinya: output LLM dari dokumen yang tidak terpercaya (PRD §5.6).
 */
const UNTRUSTED_CONTROL_CHARS =
  /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u00AD\u200B-\u200F\u2028\u2029\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF]/g;

/**
 * Bersihkan teks hasil AI/dokumen dari karakter kontrol. Mempertahankan
 * tab dan baris baru (0x09/0x0A) karena keduanya bermakna pada teks materi.
 */
export function sanitizeUntrustedText(text: string, maxLength?: number): string {
  const cleaned = text.replace(UNTRUSTED_CONTROL_CHARS, '').replace(/\r/g, '\n');
  const bounded = maxLength !== undefined ? cleaned.slice(0, maxLength) : cleaned;
  return bounded.trim();
}
