// FILE: src/lib/document-engine/index.ts

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { processPdfMerge, DocumentFile } from './merge';
import { convertPdfToWord } from './pdfToWord';
import { uploadMediaToMeta, downloadMediaFromMeta } from './meta-storage';


// 1. INISIALISASI DATABASE & TIPE DATA

export interface DocumentIntentData {
  action: string; // contoh: 'MERGE_PDF'
  urutan_file: string[];
}

export class OrchestratorError extends Error {
  constructor(message: string, public readonly details?: unknown) {
    super(message);
    this.name = 'OrchestratorError';
  }
}

// Client Supabase dibuat lazy agar import modul ini (mis. saat `next build`
// mengumpulkan data halaman) tidak melempar error bila env belum tersedia.
// Error baru dilempar saat fungsi dokumen benar-benar dipanggil.
let cachedSupabase: SupabaseClient | null = null;

function getSupabase(): SupabaseClient {
  if (cachedSupabase) return cachedSupabase;
  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) {
    throw new OrchestratorError(
      'Konfigurasi Supabase belum lengkap: set NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY.'
    );
  }
  cachedSupabase = createClient(supabaseUrl, supabaseKey);
  return cachedSupabase;
}


// 2. FUNGSI INGESTI: MEMASUKKAN FILE KE KERANJANG

/**
 * Dipanggil saat pengguna mengirim file dokumen (PDF/PPTX) ke WhatsApp.
 */
export async function addDocumentToSession(
  phoneNumber: string, 
  mediaId: string, 
  fileName: string
): Promise<void> {
  try {
    // A. Cek keranjang saat ini
    const { data: session } = await getSupabase()
      .from('document_sessions')
      .select('files')
      .eq('phone_number', phoneNumber)
      .single();

    const existingFiles: DocumentFile[] = session?.files || [];
    
    // B. Tambahkan file baru ke array
    existingFiles.push({ media_id: mediaId, file_name: fileName });

    // C. Simpan/Timpa (Upsert) kembali ke database
    const { error } = await getSupabase()
      .from('document_sessions')
      .upsert({ 
        phone_number: phoneNumber, 
        files: existingFiles,
        updated_at: new Date().toISOString()
      });

    if (error) throw error;
  } catch (error: unknown) {
    throw new OrchestratorError("Gagal menambahkan dokumen ke keranjang database", error);
  }
}


// 3. FUNGSI PERSIAPAN: MENYIMPAN NIAT AI (Menunggu Tombol Ditekan)

/**
 * Dipanggil saat AI mendeteksi niat penggabungan/konversi, tapi butuh konfirmasi.
 */
export async function prepareDocumentAction(
  phoneNumber: string, 
  intentData: DocumentIntentData
): Promise<void> {
  try {
    const { error } = await getSupabase()
      .from('document_sessions')
      .update({ 
        action_intent: intentData.action,
        pending_order: intentData.urutan_file,
        updated_at: new Date().toISOString()
      })
      .eq('phone_number', phoneNumber);

    if (error) throw error;
  } catch (error: unknown) {
    throw new OrchestratorError("Gagal menyimpan niat aksi ke database", error);
  }
}


// 4. FUNGSI EKSEKUTOR: SANG MANAJER UTAMA

/**
 * Dipanggil saat pengguna menekan tombol " Ya, Lanjutkan!" di WhatsApp.
 * @returns { mediaIdBaru: string, actionType: string } untuk dikirim kembali oleh route.ts
 */
export async function executeDocumentAction(
  phoneNumber: string,
  accessToken: string,
  phoneNumberId: string
): Promise<{ mediaIdBaru: string, actionType: string }> {
  
  try {
    // A. Baca Niat dari Database
    const { data: session, error } = await getSupabase()
      .from('document_sessions')
      .select('action_intent, pending_order, files')
      .eq('phone_number', phoneNumber)
      .single();

    if (error || !session || !session.action_intent) {
      throw new OrchestratorError("Sesi dokumen tidak ditemukan atau kedaluwarsa.");
    }

    let finalBuffer: Buffer;
    let hasilFileName = 'Dokumen_WCARM.pdf';

    // B. LALU LINTAS MESIN (Switch Case)
    switch (session.action_intent) {
      case 'MERGE_PDF':
        console.log(`[Orchestrator] Menyalakan mesin Merger untuk: ${phoneNumber}`);
        //  MEMANGGIL MESIN JAHIT
        finalBuffer = await processPdfMerge(phoneNumber, session.pending_order, accessToken);
        hasilFileName = `Hasil_Gabungan_${Date.now()}.pdf`;
        break;
      case 'CONVERT_PDF_TO_WORD':
        console.log(`[Orchestrator] Menyalakan mesin PDF -> Word untuk: ${phoneNumber}`);
        console.log(`[Orchestrator] Files di session:`, JSON.stringify(session.files));
        
        if (session.files && session.files.length > 0) {
            const targetFile = session.files[0];
            console.log(`[Orchestrator] Target file:`, JSON.stringify(targetFile));
            
            const mentahBuffer = await downloadMediaFromMeta(targetFile.media_id, accessToken);
            console.log(`[Orchestrator] Buffer didapat, size: ${mentahBuffer.length} bytes`);
            
            finalBuffer = await convertPdfToWord(mentahBuffer, targetFile.file_name);
            console.log(`[Orchestrator] Konversi selesai, size: ${finalBuffer.length} bytes`);
            
            hasilFileName = targetFile.file_name.replace('.pdf', '.docx');
        } else {
            throw new OrchestratorError("Keranjang dokumen kosong");
        }

      case 'CONVERT_PPTX':
        // Tempat untuk memanggil converter.ts di masa depan
        throw new OrchestratorError("Fitur konversi PPTX sedang dalam pengembangan.");

      default:
        throw new OrchestratorError(`Aksi ${session.action_intent} tidak dikenali.`);
    }

    // C. MENGUNGGAH HASIL KE META
    console.log(`[Orchestrator] Mengunggah hasil operasi ke server Meta...`);
    // Ganti baris upload dengan:
    const mimeType = session.action_intent === 'CONVERT_PDF_TO_WORD' 
    ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'  // .docx
    : 'application/pdf';  // .pdf

    const newMediaId = await uploadMediaToMeta(finalBuffer, hasilFileName, accessToken, phoneNumberId, mimeType);
    // D. MEMBERSIHKAN KERANJANG (Garbage Collection)
    await getSupabase()
      .from('document_sessions')
      .update({ files: [], pending_order: [], action_intent: null })
      .eq('phone_number', phoneNumber);

    console.log(`[Orchestrator] Operasi sukses. ID Media Baru: ${newMediaId}`);
    
    // E. Mengembalikan ID Media ke route.ts agar bisa dikirimkan
    return { mediaIdBaru: newMediaId, actionType: session.action_intent };

  } catch (error: unknown) {
    if (error instanceof OrchestratorError) throw error;
    throw new OrchestratorError("Terjadi kegagalan fatal pada Sang Orkestrator", error);
  }
}

/**
 * Dipanggil saat pengguna menekan tombol " Batal"
 */
export async function cancelDocumentAction(phoneNumber: string): Promise<void> {
  await getSupabase()
    .from('document_sessions')
    .update({ pending_order: [], action_intent: null })
    .eq('phone_number', phoneNumber);
}