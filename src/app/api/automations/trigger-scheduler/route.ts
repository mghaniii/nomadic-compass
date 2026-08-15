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

       
        // FASE 1: RESOLUSI KREDENSIAL & KRIPTOGRAFI CERDAS (Multi-Tier Defense)
       
        
        // 1. Ambil nilai dasar dari Payload Azure atau Environment Variables Vercel
      
        // FASE 1: RESOLUSI KREDENSIAL & KRIPTOGRAFI CERDAS
       
        let activePhoneId = payloadPhoneId || process.env.PHONE_NUMBER_ID;
        let activeAccessToken = process.env.META_ACCESS_TOKEN;

        // Pastikan token Vercel bukan string "undefined" (cegah anomali copy-paste)
        if (activeAccessToken === 'undefined') activeAccessToken = undefined;

        if (activePhoneId) {
          const { data: config } = await supabaseAdmin()
            .from('whatsapp_config')
            .select('phone_number_id, access_token')
            .eq('phone_number_id', activePhoneId)
            .single();

          if (config && config.access_token) {
            if (isLegacyFormat(config.access_token)) {
              // Jika token di DB tidak dienkripsi, aman untuk digunakan
              activeAccessToken = config.access_token;
            } else {
              try {
                // 🛡️ REKAYASA PERTAHANAN: Jangan langsung timpa! Uji dulu hasilnya.
                const hasilDekripsi = decrypt(config.access_token);
                
                if (hasilDekripsi) {
                  activeAccessToken = hasilDekripsi; // Timpa HANYA JIKA dekripsi sukses dan ada isinya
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
          throw new Error(`[ID ${id}] Kredensial Meta WhatsApp tidak ditemukan. Pastikan .env terisi atau tabel whatsapp_config memiliki data.`);
        }

       
        // FASE 2: KONSTRUKSI PESAN & PENEMBAKAN KE META (Eksekusi Fisik)
       
       const motivasiTeks = motivasi || 'Teruslah melangkah, karena usaha keras hari ini adalah fondasi esok hari.';
        
        // Teks untuk dibaca oleh Meta Graph API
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
              name: "pengingat_tugas_kelompok_13", 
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

        console.log(`✅ [ID ${id}] Pesan fisik sukses ditembakkan ke WhatsApp.`);

      
        // FASE 3: PERSISTENSI MEMORI AI (MENGGUNAKAN SKEMA 'messages')
       
        
        // Merakit teks memori agar AI (Wisdem) paham konteks riwayatnya
        const pesanProaktif = `[PENGINGAT OTOMATIS]\nSaudara, tenggat waktu untuk "${task}" adalah pada ${trigger_time}.\n\n"${motivasiTeks}"`;

        // Langkah A: Cari ID percakapan terakhir berdasarkan nomor telepon
        const { data: convData } = await supabaseAdmin()
          .from('conversations')
          .select('id')
          .eq('phone_number', senderPhone)
          .order('created_at', { ascending: false })
          .limit(1)
          .single();

        let currentConversationId = convData?.id;

        // 🛡️ REKAYASA PERTAHANAN: Ciptakan ruang percakapan jika user ini benar-benar baru
        if (!currentConversationId) {
          console.log(`[Jembatan Saraf] Membangun ruang percakapan baru untuk ${senderPhone}`);
          
          const { data: newConv, error: newConvErr } = await supabaseAdmin()
            .from('conversations')
            .insert({ phone_number: senderPhone })
            .select('id')
            .single();
            
          if (!newConvErr && newConv) {
            currentConversationId = newConv.id;
          } else {
            console.error(`⚠️ [ID ${id}] Gagal menciptakan percakapan baru:`, newConvErr?.message);
          }
        }

        // Langkah B: Eksekusi Injeksi ke tabel 'messages' DENGAN SKEMA YANG BENAR
        if (currentConversationId) {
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
            console.error(`⚠️ [ID ${id}] Meta SUKSES, tapi gagal dicatat ke memori AI:`, insertError.message);
          } else {
            console.log(`✅ [ID ${id}] Memori Proaktif sukses ditanamkan ke otak AI (tabel messages).`);
          }
        }

        // 🛡️ REKAYASA MUTLAK: Kembalikan ID sebagai bukti sukses siklus ini
        return id;

      }) // <-- REKAYASA MUTLAK 2: Penutup dari fungsi .map()
    );   // <-- REKAYASA MUTLAK 3: Penutup dari Promise.allSettled()



    // FASE 4: AGREGASI HASIL UNTUK AZURE (Laporan Kausalitas)

    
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