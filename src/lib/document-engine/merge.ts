
import PDFMerger from 'pdf-merger-js';
import { Buffer } from 'buffer';
import { createClient } from '@supabase/supabase-js';
import { downloadMediaFromMeta } from './meta-storage'; 

// INISIALISASI SUPABASE 
// Menggunakan Non-Null Assertion (!) karena kita yakin Vercel sudah menyediakannya di .env
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL!;
// Memprioritaskan Service Role Key untuk operasi backend agar bisa menembus RLS 
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY!;
const supabase = createClient(supabaseUrl, supabaseKey);


// 1. DEFINISI TIPE DATA KETAT (Strict Type Checking)

export interface DocumentFile {
  media_id: string;
  file_name: string;
}

export class MergerError extends Error {
  constructor(message: string, public readonly details?: unknown) {
    super(message);
    this.name = 'MergerError';
  }
}


// 2. FUNGSI INTI PENJAHIT DOKUMEN (The Engine)

/**
 * Mengeksekusi penggabungan PDF murni di dalam RAM (Buffer)
 * @param phoneNumber Nomor WA pengguna (sebagai Primary Key keranjang)
 * @param orderedFilenames Array nama file yang sudah disusun oleh AI & disetujui Pengguna
 * @param accessToken Token Meta untuk mengunduh file dari server WhatsApp
 * @returns Buffer hasil gabungan PDF
 */
export async function processPdfMerge(
  phoneNumber: string, 
  orderedFilenames: string[],
  accessToken: string
): Promise<Buffer> {
  
  // Validasi Fail-Fast (Langsung tolak jika data kosong untuk menghemat komputasi)
  if (!phoneNumber || orderedFilenames.length === 0 || !accessToken) {
     throw new MergerError("Parameter sistem tidak lengkap untuk melakukan penggabungan.");
  }

  try {
    // A. Menarik Data Keranjang dari Supabase (Tabel yang baru kita buat)
    const { data: session, error } = await supabase
      .from('document_sessions') 
      .select('files')
      .eq('phone_number', phoneNumber)
      .single();

    if (error || !session || !session.files || session.files.length === 0) {
        throw new MergerError("Keranjang dokumen kosong atau sesi telah kedaluwarsa.");
    }

    const availableFiles: DocumentFile[] = session.files;
    const merger = new PDFMerger();
    let hasMerged = false;

    // B. Logika Penjahitan berdasarkan Urutan AI (Fuzzy Matching String)
    for (const requestedName of orderedFilenames) {
      // Mencari file di database yang namanya mirip/mengandung nama dari AI
      const matchedFile = availableFiles.find(f => 
        f.file_name.toLowerCase().includes(requestedName.toLowerCase())
      );

      if (matchedFile) {
         console.log(`[Merger Engine] ⏳ Mengunduh & menjahit: ${matchedFile.file_name}`);
         
         // Menggunakan helper dari meta-storage.ts untuk mengunduh file ke Buffer
         const fileBuffer = await downloadMediaFromMeta(matchedFile.media_id, accessToken);
         
         // Memasukkan Buffer ke dalam mesin jahit PDF
         await merger.add(fileBuffer);
         hasMerged = true;
      } else {
         console.warn(`[Merger Engine] ⚠️ File '${requestedName}' tidak ditemukan di keranjang.`);
      }
    }

    if (!hasMerged) {
        throw new MergerError("Gagal menjahit: Tidak ada nama file yang cocok dengan database.");
    }

    // C. Menyimpan Hasil Akhir sebagai Buffer Tunggal
    console.log(`[Merger Engine]  Proses jahit selesai untuk: ${phoneNumber}`);
    const finalBuffer = await merger.saveAsBuffer();
    
    // (Catatan Arsitektural: Pembersihan keranjang Supabase (DELETE) akan diurus 
    // oleh Sang Orkestrator di index.ts agar Separation of Concerns tetap terjaga)

    return finalBuffer;

  } catch (error: unknown) {
    if (error instanceof MergerError) throw error;
    throw new MergerError("Terjadi anomali sistem yang tidak terduga pada mesin Merger.", error);
  }
}