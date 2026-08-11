import { Buffer } from 'buffer';


// 1. KTP RESMI (INTERFACE) UNTUK STANDAR TYPE-SAFE (Menghindari 'any')

interface CloudConvertTask {
    operation: string;
    result?: {
        form?: { url: string };
        files?: Array<{ url: string }>;
    };
}

// Class Error Kustom untuk kemudahan pelacakan log (Standar Industri)
export class ConversionError extends Error {
    constructor(message: string, public readonly details?: unknown) {
        super(message);
        this.name = 'ConversionError';
    }
}


// 2. MESIN UTAMA: PENGUBAH PDF KE WORD

/**
 * Fungsi murni (Pure Function) yang merombak Buffer PDF menjadi Buffer Word.
 * Ia tidak peduli dari mana file ini berasal (Meta/AWS/Lokal), tugasnya hanya mengubah format.
 */
export async function convertPdfToWord(pdfBuffer: Buffer, fileName: string): Promise<Buffer> {
    const CLOUDCONVERT_API_KEY = process.env.CLOUDCONVERT_API_KEY;
    
    if (!CLOUDCONVERT_API_KEY) {
        throw new ConversionError("CRITICAL: Kunci CLOUDCONVERT_API_KEY belum dipasang di sistem!");
    }

    try {
        console.log(`[Document Factory] Menyalakan mesin CloudConvert untuk file: ${fileName}...`);

        // TAHAP A: Membuat Ruang Kerja (Job) di CloudConvert
        const jobResponse = await fetch('https://api.cloudconvert.com/v2/jobs', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${CLOUDCONVERT_API_KEY}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                tasks: {
                    'import-my-file': { operation: 'import/upload' },
                    'convert-my-file': {
                        operation: 'convert',
                        input: 'import-my-file',
                        input_format: 'pdf',
                        output_format: 'docx'
                    },
                    'export-my-file': {
                        operation: 'export/url',
                        input: 'convert-my-file'
                    }
                }
            })
        });

        if (!jobResponse.ok) throw new ConversionError(`Gagal inisialisasi Job (${jobResponse.status})`);
        
        const jobData = await jobResponse.json();
        const jobId = jobData.data.id;
        
        // Ekstrak URL Upload menggunakan Interface Type-Safe
        const uploadTask = jobData.data.tasks.find((task: CloudConvertTask) => task.operation === 'import/upload');
        if (!uploadTask || !uploadTask.result?.form?.url) {
            throw new ConversionError('Task upload atau URL tidak ditemukan dari respons CloudConvert.');
        }

        // TAHAP B: Mengunggah File (Resolusi Konflik Buffer vs Blob)
        const formData = new FormData();
        
        // Jembatan Penerjemah Node.js ke Web API agar lolos dari blokade Vercel
        const webSafeBuffer = new Uint8Array(pdfBuffer).buffer; 
        formData.append('file', new Blob([webSafeBuffer], { type: 'application/pdf' }), fileName);

        const uploadResponse = await fetch(uploadTask.result.form.url, {
            method: 'POST',
            body: formData
        });

        if (!uploadResponse.ok) throw new ConversionError(`Gagal mengunggah PDF ke mesin (${uploadResponse.status})`);

        // TAHAP C: Sistem Polling Asinkron (Menunggu Konversi Selesai)
        let isFinished = false;
        let exportUrl = '';
        let attempts = 0;
        const MAX_ATTEMPTS = 60; // Batas tunggu maksimal 5 menit (60 x 5 detik)
        
        while (!isFinished && attempts < MAX_ATTEMPTS) {
            // Jeda pintar selama 5 detik untuk mencegah kebanjiran API (Rate Limit)
            await new Promise(resolve => setTimeout(resolve, 5000)); 
            
            const statusResponse = await fetch(`https://api.cloudconvert.com/v2/jobs/${jobId}`, {
                headers: { 'Authorization': `Bearer ${CLOUDCONVERT_API_KEY}` }
            });
            
            const statusData = await statusResponse.json();
            const status = statusData.data.status;
            
            console.log(`[CloudConvert] Memantau status: ${status} (Percobaan ${attempts + 1}/${MAX_ATTEMPTS})`);
            
            if (status === 'finished') {
                const exportTask = statusData.data.tasks.find((task: CloudConvertTask) => task.operation === 'export/url');
                if (exportTask?.result?.files?.[0]?.url) {
                    exportUrl = exportTask.result.files[0].url;
                    isFinished = true;
                }
            } else if (status === 'error') {
                throw new ConversionError('Mesin CloudConvert melaporkan error saat memproses dokumen ini.');
            }
            
            attempts++;
        }
        
        if (!isFinished || !exportUrl) {
            throw new ConversionError('Waktu tunggu (Timeout) habis sebelum konversi berhasil diselesaikan.');
        }

        // TAHAP D: Mengunduh Hasil Word (.docx)
        const downloadResponse = await fetch(exportUrl);
        if (!downloadResponse.ok) throw new ConversionError(`Gagal mengunduh hasil akhir (.docx) (${downloadResponse.status})`);
        
        const wordBuffer = Buffer.from(await downloadResponse.arrayBuffer());
        
        console.log(`[Document Factory] Sukses 100%! PDF telah disulap menjadi Word.`);
        return wordBuffer;

    } catch (error) {
        if (error instanceof ConversionError) throw error;
        throw new ConversionError("Terjadi anomali fatal pada mesin konversi PDF ke Word", error);
    }
}