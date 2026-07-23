import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { decrypt, encrypt, isLegacyFormat } from '@/lib/whatsapp/encryption'
import { getMediaUrl } from '@/lib/whatsapp/meta-api'
import { normalizePhone } from '@/lib/whatsapp/phone-utils'
import { findExistingContact, isUniqueViolation } from '@/lib/contacts/dedupe'
import { verifyMetaWebhookSignature } from '@/lib/whatsapp/webhook-signature'
import { runAutomationsForTrigger } from '@/lib/automations/engine'
import { dispatchInboundToFlows } from '@/lib/flows/engine'

import {
  handleTemplateWebhookChange,
  isTemplateWebhookField,
} from '@/lib/whatsapp/template-webhook'




import { OpenAI } from "openai";

const ai = new OpenAI({
 apiKey: process.env.OPENAI_API_KEY,
  baseURL: process.env.OPENAI_BASE_URL,
});


// kode dibawah ini adalah konfigurasi dan tipe data untuk pengaturan persona AI, batasan retry, rate limit, dan cache TTL. Ini membantu dalam mengelola interaksi dengan pengguna melalui WhatsApp dan memastikan bahwa sistem dapat menangani permintaan dengan cara yang terstruktur dan efisien.
const CONFIG = {
  VALID_PERSONAS: ['formal', 'stoik', 'sarkas', 'militer'] as const,
  DEFAULT_PERSONA: 'formal',
  MAX_RETRIES: 3,
  RETRY_DELAY_MS: 1000,
  RATE_LIMIT_MAX_REQUESTS: 10,
  RATE_LIMIT_WINDOW_MS: 60 * 1000, // 1 Menit
  CACHE_TTL_MS: 5 * 60 * 1000,     // 5 Menit
} as const;

type PersonaType = typeof CONFIG.VALID_PERSONAS[number];



function logStructured(level: 'INFO' | 'WARN' | 'ERROR', event: string, metadata: Record<string, any> = {}) {
  const logPayload = {
    timestamp: new Date().toISOString(),
    level,
    event,
    service: 'WCARM-Webhook',
    ...metadata,
  };
  
  if (level === 'ERROR') console.error(JSON.stringify(logPayload));
  else console.log(JSON.stringify(logPayload));
}



interface UserCacheData {
  name: string;
  persona: PersonaType;
}


const userCache = new Map<string, { data: UserCacheData; expiresAt: number }>();
const rateLimiter = new Map<string, { count: number; resetTime: number }>();


function checkRateLimit(phone: string): boolean {
  const now = Date.now();
  const userLimit = rateLimiter.get(phone);

  if (!userLimit || now > userLimit.resetTime) {
    rateLimiter.set(phone, { count: 1, resetTime: now + CONFIG.RATE_LIMIT_WINDOW_MS });
    return true;
  }

  if (userLimit.count >= CONFIG.RATE_LIMIT_MAX_REQUESTS) {
    logStructured('WARN', 'RATE_LIMIT_EXCEEDED', { phone });
    return false;
  }

  userLimit.count += 1;
  return true;
}


function getCachedUser(phone: string): UserCacheData | null {
  const cached = userCache.get(phone);
  if (!cached) return null;

  // Cache Poisoning Prevention & TTL Validation
  if (Date.now() > cached.expiresAt || !CONFIG.VALID_PERSONAS.includes(cached.data.persona)) {
    userCache.delete(phone);
    return null;
  }

  return cached.data;
}


function setCachedUser(phone: string, data: UserCacheData): void {
  userCache.set(phone, {
    data,
    expiresAt: Date.now() + CONFIG.CACHE_TTL_MS,
  });
}



//SECURITY: INPUT SANITIZATION & DUAL WHITELIST VALIDATION
function sanitizeInput(text: string): string {
  if (!text) return "";
  // Menghapus karakter kontrol berbahaya, tag HTML/Script, dan trim whitespace
  return text
    .replace(/<[^>]*>?/gm, '')
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, '')
    .trim();
}

function isValidPersona(persona: string): persona is PersonaType {
  return CONFIG.VALID_PERSONAS.includes(persona as any);
}

//  RELIABILITY: WHATSAPP API FETCHER WITH EXPONENTIAL BACKOFF

async function sendWhatsAppMessage(toPhone: string, textMessage: string, phoneId: string, token: string): Promise<boolean> {
  const url = `https://graph.facebook.com/v25.0/${phoneId}/messages`;
  const payload = {
    messaging_product: "whatsapp",
    to: toPhone,
    text: { body: textMessage }
  };

  for (let attempt = 1; attempt <= CONFIG.MAX_RETRIES; attempt++) {
    const startTime = performance.now();
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const latencyMs = Math.round(performance.now() - startTime);

      if (response.ok) {
        logStructured('INFO', 'WA_MESSAGE_SENT', { toPhone, attempt, latencyMs });
        return true;
      }

      const errData = await response.json();
      logStructured('WARN', 'WA_API_RETRY_WARNING', { toPhone, attempt, errData, latencyMs });
    } catch (error: any) {
      const latencyMs = Math.round(performance.now() - startTime);
      logStructured('ERROR', 'WA_API_NETWORK_ERROR', { toPhone, attempt, error: error.message, latencyMs });
    }

    // Exponential Backoff: 1s, 2s, 4s...
    if (attempt < CONFIG.MAX_RETRIES) {
      const backoffDelay = CONFIG.RETRY_DELAY_MS * Math.pow(2, attempt - 1);
      await new Promise(res => setTimeout(res, backoffDelay));
    }
  }

  logStructured('ERROR', 'WA_MESSAGE_FAILED_ALL_RETRIES', { toPhone });
  return false;
}


// Kode baru diatas ini menambahkan log terstruktur untuk memudahkan debugging dan pemantauan. Setiap log akan mencakup timestamp, level log, event, dan metadata tambahan yang relevan. Ini membantu dalam melacak alur eksekusi dan mendeteksi masalah dengan lebih cepat.

// Lazy-initialized to avoid build-time crash when env vars are missing
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let _adminClient: any = null
function supabaseAdmin() {
  if (!_adminClient) {
    _adminClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )
  }
  return _adminClient
}

interface WhatsAppMessage {
  id: string
  from: string
  timestamp: string
  type: string
  text?: { body: string }
  image?: { id: string; mime_type: string; caption?: string }
  video?: { id: string; mime_type: string; caption?: string }
  document?: { id: string; mime_type: string; filename?: string; caption?: string }
  audio?: { id: string; mime_type: string }
  sticker?: { id: string; mime_type: string }
  location?: { latitude: number; longitude: number; name?: string; address?: string }
  reaction?: { message_id: string; emoji: string }
  /**
   * Set when the customer taps a button or list row on an interactive
   * message we sent. `button_reply.id` / `list_reply.id` is whatever id
   * we put on the button/row when sending — the Flows engine uses this
   * to advance the per-contact run.
   */
  interactive?: {
    type: 'button_reply' | 'list_reply'
    button_reply?: { id: string; title: string }
    list_reply?: { id: string; title: string; description?: string }
  }
  /** Present when the customer swipe-replies to one of our messages. */
  context?: { id: string }
}

interface WhatsAppWebhookEntry {
  id: string
  changes: Array<{
    value: {
      messaging_product: string
      metadata: {
        display_phone_number: string
        phone_number_id: string
      }
      contacts?: Array<{
        profile: { name: string }
        wa_id: string
      }>
      messages?: WhatsAppMessage[]
      statuses?: Array<{
        id: string
        status: string
        timestamp: string
        recipient_id: string
      }>
    }
    field: string
  }>
}

// GET - Webhook verification
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const mode = searchParams.get('hub.mode')
    const challenge = searchParams.get('hub.challenge')
    const verifyToken = searchParams.get('hub.verify_token')

    if (mode !== 'subscribe' || !challenge || !verifyToken) {
      return NextResponse.json(
        { error: 'Missing verification parameters' },
        { status: 400 }
      )
    }

    // Fetch all whatsapp configs to check verify tokens
    const { data: configs, error: configError } = await supabaseAdmin()
      .from('whatsapp_config')
      .select('id, verify_token')

    if (configError || !configs) {
      console.error('Error fetching configs for verification:', configError)
      return NextResponse.json(
        { error: 'Verification failed' },
        { status: 403 }
      )
    }

    // Check if any config's verify_token matches. Also collect the
    // matching row so we can opportunistically upgrade its token to
    // GCM if it was still in the legacy CBC format.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let matchedConfig: any = null
    for (const config of configs) {
      if (!config.verify_token) continue
      try {
        if (decrypt(config.verify_token) === verifyToken) {
          matchedConfig = config
          break
        }
      } catch {
        // Malformed / wrong-key token row — skip it and keep checking.
      }
    }

    if (matchedConfig) {
      // Fire-and-forget GCM upgrade. Safe to run on every subscribe
      // since it's a no-op once the column is already GCM.
      if (isLegacyFormat(matchedConfig.verify_token)) {
        void supabaseAdmin()
          .from('whatsapp_config')
          .update({ verify_token: encrypt(verifyToken) })
          .eq('id', matchedConfig.id)
          .then(({ error }: { error: unknown }) => {
            if (error) {
              console.warn(
                '[webhook] verify_token GCM upgrade failed:',
                (error as { message?: string })?.message ?? error,
              )
            }
          })
      }
      // Return challenge as plain text
      return new Response(challenge, {
        status: 200,
        headers: { 'Content-Type': 'text/plain' },
      })
    }

    return NextResponse.json(
      { error: 'Verification token mismatch' },
      { status: 403 }
    )
  } catch (error) {
    console.error('Error in webhook GET verification:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

// POST - Receive messages
// POST - Receive messages
export async function POST(request: Request) {
  try {

    console.log("!!! META WEBHOOK DIPANGGIL !!!");

    const rawBody = await request.text();
    const signature = request.headers.get('x-hub-signature-256');

    if (!verifyMetaWebhookSignature(rawBody, signature)) {
      console.warn('[webhook] rejected request with invalid signature');
      return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
    }

    let body;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
    }

    console.log("Isi Pesan dari Meta:", JSON.stringify(body));

    // ==========================================
    // PERUBAHAN UTAMA: GUNAKAN AWAIT DI SINI
    // ==========================================
    try {
      await processWebhook(body);
    } catch (error) {
      console.error('Error saat memproses webhook:', error);
    }

    // 5. KIRIM RESPON 200 OK
    return NextResponse.json({ status: 'received' }, { status: 200 });

  } catch (error) {
    console.error("!!! TERJADI ERROR DI DALAM POST !!!", error);
    return new NextResponse("Error", { status: 500 });
  }
}



async function processWebhook(body: { entry?: WhatsAppWebhookEntry[] }) {
  if (!body.entry) return;

  for (const entry of body.entry) {
    for (const change of entry.changes) {
      
      // ======================================================================
      // GERBANG 0: TEMPLATE LIFECYCLE EVENTS (Kode Asli Anda)
      // ======================================================================
      if (isTemplateWebhookField(change.field)) {
        await handleTemplateWebhookChange(
          { field: change.field, value: change.value as unknown },
          supabaseAdmin(),
        );
        continue;
      }

      const value = change.value;
      if (!value) continue;

      // ======================================================================
      // GERBANG 1: PENANGANAN STATUS UPDATE (Terkirim / Dibaca / Gagal)
      // Wajib ditaruh SEBELUM filter pesan teks!
      // ======================================================================
      if (value.statuses && value.statuses.length > 0) {
        for (const status of value.statuses) {
          await handleStatusUpdate(status);
        }
        // Jika event ini cuma laporan status (tidak ada pesan chat), langsung lompat!
        if (!value.messages || value.messages.length === 0) {
          continue; 
        }
      }

      // Pastikan ada pesan dan kontak masuk
      if (!value.messages || !value.contacts || value.messages.length === 0) {
        console.log("[Webhook] Bukan pesan chat atau format kontak tidak lengkap, diabaikan.");
        continue;
      }

      const message = value.messages[0];
      const senderPhone = message.from;
      const phoneNumberId = value.metadata?.phone_number_id;

      if (!phoneNumberId) {
        console.error("[Webhook Error] phone_number_id tidak ditemukan pada metadata!");
        continue;
      }

      // ======================================================================
      // GERBANG 2: PENGAMBILAN TOKEN (SMART FALLBACK: DB -> .ENV VERCEL)
      // ======================================================================
      let activeAccessToken = process.env.META_ACCESS_TOKEN || "";
      let activeAccountId = "";
      let activeUserId = "";

      try {
        const { data: configRows, error: configError } = await supabaseAdmin()
          .from('whatsapp_config')
          .select('*')
          .eq('phone_number_id', phoneNumberId);

        if (!configError && configRows && configRows.length > 0) {
          // 1. Jika config ada di DB, gunakan token dari DB (SaaS Mode)
          activeAccessToken = decrypt(configRows[0].access_token);
          activeAccountId = configRows[0].account_id || "";
          activeUserId = configRows[0].user_id || "";
          console.log(`[Token System] Menggunakan token dari DB untuk ID: ${phoneNumberId}`);
        } else {
          // 2. Jika tidak ada di DB, GUNAKAN FALLBACK DARI .ENV (Local/Env Mode)
          console.log(`[Token System] Config DB tidak ditemukan. Menggunakan fallback token dari .env Vercel.`);
        }
      } catch (err) {
        console.warn("[Token System] Gagal mengakses tabel whatsapp_config, tetap menggunakan fallback token .env");
      }

      // Pastikan token benar-teman ada sebelum melanjutkan
      if (!activeAccessToken) {
        console.error("[Fatal Error] Token tidak ditemukan di DB maupun di .env Vercel! Pesan diabaikan.");
        continue;
      }

      // ======================================================================
      // GERBANG 3: SATPAM FILTER TEKS, RATE LIMIT, REGISTRASI, & PERSONA
      // ======================================================================
      if (message.type !== 'text' || !message.text?.body) {
        console.log(`[Webhook] Pesan dari ${senderPhone} bertipe "${message.type}". Diabaikan karena bukan teks.`);
        
        // OPSI: Jika Anda ingin pesan non-teks diproses oleh flow engine lama Anda, 
        // hapus kata 'continue;' di bawah ini dan panggil processMessage(...).
        continue; 
      }

      const contentText = sanitizeInput(message.text.body);
      console.log(`[Webhook] Teks Sah dari ${senderPhone}: "${contentText}"`);

      // 1. Cek Rate Limit
      if (!checkRateLimit(senderPhone)) {
        await sendWhatsAppMessage(senderPhone, "⚠️ *Rate Limit*: Anda mengirim pesan terlalu cepat. Mohon tunggu 1 menit.", phoneNumberId, activeAccessToken);
        continue; 
      }

      const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

      // 2. Cek Registrasi Pengguna & Memory Cache
      let userData = getCachedUser(senderPhone);

      if (!userData) {
        const { data: dbUser, error: dbError } = await supabase
          .from('users')
          .select('name, persona')
          .eq('phone_number', senderPhone)
          .single();

        if (dbError || !dbUser) {
          if (contentText.toUpperCase().startsWith('REG#')) {
            const cleanName = sanitizeInput(contentText.split('#')[1] || "");
            if (cleanName.length >= 2) {
              await supabase.from('users').insert([{ phone_number: senderPhone, name: cleanName, persona: CONFIG.DEFAULT_PERSONA }]);
              await sendWhatsAppMessage(senderPhone, `🎉 *Registrasi Berhasil!*\nSelamat datang, ${cleanName}. Asisten AI Widom siap melayani Anda.`, phoneNumberId, activeAccessToken);
            } else {
              await sendWhatsAppMessage(senderPhone, "❌ *Format Nama Salah*\nNama minimal 2 karakter. Contoh: *REG#Ghani*", phoneNumberId, activeAccessToken);
            }
            continue;
          }

          const pesanSambutan = `👋 *Selamat Datang di WCARM!*\n(WhatsApp Chatbot AI Reminder System)\n\nSaya adalah **Widom**, asisten AI pribadi yang siap mencatat jadwal dan mengingatkan tugas-tugas penting Anda tepat waktu.\n\n🔒 *STATUS: BELUM TERDAFTAR*\nUntuk mulai menggunakan layanan ini, silakan daftarkan nama Anda terlebih dahulu.\n\n👇 *Caranya sangat mudah, cukup balas pesan ini dengan format:*\n*REG#NamaAnda*\n\n*Contoh:* \nREG#Ghani`;
          
          await sendWhatsAppMessage(senderPhone, pesanSambutan, phoneNumberId, activeAccessToken);
          continue; // Lompati! Hentikan proses di sini sampai dia mendaftar.
        }

        userData = {
          name: dbUser.name,
          persona: isValidPersona(dbUser.persona) ? dbUser.persona : CONFIG.DEFAULT_PERSONA
        };
        setCachedUser(senderPhone, userData);
      }

      // 3. Intersepsi Perintah Ganti Persona
      const pesanUpper = contentText.toUpperCase();

      if (pesanUpper === 'PERSONA' || pesanUpper === 'MENU PERSONA') {
        const katalog = `🎭 *KATALOG PERSONA WIDOM*\n\n1️⃣ *PERSONA#FORMAL* 🧐\n2️⃣ *PERSONA#STOIK* 🏛️\n3️⃣ *PERSONA#SARKAS* 🌶️\n4️⃣ *PERSONA#MILITER* 🪖\n\n💡 *Cara ganti:* Balas pesan ini, contoh: *PERSONA#STOIK*`;
        await sendWhatsAppMessage(senderPhone, katalog, phoneNumberId, activeAccessToken);
        continue;
      }

      if (pesanUpper.startsWith('PERSONA#')) {
        const requestedPersona = sanitizeInput(contentText.split('#')[1] || "").toLowerCase();
        if (isValidPersona(requestedPersona)) {
          await supabase.from('users').update({ persona: requestedPersona }).eq('phone_number', senderPhone);
          setCachedUser(senderPhone, { ...userData, persona: requestedPersona });
          supabase.from('persona_audit_logs').insert([{ phone_number: senderPhone, old_persona: userData.persona, new_persona: requestedPersona }]).then();

          await sendWhatsAppMessage(senderPhone, `🎭 *Persona Diubah: ${requestedPersona.toUpperCase()}*\nAsisten kini akan menyesuaikan gaya bicaranya.`, phoneNumberId, activeAccessToken);
          continue;
        } else {
          await sendWhatsAppMessage(senderPhone, `❌ *Persona Tidak Dikenali*\nPilihan sah: ${CONFIG.VALID_PERSONAS.join(', ')}.`, phoneNumberId, activeAccessToken);
          continue;
        }
      }
      

      const kataKunciPanduan = ['HALO', 'ELO', 'HI', 'HAI', 'PING', 'P', 'HELP', 'BANTUAN', 'PANDUAN', 'CARA PAKAI', 'INFO', 'MENU', 'START'];
      
      // Jika pesan pengguna cuma 1-2 kata dan merupakan kata sapaan/bantuan:
      if (kataKunciPanduan.includes(pesanUpper) || pesanUpper.startsWith('HALO') || pesanUpper.startsWith('HELP')) {
        const bukuPanduan = `🤖 *PANDUAN PENGGUNAAN WIDOM AI*\nHalo, *${userData.name}*! 👋\n\nSaya adalah asisten pengingat pintar Anda (Gaya bicara aktif: *${userData.persona.toUpperCase()}*).\n\n📌 *APA YANG BISA SAYA LAKUKAN?*\nCukup ketik jadwal Anda dengan bahasa sehari-hari, saya akan mengerti jamnya dan mengingatkan Anda nanti!\n\n💬 *CONTOH CARA MEMBUAT JADWAL:*\n▪️ *"Ingatkan saya rapat zoom besok jam 8 pagi"*\n▪️ *"Tolong ingatkan bayar listrik nanti malam jam 19.30"*\n▪️ *"Ingatkan ngerjain revisi skripsi tanggal 25 Juli jam 14.00"*\n\n🎭 *FITUR GANTI PERSONA (GAYA BICARA):*\nAnda bisa mengubah kepribadian saya kapan saja dengan membalas:\n▪️ *PERSONA* (Untuk melihat katalog)\n▪️ *PERSONA#STOIK* (Gaya filsuf Marcus Aurelius)\n▪️ *PERSONA#SARKAS* (Sindiran pedas biar ga malas)\n▪️ *PERSONA#MILITER* (Tegas & disiplin tinggi)\n\nSilakan coba ketik jadwal pertama Anda sekarang! 👇`;

        await sendWhatsAppMessage(senderPhone, bukuPanduan, phoneNumberId, activeAccessToken);
        continue; // Lompati! Jangan biarkan sapaan "Halo" masuk ke AI Groq (Hemat Token!)
      }
     
      // GERBANG 4: RUANG MESIN AI WIDOM (Groq Llama 3.3 70B & Supabase Scheduler)
     
      console.log(`[AI Engine] Memproses pesan dari ${userData.name} (Persona: ${userData.persona.toUpperCase()})...`);

      const ai = new OpenAI({
        apiKey: process.env.OPENAI_API_KEY,
        baseURL: process.env.OPENAI_BASE_URL || 'https://api.groq.com/openai/v1',
      });

      let instruksiMotivasi = "1 kalimat motivasi kehidupan yang filosofis agar semangat mengerjakan tugas ini.";
      if (userData.persona === 'stoik') {
        instruksiMotivasi = "1 kalimat motivasi bertema Stoikisme (mengingat kefanaan waktu, fokus pada apa yang bisa dikontrol ala Marcus Aurelius atau Seneca).";
      } else if (userData.persona === 'sarkas') {
        instruksiMotivasi = "1 kalimat sindiran pedas, sarkastik, namun lucu dan menohok agar pengguna merasa malu jika menunda-nunda tugas ini.";
      } else if (userData.persona === 'militer') {
        instruksiMotivasi = "1 kalimat perintah ala komandan militer yang sangat tegas, keras, tanpa basa-basi, menuntut eksekusi instan dan disiplin mutlak.";
      }

      const systemPrompt = `
      Anda adalah "Widom", asisten pribadi dan mesin ekstraksi jadwal untuk ${userData.name}.
      Kepribadian dan gaya bicara Anda saat ini adalah: ${userData.persona.toUpperCase()}.
      Waktu server saat ini: ${new Date().toISOString()} (WIB).
      
      ATURAN MUTLAK:
      1. Jika pesan pengguna berisi niat untuk mengatur jadwal/pengingat, balas HANYA dengan JSON:
         {"is_reminder": true, "task": "Nama tugas yang jelas", "trigger_time": "YYYY-MM-DD HH:mm:ss", "motivasi": "${instruksiMotivasi}"}
      2. Jika pesan pengguna BUKAN tentang pengingat (misal: "halo", "apa kabar", "bantu coding", "pagi"), Anda DILARANG menjawab dengan teks biasa. Cukup balas HANYA dengan JSON:
         {"is_reminder": false}
      `;

      try {
        const completion = await ai.chat.completions.create({
          model: process.env.OPENAI_MODEL_NAME || 'llama-3.3-70b-versatile',
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: contentText }
          ],
          temperature: 0.2,
          response_format: { type: "json_object" },
        });

        const rawResponse = completion.choices?.[0]?.message?.content?.trim() || "{}";
        const jsonMatch = rawResponse.match(/\{[\s\S]*\}/);
        const cleanJsonString = jsonMatch ? jsonMatch[0] : "{}";

        let parsedData = { is_reminder: false, task: "", trigger_time: "", motivasi: "" };
        try {
          parsedData = JSON.parse(cleanJsonString);
        } catch (parseError) {
          console.error("[AI Engine] Gagal memparsing JSON dari AI. Respons mentah:", rawResponse);
        }

        let replyText = "";

        if (parsedData.is_reminder && parsedData.task && parsedData.trigger_time) {
          const waktuWIB_Pasti = parsedData.trigger_time.replace(' ', 'T') + '+07:00'; 
          const triggerTimeUTC = new Date(waktuWIB_Pasti).toISOString();

          console.log(`[AI Engine] Menyimpan jadwal UTC: ${triggerTimeUTC} untuk tugas: "${parsedData.task}"`);

          const { error: reminderErr } = await supabase
            .from('reminders')
            .insert([{
              phone_number: senderPhone,
              task_content: parsedData.task,
              trigger_time: triggerTimeUTC,
              motivasi: parsedData.motivasi || "",
              status: 'pending'
            }]);

          if (reminderErr) {
            console.error("[Supabase Error] Gagal menyimpan pengingat:", reminderErr);
            replyText = "❌ Mohon maaf, jadwal gagal dicatat karena terjadi gangguan pada pangkalan data kami.";
          } else {
            replyText = `✅ *Jadwal Dicatat!*\n\n📌 *Tugas:* "${parsedData.task}"\n⏰ *Waktu:* ${parsedData.trigger_time} WIB\n\n💡 *Widom (${userData.persona.toUpperCase()}):*\n"${parsedData.motivasi}"`;
          }

        } else {
          replyText = `Halo, *${userData.name}*! 👋\n\nMaaf, saya didesain khusus untuk mencatat jadwal & pengingat, jadi saya tidak bisa merespons obrolan umum tersebut.\n\n💡 *Bingung cara pakainya?*\nKetik **PANDUAN** atau **HELP** untuk melihat contoh perintah dan cara mengganti gaya bicara bot.\n\nAtau langsung ketik jadwal Anda, contoh:\n*"Ingatkan saya untuk kerja kelompok besok jam 9 pagi"*`;
        }

        // Tembakkan balasan menggunakan activeAccessToken asli dari database!
        await sendWhatsAppMessage(senderPhone, replyText, phoneNumberId, activeAccessToken);

      } catch (aiError: any) {
        console.error("[AI Engine Fatal Error] Kegagalan pada Groq API:", aiError.message);
        await sendWhatsAppMessage(
          senderPhone, 
          "⚠️ Mohon maaf, otak AI sedang mengalami kepadatan lalu lintas sesaat. Silakan coba kirim ulang jadwal Anda dalam beberapa detik.", 
          phoneNumberId, 
          activeAccessToken
        );
      }

      // ======================================================================
      // GERBANG 5: LEGACY FLOW ENGINE (Opsional)
      // Karena pesan teks sudah selesai ditangani oleh AI Widom di atas, kita ketik continue
      // agar bot TIDAK membalas dua kali dengan memanggil processMessage di bawah.
      // ======================================================================
      continue; 

      /* Catatan Arsitek: Jika Anda kelak ingin fungsi processMessage(message, contact, ...) 
      tetap dipanggil (misalnya untuk mencatat riwayat kontak CRM tanpa membalas chat), 
      Anda bisa membuka komentar di bawah ini dan menghapus 'continue;' di atas:
      
      for (let i = 0; i < value.messages.length; i++) {
        const msg = value.messages[i];
        const contact = value.contacts[i] || value.contacts[0];
        await processMessage(msg, contact, config.account_id, config.user_id, decryptedAccessToken, phoneNumberId);
      }
      */

    } // Akhir loop change
  } // Akhir loop entry
}

// The happy-path status ladder — pending → sent → delivered → read →
// replied. Webhook replays must never regress a recipient back down
// this ladder.
//
// `failed` is NOT on this ladder. It's a terminal side branch that is
// only valid from the early states (pending / sent) — once Meta has
// delivered or the user has read or replied, a later "failed" status
// event is a bug in Meta's pipeline or a spoof attempt and must be
// ignored.
const RECIPIENT_STATUS_LADDER = [
  'pending',
  'sent',
  'delivered',
  'read',
  'replied',
] as const

function ladderLevel(s: string): number {
  const idx = (RECIPIENT_STATUS_LADDER as readonly string[]).indexOf(s)
  return idx < 0 ? -1 : idx
}

/**
 * Can a recipient transition from `current` to `incoming`?
 *   - Along the ladder, only forward moves are allowed.
 *   - `failed` is accepted only from `pending` or `sent`; it's refused
 *     once the recipient has reached any of the success states.
 */
function isValidStatusTransition(current: string, incoming: string): boolean {
  if (incoming === 'failed') {
    return current === 'pending' || current === 'sent'
  }
  if (current === 'failed') {
    return false // failed is terminal
  }
  const ci = ladderLevel(current)
  const ii = ladderLevel(incoming)
  if (ii < 0) return false // unknown incoming status
  if (ci < 0) return true // unknown current — accept anything on the ladder
  return ii > ci
}

async function handleStatusUpdate(status: {
  id: string
  status: string
  timestamp: string
  recipient_id: string
}) {
  // 1) Mirror onto messages (legacy behavior) — Meta's status values
  //    already match the CHECK constraint on messages.status.
  const { error: msgErr } = await supabaseAdmin()
    .from('messages')
    .update({ status: status.status })
    .eq('message_id', status.id)

  if (msgErr) {
    console.error('Error updating message status:', msgErr)
  }

  // 2) Mirror onto broadcast_recipients via whatsapp_message_id
  //    (added in migration 003). The aggregate trigger on
  //    broadcast_recipients re-derives the parent broadcast's
  //    sent/delivered/read/failed counts automatically.
  const tsIso = new Date(parseInt(status.timestamp) * 1000).toISOString()

  const { data: recipient, error: recFetchErr } = await supabaseAdmin()
    .from('broadcast_recipients')
    .select('id, status')
    .eq('whatsapp_message_id', status.id)
    .maybeSingle()

  if (recFetchErr) {
    console.error('Error fetching broadcast recipient:', recFetchErr)
    return
  }
  if (!recipient) return // message wasn't part of a broadcast — fine

  // Guard transitions — forward-only on the success ladder, and
  // `failed` only from pre-delivered states.
  if (!isValidStatusTransition(recipient.status, status.status)) return

  const update: Record<string, unknown> = { status: status.status }
  if (status.status === 'sent' && !('sent_at' in update)) update.sent_at = tsIso
  if (status.status === 'delivered') update.delivered_at = tsIso
  if (status.status === 'read') update.read_at = tsIso

  const { error: recUpdateErr } = await supabaseAdmin()
    .from('broadcast_recipients')
    .update(update)
    .eq('id', recipient.id)

  if (recUpdateErr) {
    console.error('Error updating broadcast recipient status:', recUpdateErr)
  }
} 

/**
 * If an inbound message's sender is on a still-unreplied
 * broadcast_recipients row, flip it to `replied` so the reply count
 * advances on the parent broadcast.
 *
 * Runs on a best-effort basis — failures here must not break the
 * main inbound-message flow, so errors are swallowed with a log.
 */
async function flagBroadcastReplyIfAny(accountId: string, contactId: string) {
  try {
    // Most recent outbound broadcast in this account that hasn't
    // been replied to yet. Account-scoped so a shared inbox reply
    // marks the broadcast as replied regardless of which teammate
    // sent it.
    const { data: recs, error } = await supabaseAdmin()
      .from('broadcast_recipients')
      .select('id, status, broadcast_id, broadcasts!inner(account_id)')
      .eq('contact_id', contactId)
      .eq('broadcasts.account_id', accountId)
      .in('status', ['sent', 'delivered', 'read'])
      .order('created_at', { ascending: false })
      .limit(1)

    if (error || !recs || recs.length === 0) return

    const row = recs[0]
    const { error: updErr } = await supabaseAdmin()
      .from('broadcast_recipients')
      .update({ status: 'replied', replied_at: new Date().toISOString() })
      .eq('id', row.id)

    if (updErr) {
      console.error('Error marking broadcast recipient replied:', updErr)
    }
  } catch (err) {
    console.error('flagBroadcastReplyIfAny failed:', err)
  }
}

/**
 * Resolve a Meta-side message_id into the matching internal UUID, scoped
 * to one conversation. Returns null when we never received the parent
 * (e.g. a swipe-reply to a message older than this CRM install).
 */
async function lookupInternalIdByMetaId(
  metaId: string,
  conversationId: string
): Promise<string | null> {
  const { data, error } = await supabaseAdmin()
    .from('messages')
    .select('id')
    .eq('message_id', metaId)
    .eq('conversation_id', conversationId)
    .maybeSingle()
  if (error) {
    console.error('[webhook] lookupInternalIdByMetaId failed:', error.message)
    return null
  }
  return data?.id ?? null
}

/**
 * Persist an inbound reaction. WhatsApp reactions are not new messages —
 * they're per-(target, actor) state. We upsert / delete on
 * `message_reactions`, never write a row into `messages`.
 *
 * Best-effort: a missing parent (we never received it) is logged and
 * skipped so the webhook still acks 200 to Meta.
 */
async function handleReaction(
  message: WhatsAppMessage,
  conversationId: string,
  contactId: string
) {
  const reaction = message.reaction
  if (!reaction?.message_id) return

  const targetInternalId = await lookupInternalIdByMetaId(
    reaction.message_id,
    conversationId
  )
  if (!targetInternalId) {
    console.warn(
      '[webhook] reaction target message not found; skipping',
      reaction.message_id
    )
    return
  }

  // Empty emoji = removal (per Meta's Cloud API spec).
  if (!reaction.emoji) {
    const { error: delError } = await supabaseAdmin()
      .from('message_reactions')
      .delete()
      .eq('message_id', targetInternalId)
      .eq('actor_type', 'customer')
      .eq('actor_id', contactId)
    if (delError) {
      console.error('[webhook] reaction delete failed:', delError.message)
    }
    return
  }

  const { error: upsertError } = await supabaseAdmin()
    .from('message_reactions')
    .upsert(
      {
        message_id: targetInternalId,
        conversation_id: conversationId,
        actor_type: 'customer',
        actor_id: contactId,
        emoji: reaction.emoji,
      },
      { onConflict: 'message_id,actor_type,actor_id' }
    )
  if (upsertError) {
    console.error('[webhook] reaction upsert failed:', upsertError.message)
  }
}

async function processMessage(
  message: WhatsAppMessage,
  contact: { profile: { name: string }; wa_id: string },
  accountId: string,
  configOwnerUserId: string,
  accessToken: string,
  phoneNumberId: string
) {
  const senderPhone = normalizePhone(message.from)
  const contactName = contact.profile.name

  const contactOutcome = await findOrCreateContact(
    accountId,
    configOwnerUserId,
    senderPhone,
    contactName
  )
  if (!contactOutcome) return
  const contactRecord = contactOutcome.contact

  const conversation = await findOrCreateConversation(
    accountId,
    configOwnerUserId,
    contactRecord.id
  )
  if (!conversation) return

  if (message.type === 'reaction') {
    await handleReaction(message, conversation.id, contactRecord.id)
    return
  }

  const { contentText, mediaUrl, mediaType, interactiveReplyId } =
    await parseMessageContent(message, accessToken)

  let replyToInternalId: string | null = null
  if (message.context?.id) {
    replyToInternalId = await lookupInternalIdByMetaId(
      message.context.id,
      conversation.id
    )
    if (!replyToInternalId) {
      console.warn(
        '[webhook] reply context parent not found:',
        message.context.id
      )
    }
  }

  void mediaType

  const ALLOWED_CONTENT_TYPES = new Set([
    'text', 'image', 'document', 'audio', 'video',
    'location', 'template', 'interactive',
  ])
  const contentType = ALLOWED_CONTENT_TYPES.has(message.type)
    ? message.type
    : message.type === 'sticker'
      ? 'image'
      : 'text'

  const { count: priorCustomerMsgCount } = await supabaseAdmin()
    .from('messages')
    .select('id', { count: 'exact', head: true })
    .eq('conversation_id', conversation.id)
    .eq('sender_type', 'customer')
  const isFirstInboundMessage = (priorCustomerMsgCount ?? 0) === 0

// ============================================================
  // INJEKSI LOGIKA AI WIDOM (VERSI HEMAT TOKEN & FOKUS PENGINGAT)
  // ============================================================


// telah dihapus pindah ke web 
  // ============================================================
  // ============================================================
  // AKHIR INJEKSI LOGIKA AI
  // ============================================================

  // Insert pesan pengguna ke database (seperti arsitektur asli WACM)
  const { error: msgError } = await supabaseAdmin().from('messages').insert({
    conversation_id: conversation.id,
    sender_type: 'customer',
    content_type: contentType,
    content_text: contentText,
    media_url: mediaUrl,
    message_id: message.id,
    status: 'delivered',
    created_at: new Date(parseInt(message.timestamp) * 1000).toISOString(),
    reply_to_message_id: replyToInternalId,
    interactive_reply_id: interactiveReplyId,
  })

  if (msgError) {
    console.error('Error inserting message:', msgError)
    return
  }

  const { error: convError } = await supabaseAdmin()
    .from('conversations')
    .update({
      last_message_text: contentText || `[${message.type}]`,
      last_message_at: new Date().toISOString(),
      unread_count: (conversation.unread_count || 0) + 1,
      updated_at: new Date().toISOString(),
    })
    .eq('id', conversation.id)

  if (convError) {
    console.error('Error updating conversation:', convError)
  }

  await flagBroadcastReplyIfAny(accountId, contactRecord.id)

  

  const flowResult = await dispatchInboundToFlows({
    accountId,
    userId: configOwnerUserId,
    contactId: contactRecord.id,
    conversationId: conversation.id,
    message:
      interactiveReplyId
        ? {
            kind: 'interactive_reply',
            reply_id: interactiveReplyId,
            reply_title: contentText ?? '',
            meta_message_id: message.id,
          }
        : {
            kind: 'text',
            text: contentText ?? message.text?.body ?? '',
            meta_message_id: message.id,
          },
    isFirstInboundMessage,
  })
  const flowConsumed = flowResult.consumed

  const inboundText = contentText ?? message.text?.body ?? ''
  const automationTriggers: (
    | 'new_contact_created'
    | 'first_inbound_message'
    | 'new_message_received'
    | 'keyword_match'
  )[] = []
  
  if (!flowConsumed) {
    automationTriggers.push('new_message_received', 'keyword_match')
  }
  
  if (contactOutcome.wasCreated) automationTriggers.unshift('new_contact_created')
  if (isFirstInboundMessage) automationTriggers.unshift('first_inbound_message')
  for (const triggerType of automationTriggers) {
    runAutomationsForTrigger({
      accountId,
      triggerType,
      contactId: contactRecord.id,
      context: {
        message_text: inboundText,
        conversation_id: conversation.id,
      },
    }).catch((err) => console.error('[automations] dispatch failed:', err))
  }
}

async function parseMessageContent(
  message: WhatsAppMessage,
  accessToken: string
): Promise<{
  contentText: string | null
  mediaUrl: string | null
  mediaType: string | null
  /**
   * For interactive button / list replies: the stable id of the tapped
   * option (whatever we put on the button when sending). Used by the
   * Flows engine to advance the per-contact run; persisted to
   * `messages.interactive_reply_id` so the inbox bubble can render the
   * tap with the right affordance. Null for everything else.
   */
  interactiveReplyId: string | null
}> {
  // getMediaUrl signature is (mediaId, accessToken) — earlier code had
  // the args swapped, so every verification hit an invalid Meta URL and
  // fell through to the catch block, leaving mediaUrl as null. That's
  // why images showed up as empty bubbles in the inbox.
  const verifyAndBuildUrl = async (
    mediaId: string
  ): Promise<string | null> => {
    try {
      await getMediaUrl({ mediaId, accessToken })
      return `/api/whatsapp/media/${mediaId}`
    } catch (error) {
      console.error(
        `Failed to verify media ${mediaId} with Meta:`,
        error instanceof Error ? error.message : error
      )
      return null
    }
  }

  // Default shape — each case overrides only the fields it cares about.
  // Keeps the new `interactiveReplyId` field DRY across every return site.
  const empty = {
    contentText: null,
    mediaUrl: null,
    mediaType: null,
    interactiveReplyId: null,
  }

  switch (message.type) {
    case 'text':
      return { ...empty, contentText: message.text?.body || null }

    case 'image':
      if (message.image?.id) {
        return {
          ...empty,
          contentText: message.image.caption || null,
          mediaUrl: await verifyAndBuildUrl(message.image.id),
          mediaType: message.image.mime_type,
        }
      }
      return empty

    case 'video':
      if (message.video?.id) {
        return {
          ...empty,
          contentText: message.video.caption || null,
          mediaUrl: await verifyAndBuildUrl(message.video.id),
          mediaType: message.video.mime_type,
        }
      }
      return empty

    case 'document':
      if (message.document?.id) {
        return {
          ...empty,
          contentText:
            message.document.caption || message.document.filename || null,
          mediaUrl: await verifyAndBuildUrl(message.document.id),
          mediaType: message.document.mime_type,
        }
      }
      return empty

    case 'audio':
      if (message.audio?.id) {
        return {
          ...empty,
          mediaUrl: await verifyAndBuildUrl(message.audio.id),
          mediaType: message.audio.mime_type,
        }
      }
      return empty

    case 'sticker':
      // Stickers are images under the hood. Treat them as such so the
      // MessageBubble renders the <img>. The caller maps the DB
      // content_type to 'image' for the CHECK constraint.
      if (message.sticker?.id) {
        return {
          ...empty,
          mediaUrl: await verifyAndBuildUrl(message.sticker.id),
          mediaType: message.sticker.mime_type,
        }
      }
      return empty

    case 'location':
      if (message.location) {
        const loc = message.location
        const locationText = [loc.name, loc.address, `${loc.latitude},${loc.longitude}`]
          .filter(Boolean)
          .join(' - ')
        return { ...empty, contentText: locationText }
      }
      return empty

    case 'reaction':
      return { ...empty, contentText: message.reaction?.emoji || null }

    case 'interactive': {
      // The customer tapped a reply button or a list row on a message
      // we previously sent. Meta delivers `interactive.button_reply` for
      // 3-button messages and `interactive.list_reply` for list messages.
      // Use the human-readable title as contentText so the inbox bubble
      // renders the tap legibly ("Existing customer"), and stash the
      // stable id separately so the Flows engine can route on it.
      const reply =
        message.interactive?.button_reply ?? message.interactive?.list_reply
      if (reply?.id) {
        return {
          ...empty,
          contentText: reply.title || reply.id,
          interactiveReplyId: reply.id,
        }
      }
      return { ...empty, contentText: '[Interactive reply]' }
    }

    default:
      return {
        ...empty,
        contentText: `[Unsupported message type: ${message.type}]`,
      }
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ContactRow = any

interface ContactOutcome {
  contact: ContactRow
  /** True when this call created the row; drives new_contact_created
   *  automation dispatch in processMessage. */
  wasCreated: boolean
}

async function findOrCreateContact(
  accountId: string,
  configOwnerUserId: string,
  phone: string,
  name: string
): Promise<ContactOutcome | null> {
  // Find an existing contact for this account by phone. The shared
  // helper pre-filters in SQL by the last-8-digit suffix (so we don't
  // pull every contact on every inbound message) then applies the
  // strict `phonesMatch` in JS on the small candidate set. The same
  // helper backs the manual contact form and CSV import, so all three
  // paths agree on what "same number" means (issue #212).
  const existingContact = await findExistingContact(
    supabaseAdmin(),
    accountId,
    phone,
  )

  if (existingContact) {
    // Update name if it changed
    if (name && name !== existingContact.name) {
      await supabaseAdmin()
        .from('contacts')
        .update({ name, updated_at: new Date().toISOString() })
        .eq('id', existingContact.id)
    }
    return { contact: existingContact, wasCreated: false }
  }

  // Create new contact. account_id is the tenancy column;
  // user_id is the NOT NULL FK audit column (no inbound message
  // has a single "user who created" it — we attribute to the
  // WhatsApp config owner as a stable default).
  const { data: newContact, error: createError } = await supabaseAdmin()
    .from('contacts')
    .insert({
      account_id: accountId,
      user_id: configOwnerUserId,
      phone,
      name: name || phone,
    })
    .select()
    .single()

  if (createError) {
    // Lost a race: a concurrent inbound delivery (or another path)
    // created this contact between our lookup and insert, and the
    // unique index (migration 022) rejected the duplicate. Re-resolve
    // the existing row instead of dropping the message.
    if (isUniqueViolation(createError)) {
      const raced = await findExistingContact(supabaseAdmin(), accountId, phone)
      if (raced) return { contact: raced, wasCreated: false }
    }
    console.error('Error creating contact:', createError)
    return null
  }

  return { contact: newContact, wasCreated: true }
}

async function findOrCreateConversation(
  accountId: string,
  configOwnerUserId: string,
  contactId: string,
) {
  // Look for existing conversation in this account
  const { data: existing, error: findError } = await supabaseAdmin()
    .from('conversations')
    .select('*')
    .eq('account_id', accountId)
    .eq('contact_id', contactId)
    .single()

  if (!findError && existing) {
    return existing
  }

  // Create new conversation. Same tenancy + audit split as
  // findOrCreateContact above.
  const { data: newConv, error: createError } = await supabaseAdmin()
    .from('conversations')
    .insert({
      account_id: accountId,
      user_id: configOwnerUserId,
      contact_id: contactId,
    })
    .select()
    .single()

  if (createError) {
    console.error('Error creating conversation:', createError)
    return null
  }

  return newConv
}
