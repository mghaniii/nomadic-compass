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

    if (!Array.isArray(reminders) || reminders.length === 0) {
      return NextResponse.json({ error: 'Payload reminders kosong atau tidak valid.' }, { status: 400 });
    }

    console.log(`[Jembatan Saraf] Memproses Bulk Payload berisi ${reminders.length} pengingat...`);

    const results = await Promise.allSettled(
      reminders.map(async (item) => {
        const { id, senderPhone, task, trigger_time, motivasi, phoneNumberId: payloadPhoneId } = item;

        if (!senderPhone || !task) {
          throw new Error(`[ID ${id}] Parameter senderPhone/task tidak lengkap.`);
        }

        // FASE 1: RESOLUSI KREDENSIAL & KRIPTOGRAFI CERDAS
        let activePhoneId = payloadPhoneId || process.env.PHONE_NUMBER_ID;
        let activeAccessToken = process.env.META_ACCESS_TOKEN;

        if (activeAccessToken === 'undefined') activeAccessToken = undefined;

        if (activePhoneId) {
          const { data: config } = await supabaseAdmin()
            .from('whatsapp_config')
            .select('phone_number_id, access_token')
            .eq('phone_number_id', activePhoneId)
            .single();

          if (config && config.access_token) {
            if (isLegacyFormat(config.access_token)) {
              activeAccessToken = config.access_token;
            } else {
              try {
                const hasilDekripsi = decrypt(config.access_token);
                
                if (hasilDekripsi) {
                  activeAccessToken = hasilDekripsi;
                  console.log(`✅ [ID ${id}] Token berhasil diambil dari Supabase & didekripsi.`);
                } else {
                  console.error(`⚠️ [ID ${id}] Dekripsi mengembalikan nilai kosong! Mempertahankan token Vercel.`);
                }
              } catch (decErr) {
                console.error(`⚠️ [ID ${id}] Gagal mendekripsi token DB, mempertahankan token Vercel.`);
              }
            }
            activePhoneId = config.phone_number_id;
          }
        }

        if (!activePhoneId || !activeAccessToken) {
          throw new Error(`[ID ${id}] Kredensial Meta WhatsApp tidak ditemukan.`);
        }

         // FASE 2: KONSTRUKSI PESAN & PENEMBAKAN KE META
          const teksSarkasAtauMotivasi = motivasi || 'Teruslah melangkah, karena usaha keras hari ini adalah fondasi esok hari.';

          // Versi bersih untuk parameter template (tanpa emoji, tanpa newline, tanpa markdown)
          const paramMotivasi = teksSarkasAtauMotivasi;

          // Versi untuk pesan yang disimpan ke messages (boleh emoji & newline)
          const motivasiTeks = `Yuk segera diselesaikan! 🚀🔥\n\n_${teksSarkasAtauMotivasi}_`;


        const safeUtcString = trigger_time.endsWith('Z') ? trigger_time : `${trigger_time}Z`;
        const dateObj = new Date(safeUtcString);
        const waktuLokal = dateObj.toLocaleString("id-ID", {
            timeZone: "Asia/Jakarta",
            dateStyle: "long",
            timeStyle: "short"
        }) + " WIB";


       const pesanProaktif = `Pemberitahuan Jadwal kamu yang perlu diselesaikan:\n\nAgenda: *${task}*\nWaktu: *${waktuLokal}*\n\n${motivasiTeks}`;

        console.log(`[Jembatan Saraf] Memulai eksekusi pengingat ke ${senderPhone} via Bot ${activePhoneId}`);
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
              name: "notification",
              language: { code: "id" },
              components: [
                {
                  type: "body",
                  parameters: [
                    { type: "text", text: task },
                    { type: "text", text: waktuLokal },
                    { type: "text", text: paramMotivasi }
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

      

// FASE 3: SIMPAN KE MESSAGES (Hanya jika data sudah ada)

// Normalisasi senderPhone
const phoneBersih = String(senderPhone).replace(/[^0-9]/g, '').replace(/^0/, '62');

console.log(`🔍 [ID ${id}] senderPhone asli: ${senderPhone}`);
console.log(`🔍 [ID ${id}] phoneBersih: ${phoneBersih}`);

const { data: contactData } = await supabaseAdmin()
    .from('contacts')
    .select('id')
    .eq('phone_normalized', phoneBersih)
    .limit(1);

const contactId = contactData?.[0]?.id || null;

console.log(`🔍 [ID ${id}] contactId: ${contactId}`);

if (!contactId) {
    console.warn(`⚠️ [ID ${id}] Contact tidak ada, skip simpan ke messages.`);
} else {
    const { data: convData } = await supabaseAdmin()
        .from('conversations')
        .select('id')
        .eq('contact_id', contactId)
        .order('created_at', { ascending: false })
        .limit(1);

    const conversationId = convData?.[0]?.id || null;

    if (conversationId) {
        const { error: insertError } = await supabaseAdmin()
            .from('messages')
            .insert({
                conversation_id: conversationId,
                sender_type: 'bot',
                content_type: 'text',
                content_text: pesanProaktif,
                status: 'sent'
            });
        
        if (insertError) {
            console.error(`⚠️ [ID ${id}] Gagal simpan ke messages:`, insertError.message);
        } else {
            console.log(`✅ [ID ${id}] Pesan tersimpan ke messages.`);
        }
    } else {
        console.warn(`⚠️ [ID ${id}] Conversation tidak ada, skip simpan ke messages.`);
    }


}


        return id;

      })
    );

    // FASE 4: AGREGASI HASIL UNTUK AZURE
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
      successfulIds
    }, { status: 200 });

  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : 'Kesalahan internal';
    console.error('❌ [Jembatan Saraf] Kegagalan Kritis pada Bulk Processing:', errorMessage);
    
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}