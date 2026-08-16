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
              name: "pengingat_tugas_kelompok_13",
              language: { code: "id" },
              components: [
                {
                  type: "body",
                  parameters: [
                    { type: "text", text: task },
                    { type: "text", text: trigger_time },
                    { type: "text", text: motivasiTeks }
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

       // FASE 3: PERSISTENSI MEMORI AI

// Langkah A: Cari user_id
const { data: userData, error: userError } = await supabaseAdmin()
    .from('users')
    .select('id')
    .eq('phone_number', senderPhone)
    .single();

if (userError || !userData?.id) {
    console.warn(`⚠️ [ID ${id}] User tidak ditemukan: ${senderPhone}`);
} else {
    const userId = userData.id;
    
    // Langkah B: Cari atau buat contact_id
    let contactId: string | null = null;
    
    const { data: contactData } = await supabaseAdmin()
        .from('contacts')
        .select('id')
        .eq('phone', senderPhone)
        .eq('user_id', userId)
        .single();
    
    if (contactData?.id) {
        contactId = contactData.id;
        console.log(`✅ [ID ${id}] Contact ditemukan: ${contactId}`);
    } else {
        const { data: newContact, error: createContactErr } = await supabaseAdmin()
            .from('contacts')
            .insert({ 
                user_id: userId,
                phone: senderPhone
            })
            .select('id')
            .single();
        
        if (createContactErr) {
            console.error(`❌ [ID ${id}] Gagal buat contact:`, createContactErr.message);
        } else if (newContact?.id) {
            contactId = newContact.id;
            console.log(`✅ [ID ${id}] Contact baru dibuat: ${contactId}`);
        }
    }
    
    // Langkah C: Cari conversation
    let currentConversationId: string | null = null;
    
    if (contactId) {
        const { data: convData } = await supabaseAdmin()
            .from('conversations')
            .select('id')
            .eq('user_id', userId)
            .eq('contact_id', contactId)
            .order('created_at', { ascending: false })
            .limit(1)
            .single();
        
        currentConversationId = convData?.id || null;
    }
    
    // Langkah D: Buat conversation baru jika belum ada
    if (!currentConversationId && contactId) {
        const { data: newConv, error: createErr } = await supabaseAdmin()
            .from('conversations')
            .insert({ 
                user_id: userId,
                contact_id: contactId,
                status: 'open'
            })
            .select('id')
            .single();
        
        if (createErr) {
            console.error(`❌ [ID ${id}] Gagal buat conversation:`, createErr.message);
        } else if (newConv?.id) {
            currentConversationId = newConv.id;
            console.log(`✅ [ID ${id}] Conversation baru dibuat: ${currentConversationId}`);
        }
    }
    
    // Langkah E: Simpan pesan ke messages
    if (currentConversationId) {
        const { error: insertError } = await supabaseAdmin()
            .from('messages')
            .insert({
                conversation_id: currentConversationId,
                sender_type: 'bot',
                content_type: 'text',
                content_text: pesanProaktif
                // sender_id boleh kosong (nullable)
                // status TIDAK ADA di tabel messages Anda, jadi jangan diisi!
            });
        
        if (insertError) {
            console.error(`⚠️ [ID ${id}] Gagal simpan ke messages:`, insertError.message);
        } else {
            console.log(`✅ [ID ${id}] Pesan tersimpan ke messages.`);
        }
    } else {
        console.warn(`⚠️ [ID ${id}] Skip simpan ke messages (tidak ada conversation).`);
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