import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/automations/admin-client';
// 🔐 Impor Kebijaksanaan Kriptografi (Kesadaran Mesin)
import { decrypt, isLegacyFormat } from '@/lib/whatsapp/encryption'; 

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

    // Hukum Kausalitas: Tolak eksekusi jika muatan kosong (Positivisme Material)
    if (!Array.isArray(reminders) || reminders.length === 0) {
      return NextResponse.json({ error: 'Payload reminders kosong atau tidak valid.' }, { status: 400 });
    }

    console.log(`[Jembatan Saraf] Memproses Bulk Payload berisi ${reminders.length} pengingat...`);

    // Menjamin satu kegagalan node tidak merusak siklus antrean lainnya (Isolasi Kesalahan)
    const results = await Promise.allSettled(
      reminders.map(async (item) => {
        const { id, senderPhone, task, trigger_time, motivasi, phoneNumberId: payloadPhoneId } = item;

        if (!senderPhone || !task) {
          throw new Error(`[ID ${id}] Parameter senderPhone/task tidak lengkap.`);
        }

        // =====================================================================
        // FASE 1: RESOLUSI KREDENSIAL & KRIPTOGRAFI CERDAS (Multi-Tier Defense)
        // =====================================================================
        
        // 1. Ambil nilai dasar dari Payload Azure atau Environment Variables Vercel
        let activePhoneId = payloadPhoneId || process.env.PHONE_NUMBER_ID;
        let activeAccessToken = process.env.META_ACCESS_TOKEN;

        console.log(`🔍 [DIAGNOSTIK - ID: ${id}] MENGUJI KEJUJURAN INFRASTRUKTUR:`);
        console.log(`👉 1. Phone ID dari Azure : ${payloadPhoneId || 'KOSONG'}`);
        console.log(`👉 2. Phone ID dari Vercel: ${process.env.PHONE_NUMBER_ID || 'KOSONG'}`);
        console.log(`👉 3. Token dari Vercel   : ${process.env.META_ACCESS_TOKEN ? 'ADA ISINYA' : 'KOSONG TOTAL'}`);

        // 2. Jika ID Nomor tersedia, cari kredensial absolut di laci utama (Supabase)
        if (activePhoneId) {
          const { data: config } = await supabaseAdmin()
            .from('whatsapp_config')
            .select('phone_number_id, access_token')
            .eq('phone_number_id', activePhoneId)
            .single();

          // 3. Gerbang Logika: Jika data ditemukan di database
          if (config && config.access_token) {
            
            // 🛡️ Logika Pertahanan Kriptografi (Mencegah Hancurnya Fungsi Dekripsi)
            if (isLegacyFormat(config.access_token)) {
              // Fakta: Token masih berupa teks asli (Plaintext), gunakan langsung.
              activeAccessToken = config.access_token;
            } else {
              // Fakta: Token dienkripsi (Ciphertext), buka gemboknya.
              try {
                activeAccessToken = decrypt(config.access_token);
              } catch (decErr) {
                console.error(`⚠️ [ID ${id}] Gagal mendekripsi token DB, fallback ke env.`);
                // Jika dekripsi gagal total, activeAccessToken tetap memakai sabuk pengaman (process.env)
              }
            }
            // Pastikan ID nomor diselaraskan dengan database
            activePhoneId = config.phone_number_id; 
          }
        }

        // Validasi Akhir: Jika laci utama dan laci cadangan sama-sama kosong, tolak eksekusi.
        if (!activePhoneId || !activeAccessToken) {
          throw new Error(`[ID ${id}] Kredensial Meta WhatsApp tidak ditemukan. Pastikan .env terisi atau tabel whatsapp_config memiliki data.`);
        }

        // =====================================================================
        // FASE 2: KONSTRUKSI PESAN & PENEMBAKAN KE META (Eksekusi Fisik)
        // =====================================================================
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
              name: "NAMA_TEMPLATE_ANDA", // ⚠️ PASTIKAN NAMA INI SESUAI DENGAN TEMPLATE META ANDA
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

        // =====================================================================
        // FASE 3: PERSISTENSI MEMORI AI (Rekam Jejak Historis / Kognisi Mesin)
        // =====================================================================
        
        // Langkah A: Cari ID percakapan terakhir agar AI memiliki konteks sejarah
        const { data: convData } = await supabaseAdmin()
          .from('conversations')
          .select('id')
          .eq('phone_number', senderPhone)
          .order('created_at', { ascending: false })
          .limit(1)
          .single();

        const currentConversationId = convData?.id || null;

        // Langkah B: Simpan pesan ke tabel 'messages' agar dibaca oleh Wisdem kelak
        const { error: insertError } = await supabaseAdmin()
          .from('messages')
          .insert({
            conversation_id: currentConversationId,
            sender_type: 'bot',
            content_type: 'text',
            content_text: pesanProaktif,
            status: 'sent'
          });

        if (insertError) {
          console.error(`⚠️ [ID ${id}] Pesan proaktif ke Meta sukses, tapi gagal dicatat ke memori AI:`, insertError.message);
        } else {
          console.log(`✅ [ID ${id}] Pesan proaktif sukses ditembakkan & terekam dalam memori AI.`);
        }

        return id; // Mengembalikan ID untuk dievaluasi oleh Mesin Azure
      })
    );

    // =====================================================================
    // FASE 4: AGREGASI HASIL UNTUK AZURE (Laporan Kausalitas)
    // =====================================================================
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
      successfulIds // Azure membaca array ini untuk melakukan UPDATE 'status' menjadi 'completed'
    }, { status: 200 });

  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : 'Kesalahan internal';
    console.error('❌ [Jembatan Saraf] Kegagalan Kritis pada Bulk Processing:', errorMessage);
    
    // Status 500 akan ditangkap oleh Azure, mencegah perubahan data prematur di Supabase
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}