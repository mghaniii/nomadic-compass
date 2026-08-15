import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import { decrypt } from '@/lib/whatsapp/encryption'; 

interface ReminderItem {
  id: string | number;
  senderPhone: string;
  task: string;
  trigger_time: string;
  motivasi?: string;
  phoneNumberId?: string;
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const reminders: ReminderItem[] = body.reminders || [];

    // Validasi Hukum Kausalitas: Tolak eksekusi jika muatan kosong
    if (!Array.isArray(reminders) || reminders.length === 0) {
      return NextResponse.json({ error: 'Payload reminders kosong atau tidak valid.' }, { status: 400 });
    }

    console.log(`[Jembatan Saraf] Memproses Bulk Payload berisi ${reminders.length} pengingat...`);


    // Menjamin satu kegagalan (misal: nomor WA tidak aktif) tidak merusak siklus lainnya
    const results = await Promise.allSettled(
      reminders.map(async (item) => {
        const { id, senderPhone, task, trigger_time, motivasi, phoneNumberId: payloadPhoneId } = item;

        if (!senderPhone || !task) {
          throw new Error(`[ID ${id}] Parameter senderPhone/task tidak lengkap.`);
        }

       
        // FASE 1: RESOLUSI KREDENSIAL & DEKRIPSI
       
        let activePhoneId = payloadPhoneId || process.env.PHONE_NUMBER_ID;
        let activeAccessToken = process.env.META_ACCESS_TOKEN;

        if (activePhoneId) {
          const { data: config } = await supabaseAdmin()
            .from('whatsapp_config')
            .select('phone_number_id, access_token')
            .eq('phone_number_id', activePhoneId)
            .single();

          if (config && config.access_token) {
            // Buka Gembok (Dekripsi): Ubah Ciphertext menjadi Plaintext
            activeAccessToken = decrypt(config.access_token);
            activePhoneId = config.phone_number_id;
          }
        }

        if (!activePhoneId || !activeAccessToken) {
          throw new Error(`[ID ${id}] Kredensial Meta WhatsApp gagal didekripsi atau tidak ditemukan.`);
        }

       
        // FASE 2: KONSTRUKSI PESAN & PENEMBAKAN KE META
       
        const motivasiTeks = motivasi || 'Teruslah melangkah, karena usaha keras hari ini adalah fondasi esok hari.';
        const pesanProaktif = `Salam. Ini adalah pengingat otomatis dari sistem. Tenggat waktu Saudara untuk menyelesaikan ${task} adalah pada ${trigger_time}.\n\n"${motivasiTeks}"`;

        const META_API_URL = `https://graph.facebook.com/v25.0/${activePhoneId}/messages`;
        
        const metaResponse = await fetch(META_API_URL, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${activeAccessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: senderPhone,
            type: "template",
            template: {
              name: "pengingat_tugas_kelompok_13", //  GANTI dengan nama template Meta Anda
              language: { code: "id" },
              components: [
                {
                  type: "body",
                  parameters: [
                    { type: "text", text: task },             // {{1}}
                    { type: "text", text: trigger_time },     // {{2}}
                    { type: "text", text: motivasiTeks }      // {{3}}
                  ]
                }
              ]
            }
          })
        });

        const metaResult = await metaResponse.json();
        
        if (!metaResponse.ok) {
          throw new Error(`[ID ${id}] Gagal mengirim ke Meta: ${JSON.stringify(metaResult)}`);
        }

      
        // FASE 3: PERSISTENSI MEMORI (DISESUAIKAN DENGAN SKEMA EMPIRIS)
       
        
        // Langkah A: Mencari active conversation_id untuk nomor ini
        // (Asumsi nama tabel percakapan Anda adalah 'conversations')
        const { data: convData } = await supabaseAdmin()
          .from('conversations')
          .select('id')
          .eq('phone_number', senderPhone) // Sesuaikan dengan kolom nomor WA di tabel conversations Anda
          .order('created_at', { ascending: false })
          .limit(1)
          .single();

        // Jika tidak ada percakapan, kita bisa mengisinya dengan null (tergantung aturan DB Anda)
        // atau membuat percakapan baru. Kita asumsikan fallback ke null / convData.id
        const currentConversationId = convData?.id || null; 

        // Langkah B: Menyimpan ke memori sesuai struktur mutlak Anda
        const { error: insertError } = await supabaseAdmin()
          .from('messages')
          .insert({
            conversation_id: currentConversationId, //  Relasi percakapan
            sender_type: 'bot',
            content_type: 'text',
            content_text: pesanProaktif, 
            status: 'sent' // (Bisa pakai 'sent' karena request ke Meta API sudah berhasil di Fase 2)
          });

        if (insertError) {
          console.error(`⚠️ [ID ${id}] Pesan proaktif terkirim ke Meta, namun gagal dicatat di memori:`, insertError.message);
        } else {
          console.log(`✅ [ID ${id}] Pesan proaktif sukses ditembakkan & terekam dalam tabel messages.`);
        }

        return id; // Kausalitas sukses: Kembalikan ID untuk di-update oleh Azure
      })
    );

   
    // FASE 4: AGREGASI HASIL (MENGEMBALIKAN DAFTAR ID SUKSES KE AZURE)
   
    const successfulIds: (string | number)[] = [];
    
    results.forEach((result) => {
      if (result.status === 'fulfilled') {
        successfulIds.push(result.value);
      } else {
        console.error('❌ Rekayasa gagal pada satu node antrean:', result.reason);
      }
    });

    return NextResponse.json({
      success: true,
      totalProcessed: reminders.length,
      successCount: successfulIds.length,
      successfulIds // Azure akan membaca array ini untuk melakukan UPDATE status ke 'completed'
    }, { status: 200 });

  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : 'Kesalahan internal';
    console.error('❌ [Jembatan Saraf] Kegagalan Kritis pada Bulk Processing:', errorMessage);
    
    // Kegagalan tingkat atas (level sistem)
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}