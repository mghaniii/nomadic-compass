// FILE: src/lib/document-engine/meta-storage.ts
import { Buffer } from 'buffer';

export class MetaStorageError extends Error {
  constructor(message: string, public readonly details?: unknown) {
    super(message);
    this.name = 'MetaStorageError';
  }
}

/**
 * 1. FUNGSI UNDUH DOKUMEN
 * @param mediaId ID Media yang didapatkan dari webhook WhatsApp.
 * @param accessToken Token akses Meta (yang sudah di-dekripsi dari route.ts)
 */
export async function downloadMediaFromMeta(mediaId: string, accessToken: string): Promise<Buffer> {
  if (!accessToken) throw new MetaStorageError("CRITICAL: Access Token kosong!");

  try {
    const urlResponse = await fetch(`https://graph.facebook.com/v25.0/${mediaId}`, {
      method: 'GET',
      headers: { 'Authorization': `Bearer ${accessToken}` }
    });

    if (!urlResponse.ok) throw new MetaStorageError(`Gagal mendapatkan URL media`);
    const { url } = await urlResponse.json();

    const mediaResponse = await fetch(url, {
      method: 'GET',
      headers: { 'Authorization': `Bearer ${accessToken}` }
    });

    if (!mediaResponse.ok) throw new MetaStorageError(`Gagal mengunduh binary`);

    const arrayBuffer = await mediaResponse.arrayBuffer();
    return Buffer.from(arrayBuffer);
  } catch (error) {
    throw new MetaStorageError("Gagal mengunduh dari Meta", error);
  }
}

/**
 * 2. FUNGSI UNGGAH DOKUMEN
 * @param fileBuffer Buffer PDF hasil gabungan
 * @param fileName Nama file baru
 * @param accessToken Token akses Meta (yang sudah di-dekripsi)
 * @param phoneNumberId ID Nomor Pengirim (WA)
 */
export async function uploadMediaToMeta(
  fileBuffer: Buffer, 
  fileName: string, 
  accessToken: string,
  phoneNumberId: string,
  mimeType: string = 'application/pdf'
): Promise<string> {
  if (!accessToken || !phoneNumberId) throw new MetaStorageError("Kredensial Meta tidak lengkap!");

  try {
    const formData = new FormData();
    formData.append('messaging_product', 'whatsapp');
    
  
    // 1. Terjemahkan Node Buffer menjadi wujud yang diakui oleh Web API (ArrayBuffer)
    const webSafeBuffer = new Uint8Array(fileBuffer).buffer;

    // 2. Masukkan ke dalam Blob
    const blob = new Blob([webSafeBuffer], { type: mimeType });

    formData.append('file', blob, fileName);

    const uploadResponse = await fetch(`https://graph.facebook.com/v25.0/${phoneNumberId}/media`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${accessToken}` },
      body: formData
    });

    if (!uploadResponse.ok) {
        const err = await uploadResponse.json();
        throw new MetaStorageError(`Gagal mengunggah`, err);
    }

    const result = await uploadResponse.json();
    return result.id; 
  } catch (error) {
    throw new MetaStorageError("Terjadi anomali saat unggah", error);
  }
}