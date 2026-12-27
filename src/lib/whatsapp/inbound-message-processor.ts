/**
 * Inbound WhatsApp message processor.
 *
 * Extracted verbatim from src/app/api/whatsapp/webhook/route.ts so that the
 * webhook route stays a pure ingest layer (verify -> dedupe -> enqueue -> ACK)
 * and the actual business logic runs off the durable job queue
 * (task_type `process_inbound_webhook`) via /api/cron/jobs.
 */

import { NextResponse } from 'next/server';
import sharp from 'sharp';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { decrypt } from '@/lib/whatsapp/encryption';
import { getMediaUrl } from '@/lib/whatsapp/meta-api';
import { normalizePhone } from '@/lib/whatsapp/phone-utils';
import { findExistingContact, isUniqueViolation } from '@/lib/contacts/dedupe';
import { enqueueOutboxEvent } from '@/lib/durable-jobs/outbox';

import {
  addDocumentToSession,
  prepareDocumentAction,
  executeDocumentAction,
  cancelDocumentAction,
} from '@/lib/document-engine';

import {
  handleTemplateWebhookChange,
  isTemplateWebhookField,
} from '@/lib/whatsapp/template-webhook';
import { handleInboundAuthChallenge } from '@/lib/auth/wa-challenge';
import {
  ACTIVE_TOPIC_COLUMNS,
  resolveActiveTopic,
  pickMostRecentlyTouchedTopic,
} from '@/lib/horizon/active-topic';
import { capDialogueHistory } from '@/lib/horizon/dialogue-history';
import { logSocraticSync } from '@/lib/horizon/sync-log';
import type { LearningPathModule } from '@/lib/horizon/types';
import { continueSocraticDialogue } from '@/lib/ai';
import { sanitizeAiText } from '@/lib/ai/sanitize';
import {
  evaluateCircadianSchedule,
  getQuietHoursSoftReply,
} from '@/lib/horizon/circadian-guard';
import { OpenAI, AzureOpenAI } from 'openai';

const _embeddingClients: Record<string, AzureOpenAI> = {};

/**
 * Bentuk `result` JSONB yang dipakai alur Sokratis. Kolomnya bebas bentuk di DB,
 * jadi tipe ini adalah kontrak longgar untuk pembacaan/penulisan di sini.
 */
interface OpenSessionResult {
  dialogue_history?: Array<{
    role: 'hermes' | 'learner';
    text: string;
    timestamp: string;
    channel?: string;
  }>;
  covered_subtopics?: string[];
  active_persona?: 'sokratis' | 'santai' | 'sarkas' | 'lecture';
}

/**
 * Baris `module_evaluations` yang mewakili sesi Sokratis yang sedang terbuka.
 * Dipakai untuk menentukan konteks giliran WhatsApp (topik + riwayat dialog).
 */
interface OpenSessionRow {
  id: string;
  status: string | null;
  question: string | null;
  answer: string | null;
  feedback: string | null;
  result: OpenSessionResult | null;
  topic_id: string | null;
  dialogue_version?: number | null;
}

function cleanEnv(val: string | undefined): string {
  if (!val) return '';
  return val
    .trim()
    .replace(/^["']|["']$/g, '')
    .trim();
}

function getEmbeddingClient(customApiVersion?: string): AzureOpenAI | null {
  const apiKey = cleanEnv(process.env.AZURE_OPENAI_API_KEY);
  const rawEndpoint = cleanEnv(process.env.AZURE_OPENAI_ENDPOINT);
  const deployment = cleanEnv(
    process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT_NAME
  );
  const apiVersion =
    customApiVersion ||
    cleanEnv(process.env.AZURE_OPENAI_API_VERSION) ||
    '2024-02-01';

  if (!apiKey || !rawEndpoint || !deployment) {
    return null;
  }

  const endpoint = rawEndpoint.replace(/\/+$/, '');
  const cacheKey = `${apiKey}:${endpoint}:${apiVersion}:${deployment}`;
  if (_embeddingClients[cacheKey]) {
    return _embeddingClients[cacheKey];
  }

  const client = new AzureOpenAI({
    apiKey,
    endpoint,
    baseURL: null,
    apiVersion,
    deployment,
  });

  _embeddingClients[cacheKey] = client;
  return client;
}

async function createEmbedding(text: string): Promise<number[] | null> {
  const deployment = cleanEnv(
    process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT_NAME
  );
  if (!deployment) {
    console.warn(
      '[RAG Engine] Azure embedding config missing; skipping embedding'
    );
    return null;
  }

  const preferredVersion =
    cleanEnv(process.env.AZURE_OPENAI_API_VERSION) || '2024-02-01';
  const fallbackVersion =
    preferredVersion === '2024-02-01' ? '2024-12-01-preview' : '2024-02-01';

  const client = getEmbeddingClient(preferredVersion);
  if (!client) {
    console.warn(
      '[RAG Engine] Azure embedding config missing; skipping embedding'
    );
    return null;
  }

  try {
    const res = await client.embeddings.create({
      model: deployment,
      input: text,
    });
    return res.data[0].embedding;
  } catch (error: unknown) {
    const errObj = error as {
      status?: number;
      code?: string;
      message?: string;
    };
    const isNotFound =
      errObj?.status === 404 ||
      errObj?.code === 'DeploymentNotFound' ||
      (typeof errObj?.message === 'string' && errObj.message.includes('404'));

    if (isNotFound) {
      console.warn(
        `[RAG Engine] DeploymentNotFound pada apiVersion ${preferredVersion}. Mencoba fallback ke ${fallbackVersion}...`
      );
      const fallbackClient = getEmbeddingClient(fallbackVersion);
      if (fallbackClient) {
        try {
          const fallbackRes = await fallbackClient.embeddings.create({
            model: deployment,
            input: text,
          });
          return fallbackRes.data[0].embedding;
        } catch (fallbackError) {
          console.error(
            `[RAG Engine] Gagal membuat embedding setelah fallback ke ${fallbackVersion}:`,
            fallbackError
          );
        }
      }
    } else {
      console.error('[RAG Engine] Gagal membuat embedding dari Azure:', error);
    }
    return null;
  }
}

// kode dibawah ini adalah konfigurasi dan tipe data untuk pengaturan persona AI, batasan retry, rate limit, dan cache TTL. Ini membantu dalam mengelola interaksi dengan pengguna melalui WhatsApp dan memastikan bahwa sistem dapat menangani permintaan dengan cara yang terstruktur dan efisien.
const CONFIG = {
  VALID_PERSONAS: [
    'formal',
    'stoik',
    'sarkas',
    'militer',
    'bestie',
    'humor',
    'pawi',
  ] as const,
  DEFAULT_PERSONA: 'formal',
  MAX_RETRIES: 3,
  RETRY_DELAY_MS: 1000,
  RATE_LIMIT_MAX_REQUESTS: 10,
  RATE_LIMIT_WINDOW_MS: 60 * 1000, // 1 Menit
  CACHE_TTL_MS: 5 * 60 * 1000, // 5 Menit
} as const;

interface UserMemoryRecord {
  id: string;
  memory_text: string;
  similarity?: number;
}

type PersonaType = (typeof CONFIG.VALID_PERSONAS)[number];

function logStructured(
  level: 'INFO' | 'WARN' | 'ERROR',
  event: string,
  metadata: Record<string, unknown> = {}
) {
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
    rateLimiter.set(phone, {
      count: 1,
      resetTime: now + CONFIG.RATE_LIMIT_WINDOW_MS,
    });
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
  if (
    Date.now() > cached.expiresAt ||
    !CONFIG.VALID_PERSONAS.includes(cached.data.persona)
  ) {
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
  if (!text) return '';
  // Menghapus karakter kontrol berbahaya, tag HTML/Script, dan trim whitespace
  return text
    .replace(/<[^>]*>?/gm, '')
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, '')
    .trim();
}

function isValidPersona(persona: string): persona is PersonaType {
  return (CONFIG.VALID_PERSONAS as readonly string[]).includes(persona);
}

// 🎨 UI MODERN: FUNGSI PENGIRIM TOMBOL INTERAKTIF WHATSAPP (META API)

async function sendInteractiveButtons(
  toPhone: string,
  bodyText: string,
  buttons: { id: string; title: string }[],
  phoneId: string,
  token: string
): Promise<boolean> {
  // Aturan Meta: Maksimal 3 tombol. Kita potong jika lebih dari 3 demi keamanan.
  const safeButtons = buttons.slice(0, 3).map((btn) => ({
    type: 'reply',
    reply: {
      id: btn.id,
      title: btn.title.slice(0, 20), // Pengaman: Potong maksimal 20 karakter!
    },
  }));

  const url = `https://graph.facebook.com/v25.0/${phoneId}/messages`;
  const payload = {
    messaging_product: 'whatsapp',
    to: toPhone,
    type: 'interactive',
    interactive: {
      type: 'button',
      body: { text: bodyText },
      action: {
        buttons: safeButtons,
      },
    },
  };

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (response.ok) {
      console.log(
        `[UI Modern] Berhasil mengirim tombol interaktif ke ${toPhone}`
      );
      return true;
    } else {
      const errData = await response.json();
      console.error(`[UI Error] Gagal mengirim tombol ke Meta API:`, errData);
      return false;
    }
  } catch (error: unknown) {
    // 🛡️ Cara aman mengambil pesan eror tanpa 'any'
    const errorMsg = error instanceof Error ? error.message : String(error);
    console.error(
      `[UI Network Error] Gangguan jaringan saat kirim tombol:`,
      errorMsg
    );
    return false;
  }
}

//  RELIABILITY: WHATSAPP API FETCHER WITH EXPONENTIAL BACKOFF

async function sendWhatsAppMessage(
  toPhone: string,
  textMessage: string,
  phoneId: string,
  token: string
): Promise<boolean> {
  const url = `https://graph.facebook.com/v25.0/${phoneId}/messages`;
  const payload = {
    messaging_product: 'whatsapp',
    to: toPhone,
    text: { body: textMessage },
  };

  for (let attempt = 1; attempt <= CONFIG.MAX_RETRIES; attempt++) {
    const startTime = performance.now();
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const latencyMs = Math.round(performance.now() - startTime);

      if (response.ok) {
        logStructured('INFO', 'WA_MESSAGE_SENT', {
          toPhone,
          attempt,
          latencyMs,
        });
        return true;
      } else {
        const errData = await response.json();
        logStructured('WARN', 'WA_API_RETRY_WARNING', {
          toPhone,
          attempt,
          errData,
          latencyMs,
        });
      }
    } catch (error: unknown) {
      const latencyMs = Math.round(performance.now() - startTime);

      //  Ambil pesan eror dengan aman tanpa 'any'
      const errorMsg = error instanceof Error ? error.message : String(error);

      logStructured('ERROR', 'WA_API_NETWORK_ERROR', {
        toPhone,
        attempt,
        error: errorMsg,
        latencyMs,
      });
    }

    // Exponential Backoff: 1s, 2s, 4s...
    if (attempt < CONFIG.MAX_RETRIES) {
      const backoffDelay = CONFIG.RETRY_DELAY_MS * Math.pow(2, attempt - 1);
      await new Promise((res) => setTimeout(res, backoffDelay));
    }
  }

  logStructured('ERROR', 'WA_MESSAGE_FAILED_ALL_RETRIES', { toPhone });
  return false;
}

async function sendWhatsAppDocument(
  toPhone: string,
  mediaId: string,
  filename: string,
  caption: string,
  phoneId: string,
  token: string
): Promise<boolean> {
  const url = `https://graph.facebook.com/v25.0/${phoneId}/messages`;
  const payload = {
    messaging_product: 'whatsapp',
    to: toPhone,
    type: 'document',
    document: {
      id: mediaId,
      caption: caption,
      filename: filename,
    },
  };

  for (let attempt = 1; attempt <= CONFIG.MAX_RETRIES; attempt++) {
    const startTime = performance.now();
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const latencyMs = Math.round(performance.now() - startTime);

      if (response.ok) {
        logStructured('INFO', 'WA_DOCUMENT_SENT', {
          toPhone,
          filename,
          attempt,
          latencyMs,
        });
        return true;
      } else {
        const errData = await response.json();
        logStructured('WARN', 'WA_API_RETRY_WARNING', {
          toPhone,
          filename,
          attempt,
          errData,
          latencyMs,
        });
      }
    } catch (error: unknown) {
      const latencyMs = Math.round(performance.now() - startTime);
      const errorMsg = error instanceof Error ? error.message : String(error);
      logStructured('ERROR', 'WA_API_NETWORK_ERROR', {
        toPhone,
        filename,
        attempt,
        error: errorMsg,
        latencyMs,
      });
    }

    // Exponential Backoff
    if (attempt < CONFIG.MAX_RETRIES) {
      const backoffDelay = CONFIG.RETRY_DELAY_MS * Math.pow(2, attempt - 1);
      await new Promise((res) => setTimeout(res, backoffDelay));
    }
  }

  logStructured('ERROR', 'WA_DOCUMENT_FAILED_ALL_RETRIES', {
    toPhone,
    filename,
  });
  return false;
}

// ⚡ KONVERSI KE WEBP 512x512 DI DALAM RAM (SHARP ENGINE)

async function convertImageToStickerWebp(
  imageBuffer: Buffer
): Promise<Buffer | null> {
  try {
    // Aturan Mutlak Meta: Harus .webp, rasio 1:1 (512x512 px), dan ukuran < 500 KB
    return await sharp(imageBuffer)
      .resize(512, 512, {
        fit: 'contain', // <-- PENTING: Gambar persegi panjang tidak akan gepeng!
        background: { r: 0, g: 0, b: 0, alpha: 0 }, // <-- Sisa ruang kosong otomatis jadi transparan (karena alpha: 0)
      })
      .webp({ quality: 80 }) // Kompresi optimal agar ukuran file ringan di bawah 100 KB
      .toBuffer();
  } catch (error) {
    console.error('[Sticker Engine] Gagal konversi gambar ke WEBP:', error);
    return null;
  }
}

async function downloadMetaMedia(
  mediaId: string,
  token: string
): Promise<Buffer | null> {
  try {
    // 1. Minta URL unduhan resmi dari Meta Graph API
    const urlRes = await fetch(`https://graph.facebook.com/v25.0/${mediaId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!urlRes.ok) return null;
    const urlData = await urlRes.json();

    // 2. Unduh binary gambar dari URL tersebut
    const mediaRes = await fetch(urlData.url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!mediaRes.ok) return null;

    const arrayBuffer = await mediaRes.arrayBuffer();
    return Buffer.from(arrayBuffer);
  } catch (error) {
    console.error('[Sticker Engine] Gagal mengunduh media dari Meta:', error);
    return null;
  }
}

// ☁️ PIPELINE 3: UNGGAH STIKER WEBP KEMBALI KE SERVER META

async function uploadMetaMedia(
  webpBuffer: Buffer,
  phoneId: string,
  token: string
): Promise<string | null> {
  try {
    const formData = new FormData();

    // 🛡️ TYPE-SAFE FIX: Bungkus Buffer ke dalam Uint8Array agar diakui sebagai BlobPart yang sah oleh TypeScript!
    const blob = new Blob([new Uint8Array(webpBuffer)], { type: 'image/webp' });

    formData.append('file', blob, 'sticker.webp');
    formData.append('messaging_product', 'whatsapp');
    formData.append('type', 'image/webp');

    const res = await fetch(
      `https://graph.facebook.com/v25.0/${phoneId}/media`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }, // FormData di Node native tidak perlu header Content-Type manual
        body: formData,
      }
    );

    if (!res.ok) {
      const err = await res.json();
      console.error('[Sticker Engine] Gagal upload ke Meta:', err);
      return null;
    }

    const data = await res.json();
    return data.id || null; // Mengembalikan New Media ID stiker
  } catch (error) {
    console.error('[Sticker Engine] Error network saat upload media:', error);
    return null;
  }
}

async function sendWhatsAppSticker(
  toPhone: string,
  stickerMediaId: string,
  phoneId: string,
  token: string
): Promise<boolean> {
  const url = `https://graph.facebook.com/v25.0/${phoneId}/messages`;
  const payload = {
    messaging_product: 'whatsapp',
    to: toPhone,
    type: 'sticker',
    sticker: { id: stickerMediaId },
  };

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch (error) {
    console.error('[Sticker Engine] Gagal mengirim pesan stiker:', error);
    return false;
  }
}

// Baru meneraokan ingatan / memori

//FUNGSI MEMBUAT EMBEDDING (ANGKA VEKTOR) VIA AZURE

// PIPELINE RAG 2: CARI MEMORI YANG MIRIP DI SUPABASE

async function searchUserMemories(
  phone: string,
  queryText: string
): Promise<string> {
  const queryVector = await createEmbedding(queryText);
  if (!queryVector) return '';

  try {
    const { data: memories, error } = await supabaseAdmin().rpc(
      'match_user_memories',
      {
        query_phone: phone,
        query_embedding: queryVector,
        match_threshold: 0.4, // Minimal 70% mirip baru ditarik
        match_count: 5, // Maksimal ambil 3 ingatan terpenting
      }
    );

    if (
      error ||
      !memories ||
      !Array.isArray(memories) ||
      memories.length === 0
    ) {
      return '';
    }

    // 🛡️ ZERO ANY POLICY: Gunakan interface UserMemoryRecord sebagai ganti 'any'
    return (memories as UserMemoryRecord[])
      .map((m) => `- ${m.memory_text}`)
      .join('\n');
  } catch (err: unknown) {
    // Sekalian kita amankan block catch dari 'any' agar tidak merah juga!
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error('[RAG Engine] Gagal mencari memori:', errorMsg);
    return '';
  }
}

// Kode baru diatas ini menambahkan log terstruktur untuk memudahkan debugging dan pemantauan. Setiap log akan mencakup timestamp, level log, event, dan metadata tambahan yang relevan. Ini membantu dalam melacak alur eksekusi dan mendeteksi masalah dengan lebih cepat.

// Lazy-initialized to avoid build-time crash when env vars are missing
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let _adminClient: any = null;
function supabaseAdmin() {
  if (!_adminClient) {
    _adminClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );
  }
  return _adminClient;
}

interface WhatsAppMessage {
  id: string;
  from: string;
  timestamp: string;
  type: string;
  text?: { body: string };
  image?: { id: string; mime_type: string; caption?: string };
  video?: { id: string; mime_type: string; caption?: string };
  document?: {
    id: string;
    mime_type: string;
    filename?: string;
    caption?: string;
  };
  audio?: { id: string; mime_type: string };
  sticker?: { id: string; mime_type: string };
  location?: {
    latitude: number;
    longitude: number;
    name?: string;
    address?: string;
  };
  reaction?: { message_id: string; emoji: string };
  /**
   * Set when the customer taps a button or list row on an interactive
   * message we sent. `button_reply.id` / `list_reply.id` is whatever id
   * we put on the button/row when sending — the Flows engine uses this
   * to advance the per-contact run.
   */
  interactive?: {
    type: 'button_reply' | 'list_reply';
    button_reply?: { id: string; title: string };
    list_reply?: { id: string; title: string; description?: string };
  };
  /** Present when the customer swipe-replies to one of our messages. */
  context?: { id: string };
}

export interface WhatsAppWebhookEntry {
  id: string;
  changes: Array<{
    value: {
      messaging_product: string;
      metadata: {
        display_phone_number: string;
        phone_number_id: string;
      };
      contacts?: Array<{
        profile: { name: string };
        wa_id: string;
      }>;
      messages?: WhatsAppMessage[];
      statuses?: Array<{
        id: string;
        status: string;
        timestamp: string;
        recipient_id: string;
      }>;
    };
    field: string;
  }>;
}

/**
 * Persist a Socratic turn to `module_evaluations` and surface failures instead
 * of swallowing them.
 *
 * Why this exists: both the pass and the continue branch used to fire
 * `adminClient.from('module_evaluations').update(...).eq('id', attempt.id)`
 * and discard the result entirely. Supabase's PostgREST reports a zero-row
 * UPDATE as *success* (no error, count 0), so a turn against a missing or
 * already-moved evaluation row persisted nothing while every log line claimed
 * it had — the dialogue then restarted from the same `covered_subtopics` on the
 * next turn forever, and the WhatsApp reply was still sent.
 *
 * This helper is the single place that decides a write actually landed. It:
 *   - returns false on DB error or zero matched rows,
 *   - logs the diagnosis with evaluationId/topicId (no message content),
 *   - emits the `[socratic-sync] write` line only on a confirmed write.
 *
 * Returns true only when the row is confirmed updated.
 */
export async function persistSocraticTurn(
  adminClient: SupabaseClient,
  attemptId: string,
  topicId: string | null | undefined,
  payload: Record<string, unknown>,
  turnCount: number,
  note: string | null
): Promise<boolean> {
  // `count: 'exact'` is REQUIRED: without it PostgREST omits the
  // Content-Range header and the client reports `count === null`, which would
  // silently downgrade the zero-row check below to a no-op and let a
  // stuck-dialogue look healthy again.
  const result = await adminClient
    .from('module_evaluations')
    .update(payload, { count: 'exact' })
    .eq('id', attemptId);

  if (result.error) {
    console.error(
      `[webhook:socratic] module_evaluations UPDATE failed for evaluation ${attemptId}: ` +
        `${result.error.message} (code ${result.error.code ?? 'n/a'})`
    );
    return false;
  }

  // With `count: 'exact'` this is now a real signal: 0 means the UPDATE found
  // no row to change, so the turn was dropped even though PostgREST returned
  // no error — the exact signature of a silently stuck dialogue.
  if (result.count === 0) {
    console.error(
      `[webhook:socratic] module_evaluations UPDATE matched 0 rows; evaluation ${attemptId} ` +
        `no longer exists or is not in an updatable state. Turn was NOT persisted; the next ` +
        `turn will restart from the stored covered_subtopics.`
    );
    return false;
  }

  logSocraticSync({
    action: 'write',
    source: 'whatsapp',
    topicId,
    evaluationId: attemptId,
    turnCount,
    channel: 'whatsapp',
    note,
  });
  return true;
}

export async function processInboundWebhook(body: {
  entry?: WhatsAppWebhookEntry[];
}) {
  if (!body.entry) return;

  for (const entry of body.entry) {
    for (const change of entry.changes) {
      // Template-lifecycle events (status / quality / components
      // updates from Meta) come in on a different change.field and
      // have a different value shape — route them through the
      // dedicated handler. Skip the messaging branches below so we
      // don't try to read message-shaped fields off a template event.
      if (isTemplateWebhookField(change.field)) {
        await handleTemplateWebhookChange(
          { field: change.field, value: change.value as unknown },
          supabaseAdmin()
        );
        continue;
      }

      const value = change.value;

      // Handle status updates
      if (value.statuses) {
        for (const status of value.statuses) {
          await handleStatusUpdate(status);
        }
      }

      // Handle incoming messages
      if (!value.messages || !value.contacts) continue;

      const phoneNumberId = value.metadata.phone_number_id;

      // 1. Cek kredensial direct .env (Prioritas Utama)
      const envAccessToken = process.env.META_WA_ACCESS_TOKEN;

      // 2. Query whatsapp_config sebagai fallback opsional
      const { data: configRows, error: configError } = await supabaseAdmin()
        .from('whatsapp_config')
        .select('*')
        .eq('phone_number_id', phoneNumberId);

      if (configError) {
        console.warn(
          '[webhook] Warning fetching whatsapp_config for phone_number_id:',
          phoneNumberId,
          configError
        );
      }

      const config = configRows && configRows.length > 0 ? configRows[0] : null;
      let decryptedAccessToken = '';

      if (envAccessToken) {
        decryptedAccessToken = envAccessToken;
      } else if (config?.access_token) {
        try {
          decryptedAccessToken = decrypt(config.access_token);
        } catch (decErr) {
          console.error(
            '[webhook] Failed to decrypt access_token from database:',
            decErr
          );
        }
      }

      if (!decryptedAccessToken) {
        console.error(
          'No valid Meta WhatsApp access token found in .env or database for phone_number_id:',
          phoneNumberId
        );
        continue;
      }

      let accountId = config?.account_id;
      let userId = config?.user_id;

      // Resolusi account & user fallback untuk mode direct .env
      if (!accountId || !userId) {
        const { data: fallbackProfiles } = await supabaseAdmin()
          .from('profiles')
          .select('id, user_id')
          .limit(1);

        if (fallbackProfiles && fallbackProfiles.length > 0) {
          accountId = fallbackProfiles[0].user_id;
          userId = fallbackProfiles[0].user_id;
        } else {
          accountId = '00000000-0000-0000-0000-000000000000';
          userId = '00000000-0000-0000-0000-000000000000';
        }
      }

      for (let i = 0; i < value.messages.length; i++) {
        const message = value.messages[i];
        const contact = value.contacts[i] || value.contacts[0];

        await processMessage(
          message,
          contact,
          // Tenancy — drives every contact / conversation lookup
          // and the engines' active-row dispatch.
          accountId,
          // Audit / sender-of-record — used as the user_id on row
          // inserts that need it for NOT NULL FK compliance. Always
          // the admin who saved the WhatsApp config.
          userId,
          decryptedAccessToken,
          phoneNumberId
        );
      }
    }
  }
}

// The happy-path status ladder — pending → sent → delivered → read →
// replied. Webhook replays must never regress a recipient back down
// this ladder.
//if ()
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
] as const;

function ladderLevel(s: string): number {
  const idx = (RECIPIENT_STATUS_LADDER as readonly string[]).indexOf(s);
  return idx < 0 ? -1 : idx;
}

/**
 * Can a recipient transition from `current` to `incoming`?
 *   - Along the ladder, only forward moves are allowed.
 *   - `failed` is accepted only from `pending` or `sent`; it's refused
 *     once the recipient has reached any of the success states.
 */
function isValidStatusTransition(current: string, incoming: string): boolean {
  if (incoming === 'failed') {
    return current === 'pending' || current === 'sent';
  }
  if (current === 'failed') {
    return false; // failed is terminal
  }
  const ci = ladderLevel(current);
  const ii = ladderLevel(incoming);
  if (ii < 0) return false; // unknown incoming status
  if (ci < 0) return true; // unknown current — accept anything on the ladder
  return ii > ci;
}

async function handleStatusUpdate(status: {
  id: string;
  status: string;
  timestamp: string;
  recipient_id: string;
}) {
  // Mirror onto messages (legacy behavior) — Meta's status values
  // already match the CHECK constraint on messages.status.
  const { error: msgErr } = await supabaseAdmin()
    .from('messages')
    .update({ status: status.status })
    .eq('message_id', status.id);

  if (msgErr) {
    console.error('Error updating message status:', msgErr);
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
    .maybeSingle();
  if (error) {
    console.error('[webhook] lookupInternalIdByMetaId failed:', error.message);
    return null;
  }
  return data?.id ?? null;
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
  const reaction = message.reaction;
  if (!reaction?.message_id) return;

  const targetInternalId = await lookupInternalIdByMetaId(
    reaction.message_id,
    conversationId
  );
  if (!targetInternalId) {
    console.warn(
      '[webhook] reaction target message not found; skipping',
      reaction.message_id
    );
    return;
  }

  // Empty emoji = removal (per Meta's Cloud API spec).
  if (!reaction.emoji) {
    const { error: delError } = await supabaseAdmin()
      .from('message_reactions')
      .delete()
      .eq('message_id', targetInternalId)
      .eq('actor_type', 'customer')
      .eq('actor_id', contactId);
    if (delError) {
      console.error('[webhook] reaction delete failed:', delError.message);
    }
    return;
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
    );
  if (upsertError) {
    console.error('[webhook] reaction upsert failed:', upsertError.message);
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
  const senderPhone = normalizePhone(message.from);
  const contactName = contact.profile.name;

  /**
   * Enqueue a text reply through the transactional outbox instead of sending
   * it inline. The durable outbox worker (/api/cron/outbox) delivers it with
   * retry, so a transient Meta failure no longer silently drops the reply.
   * Media / sticker / interactive sends stay direct — the outbox payload only
   * models text today.
   */
  const enqueueReply = async (text: string): Promise<void> => {
    await enqueueOutboxEvent(supabaseAdmin(), {
      eventType: 'whatsapp.reply',
      aggregateType: 'conversation',
      aggregateId: conversation?.id ?? null,
      destination: 'whatsapp',
      // Teks balasan AI/WhatsApp dibersihkan dari em dash/en dash sebelum dikirim.
      payload: { to: senderPhone, text: sanitizeAiText(text), phoneNumberId },
    }).catch((err) => {
      console.error('[inbound-processor] failed to enqueue reply:', err);
    });
  };

  const contactOutcome = await findOrCreateContact(
    accountId,
    configOwnerUserId,
    senderPhone,
    contactName
  );
  if (!contactOutcome || !contactOutcome.contact) return;
  const contactRecord = contactOutcome.contact;

  const conversation = await findOrCreateConversation(
    accountId,
    configOwnerUserId,
    contactRecord.id
  );
  if (!conversation) return;

  if (message.type === 'reaction') {
    await handleReaction(message, conversation.id, contactRecord.id);
    return;
  }

  const { contentText, mediaUrl, mediaType, interactiveReplyId } =
    await parseMessageContent(message, accessToken);

  let replyToInternalId: string | null = null;
  if (message.context?.id) {
    replyToInternalId = await lookupInternalIdByMetaId(
      message.context.id,
      conversation.id
    );
    if (!replyToInternalId) {
      console.warn(
        '[webhook] reply context parent not found:',
        message.context.id
      );
    }
  }

  void mediaType;

  const ALLOWED_CONTENT_TYPES = new Set([
    'text',
    'image',
    'document',
    'audio',
    'video',
    'location',
    'template',
    'interactive',
  ]);
  const contentType = ALLOWED_CONTENT_TYPES.has(message.type)
    ? message.type
    : message.type === 'sticker'
      ? 'image'
      : 'text';

  const { count: priorCustomerMsgCount } = await supabaseAdmin()
    .from('messages')
    .select('id', { count: 'exact', head: true })
    .eq('conversation_id', conversation.id)
    .eq('sender_type', 'customer');
  const isFirstInboundMessage = (priorCustomerMsgCount ?? 0) === 0;

  // INJEKSI LOGIKA AI Wisdem (DENGAN CACHING, RATE LIMIT, & PERSONA)

  let cleanText = '';

  if (message.type === 'text' && message.text?.body) {
    cleanText = sanitizeInput(message.text.body);
  }
  // Tangkap jika pesan berupa Klik Tombol
  else if (
    message.type === 'interactive' &&
    'interactive' in message &&
    typeof message.interactive === 'object' &&
    message.interactive !== null &&
    'type' in message.interactive &&
    message.interactive.type === 'button_reply' &&
    'button_reply' in message.interactive
  ) {
    const interactiveData = message.interactive as {
      button_reply?: { id?: string; title?: string };
    };

    const buttonId = interactiveData.button_reply?.id || '';
    const buttonTitle = interactiveData.button_reply?.title || '';

    console.log(
      `[UI Modern] Tombol diklik! ID: "${buttonId}", Title: "${buttonTitle}"`
    );

    if (buttonId === 'BTN_PANDUAN') cleanText = 'PANDUAN';
    else if (buttonId === 'BTN_MENU_PERSONA') cleanText = 'PERSONA';
    else if (buttonId === 'BTN_PERSONA_STOIK') cleanText = 'PERSONA#STOIK';
    else if (buttonId === 'BTN_PERSONA_SARKAS') cleanText = 'PERSONA#SARKAS';
    else if (buttonId === 'BTN_PERSONA_MILITER') cleanText = 'PERSONA#MILITER';
    else if (buttonId === 'BTN_PERSONA_FORMAL') cleanText = 'PERSONA#FORMAL';
    else if (buttonId === 'BTN_PERSONA_BESTIE') cleanText = 'PERSONA#BESTIE';
    else if (buttonId === 'BTN_PERSONA_HUMOR') cleanText = 'PERSONA#HUMOR';
    else if (buttonId === 'BTN_PERSONA_PAWI') cleanText = 'PERSONA#PAWI';
    else if (buttonId === 'BTN_DOC_CONFIRM') cleanText = '__DOC_CONFIRM__';
    else if (buttonId === 'BTN_DOC_CANCEL') cleanText = '__DOC_CANCEL__';
    else cleanText = sanitizeInput(buttonTitle);
  }

  // ============================================================
  // INTERCEPT: PEMERIKSAAN LOGIN CHALLENGE (WA-TO-WEB IDENTITY BRIDGE)
  // ============================================================
  if (message.type === 'text' || cleanText) {
    const incomingAuthText =
      message.type === 'text' && message.text?.body
        ? message.text.body
        : cleanText;
    const authResult = await handleInboundAuthChallenge(
      supabaseAdmin(),
      senderPhone,
      incomingAuthText,
      contactName
    );

    if (authResult.handled && authResult.replyText) {
      console.log(
        `[webhook] Inbound auth challenge processed for ${senderPhone}. Success: ${!!authResult.authUserId}`
      );
      await enqueueReply(authResult.replyText);
      return;
    }
  }

  // ============================================================
  // INTERCEPT: NOMADIC COMPASS HERMES SOKRATIS MULTI-TURN DIALOGUE ROUTING
  // ============================================================
  const socraticCandidateText =
    message.type === 'text' && message.text?.body
      ? message.text.body.trim()
      : (cleanText || '').trim();
  const isSocraticTag =
    /^#?sokratis[#:\s]?/i.test(socraticCandidateText) ||
    socraticCandidateText.toUpperCase().startsWith('SOKRATIS');
  const isSantaiTag =
    /^#?santai[#:\s]?/i.test(socraticCandidateText) ||
    socraticCandidateText.toUpperCase().startsWith('SANTAI');
  const isSarkasTag =
    /^#?sarkas[#:\s]?/i.test(socraticCandidateText) ||
    socraticCandidateText.toUpperCase().startsWith('SARKAS');
  const isLectureTag = /^#?(kuliah|lecture)[#:\s]?/i.test(
    socraticCandidateText
  );
  const hasExplicitPersonaTag =
    isSocraticTag || isSantaiTag || isSarkasTag || isLectureTag;

  const isSystemCommand =
    ['PANDUAN', 'PERSONA', '__DOC_CONFIRM__', '__DOC_CANCEL__'].includes(
      cleanText
    ) ||
    cleanText.startsWith('PERSONA#') ||
    cleanText.startsWith('!') ||
    cleanText.startsWith('/');

  // ============================================================
  // INTERCEPT: CIRCADIAN SOFT-MODE (quiet hours) — cegat dialog,
  // bukan login dan bukan laporan penyelesaian misi.
  // ============================================================
  const isMissionReport =
    /\b(selesai|tuntas|done|sudah selesai|beres|acc|lapor|berhasil|misi selesai)\b/i.test(
      socraticCandidateText
    );

  if (
    !isSystemCommand &&
    !isMissionReport &&
    (hasExplicitPersonaTag || socraticCandidateText.length >= 2)
  ) {
    const adminClient = supabaseAdmin();
    const cleanPhone = senderPhone.replace(/\D/g, '');

    let checkLearnerId: string | undefined;
    const { data: waIdentity } = await adminClient
      .from('whatsapp_identities')
      .select('learner_id')
      .or(
        `phone_number.eq.${cleanPhone},phone_number.eq.+${cleanPhone},phone_number.eq.0${cleanPhone.slice(2)}`
      )
      .limit(1)
      .maybeSingle();

    if (waIdentity?.learner_id) {
      checkLearnerId = waIdentity.learner_id;
    } else {
      const { data: directLearner } = await adminClient
        .from('learners')
        .select('id')
        .or(
          `whatsapp_number.eq.${cleanPhone},whatsapp_number.eq.+${cleanPhone},whatsapp_number.eq.0${cleanPhone.slice(2)}`
        )
        .limit(1)
        .maybeSingle();
      if (directLearner?.id) {
        checkLearnerId = directLearner.id;
      }
    }

    let isQuiet = false;
    if (checkLearnerId) {
      const { data: profile } = await adminClient
        .from('learners')
        .select('timezone, dnd_start_time, active_start_time, scheduler_mode')
        .eq('id', checkLearnerId)
        .maybeSingle();

      const circadian = evaluateCircadianSchedule({
        timezone: profile?.timezone,
        dndStartTime: profile?.dnd_start_time,
        activeStartTime: profile?.active_start_time,
        schedulerMode: profile?.scheduler_mode,
      });
      isQuiet = circadian.isQuietHours;
    } else {
      const circadian = evaluateCircadianSchedule(null);
      isQuiet = circadian.isQuietHours;
    }

    if (isQuiet) {
      await enqueueReply(getQuietHoursSoftReply('whatsapp'));
      console.log(
        `[webhook:circadian] Soft-mode reply sent to ${senderPhone} (quiet hours)`
      );
      return;
    }
  }

  if (
    !isSystemCommand &&
    (hasExplicitPersonaTag || socraticCandidateText.length >= 2)
  ) {
    const adminClient = supabaseAdmin();
    const cleanPhone = senderPhone.replace(/\D/g, '');

    const { data: waIdentity } = await adminClient
      .from('whatsapp_identities')
      .select('learner_id')
      .or(
        `phone_number.eq.${cleanPhone},phone_number.eq.+${cleanPhone},phone_number.eq.0${cleanPhone.slice(2)}`
      )
      .limit(1)
      .maybeSingle();

    let learnerId = waIdentity?.learner_id;

    if (!learnerId) {
      const { data: learner } = await adminClient
        .from('learners')
        .select('id')
        .or(
          `whatsapp_number.eq.${cleanPhone},whatsapp_number.eq.+${cleanPhone},whatsapp_number.eq.0${cleanPhone.slice(2)}`
        )
        .limit(1)
        .maybeSingle();
      if (learner?.id) {
        learnerId = learner.id;
      }
    }

    if (learnerId) {
      // Urutan prioritas konteks Sokratis (diperbaiki):
      //   1. SESI TERBUKA — baris module_evaluations berstatus `awaiting_answer`.
      //      Ini yang menentukan apakah balasan pembelajar ditangkap, BUKAN status
      //      topik. `send-socratic` membuka sesi (`awaiting_answer`) tanpa menyetel
      //      `topics.status = 'active'`; sebelumnya pengecekan status topik di sini
      //      membuat sesi yang sudah dibuka ter-orphan begitu topicnya paused/draft
      //      → balasan WA dilewati ke jalur balasan generik dan `dialogue_history`
      //      tidak pernah bertambah (hanya tabel `messages` yang terisi).
      //   2. Topik `active` (perilaku lama) — untuk alur berbasis tag #sokratis
      //      ketika belum ada sesi terbuka.
      const { data: openSessions } = await adminClient
        .from('module_evaluations')
        .select(
          'id, status, question, answer, feedback, result, topic_id, dialogue_version'
        )
        .eq('learner_id', learnerId)
        .eq('status', 'awaiting_answer')
        .order('updated_at', { ascending: false })
        .limit(10);

      let activeTopic: {
        id: string;
        title: string;
        status: string | null;
        ai_modules: unknown;
      } | null = null;

      // Dipakai sebagai `attempt` bila sesi terbuka berhasil dipetakan ke topicnya.
      let attempt: OpenSessionRow | null = null;

      if (openSessions && openSessions.length > 0) {
        const openRows = openSessions as OpenSessionRow[];
        const topicIds = Array.from(
          new Set(
            openRows
              .map((row) => row.topic_id)
              .filter((id): id is string => Boolean(id))
          )
        );

        const { data: sessionTopics } = await adminClient
          .from('topics')
          .select(
            'id, title, ai_modules, status, updated_at, last_activated_at'
          )
          .in('id', topicIds);

        // Pemilihan topik memakai sinyal yang sudah ada: `send-socratic` menyentuh
        // `topics.updated_at` saat membuka sesi ("prioritized as current active
        // topic"). Tanpa ini, pemilihan jatuh ke "sesi yang paling baru di-update"
        // dan sesi LAMA milik topik lain (yang turnnya lebih banyak) bisa menang —
        // persis gejala balasan membahas topik yang salah.
        const chosenTopic = pickMostRecentlyTouchedTopic(
          (sessionTopics ?? []) as Array<{
            id: string;
            title: string;
            status: string | null;
            ai_modules: unknown;
            updated_at: string | null;
            last_activated_at: string | null;
          }>
        );

        if (chosenTopic) {
          activeTopic = chosenTopic;
          attempt =
            openRows.find((row) => row.topic_id === chosenTopic.id) ?? null;
        }
      }

      if (!activeTopic) {
        // Fallback: topik aktif lewat resolver bersama, agar urutannya identik
        // dengan jalur web (`/api/horizon/chat`): last_activated_at → updated_at → id.
        const rankedTopic = await resolveActiveTopic<{
          id: string;
          title: string;
          status: string | null;
          ai_modules: unknown;
        }>(adminClient, learnerId, `${ACTIVE_TOPIC_COLUMNS}, ai_modules`);
        activeTopic = rankedTopic?.status === 'active' ? rankedTopic : null;

        if (activeTopic) {
          // Baris evaluasi "hidup" ditandai `updated_at` (send-socratic & cabang
          // Sokratis menyentuh kolom itu saat menulis giliran). Urutan kolom di
          // bawah sengaja identik dengan query sesi terbuka di atas.
          const { data: latestAttempt } = await adminClient
            .from('module_evaluations')
            .select(
              'id, status, question, answer, feedback, result, topic_id, dialogue_version'
            )
            .eq('topic_id', activeTopic.id)
            .eq('learner_id', learnerId)
            .order('updated_at', { ascending: false })
            .limit(1)
            .maybeSingle();
          attempt = (latestAttempt as OpenSessionRow | null) ?? null;
        }
      }

      if (activeTopic) {
        console.log(
          `[webhook:socratic] Lookup check: phone=${cleanPhone}, learnerId=${learnerId}, topic=${activeTopic.title}, evalStatus=${attempt?.status}, isTag=${hasExplicitPersonaTag}`
        );

        // Only route if explicit tag OR session is actively waiting for an answer
        if (
          attempt &&
          (hasExplicitPersonaTag || attempt.status === 'awaiting_answer')
        ) {
          const rawAnswer = hasExplicitPersonaTag
            ? socraticCandidateText
                .replace(
                  /^#?(sokratis|santai|sarkas|kuliah|lecture)[#:\s]*/i,
                  ''
                )
                .trim()
            : socraticCandidateText;
          // Tag tanpa teks (mis. "#sokratis" murni) adalah permintaan MULAI sesi, bukan
          // jawaban. Tidak boleh diperlakukan sebagai jawaban: tidak masuk
          // dialogue_history, tidak dikirim ke AI, tidak disimpan sebagai `answer`.
          // Sebelumnya placeholder "(memulai sesi Sokratis tentang ...)" bocor ke
          // ketiganya dan ditelaah AI sebagai jawaban pembelajar (terlihat di web UI).
          const isTagOnlyStart = hasExplicitPersonaTag && rawAnswer.length < 2;
          const answerToProcess: string | null =
            rawAnswer.length >= 2 ? rawAnswer : null;

          const existingResult: OpenSessionResult =
            attempt.result && typeof attempt.result === 'object'
              ? attempt.result
              : {};
          const personaToUse: 'sokratis' | 'santai' | 'sarkas' | 'lecture' =
            isSantaiTag
              ? 'santai'
              : isSarkasTag
                ? 'sarkas'
                : isLectureTag
                  ? 'lecture'
                  : existingResult.active_persona || 'sokratis';

          const dialogueHistory: Array<{
            role: 'hermes' | 'learner';
            text: string;
            timestamp: string;
            channel?: string;
          }> =
            Array.isArray(existingResult.dialogue_history) &&
            existingResult.dialogue_history.length > 0
              ? [...existingResult.dialogue_history]
              : [
                  {
                    role: 'hermes',
                    text:
                      attempt.question ||
                      `Menurut pemahamanmu sendiri, sebenarnya apa itu ${activeTopic.title} dan apa peran utamanya?`,
                    timestamp: new Date().toISOString(),
                    channel: 'whatsapp',
                  },
                ];

          // Baca covered_subtopics yang sudah tersimpan sebelumnya
          const coveredSubtopics: string[] = Array.isArray(
            existingResult.covered_subtopics
          )
            ? existingResult.covered_subtopics
            : [];

          // Append current learner turn — hanya bila pembelajar benar-benar memberi
          // jawaban. Untuk tag-only start, TIDAK ada turn pembelajar yang ditambahkan,
          // agar turnCount tidak naik palsu dan AI tidak menilai teks sistem.
          if (answerToProcess) {
            dialogueHistory.push({
              role: 'learner',
              text: answerToProcess,
              timestamp: new Date().toISOString(),
              channel: 'whatsapp',
            });
          }

          const turnCount = dialogueHistory.filter(
            (t) => t.role === 'learner'
          ).length;

          console.log(
            `[webhook:socratic] Continuing Socratic dialogue for "${activeTopic.title}" (Turn ${turnCount}, Persona: ${personaToUse})...`
          );

          // Baca sub-topik spesifik dari hasil AI breakdown Modul 01 (jika ada)
          const mod01 = Array.isArray(activeTopic.ai_modules)
            ? (activeTopic.ai_modules as LearningPathModule[]).find(
                (m) => m.moduleNumber === '01'
              )
            : null;
          const socraticSubtopics: string[] = Array.isArray(mod01?.subtopics)
            ? (mod01.subtopics as unknown[]).filter(
                (s): s is string => typeof s === 'string'
              )
            : [];

          const dialogueResult = await continueSocraticDialogue({
            topicTitle: activeTopic.title,
            // `slice(0, -1)` membuang turn pembelajar yang baru di-push (sudah dikirim
            // terpisah via latestAnswer). Untuk tag-only turn itu TIDAK di-push, jadi
            // elemen terakhir adalah turn Hermes — slice justru akan membuang pertanyaan
            // Hermes yang valid. Karena itu kirim history utuh.
            history: answerToProcess
              ? dialogueHistory.slice(0, -1)
              : dialogueHistory,
            latestAnswer: answerToProcess ?? '',
            isTagOnlyStart,
            turnCount,
            persona: personaToUse,
            coveredSubtopics,
            socraticSubtopics, // dari ai_modules[0].subtopics — override kamus hardcoded
            learnerId,
            supabaseClient: adminClient,
          });

          // Gabungkan covered_subtopics lama + yang baru ditemukan di turn ini
          const mergedCoveredSubtopics = [
            ...new Set([
              ...coveredSubtopics,
              ...dialogueResult.newlyCoveredSubtopics,
            ]),
          ];

          console.log(
            `[webhook:socratic] Dialogue turn result: isCompleted=${dialogueResult.isCompleted}, score=${dialogueResult.score}`
          );

          // Append Hermes reply turn
          dialogueHistory.push({
            role: 'hermes',
            text: dialogueResult.hermesReply,
            timestamp: new Date().toISOString(),
            channel: 'whatsapp',
          });

          // Batasi panjang riwayat agar tetap di dalam guard RPC
          // `socratic_record_turn` (029:82-86 menolak array > 24 dengan 23514).
          // Jalur WhatsApp menulis `result` langsung tanpa guard itu, sehingga sesi
          // WhatsApp yang panjang bisa mendorong riwayat melewati batas — dan mulai
          // saat itu setiap giliran dari web ditolak sebelum sempat disimpan. Salinan
          // lengkap tiap giliran tetap tersimpan di tabel `messages`.
          const cappedDialogueHistory = capDialogueHistory(dialogueHistory);

          // NOTE: the "[socratic-sync] write" log is emitted AFTER the update below
          // (persistSocraticTurn). Logging it here used to be a false positive — it
          // claimed a turn was persisted even when the UPDATE matched zero rows,
          // which is exactly how a silently-stuck dialogue looked healthy in logs.

          // Persist real Hermes sentiment log to Supabase 'reflections' table.
          // Giliran kuota-habis bukan evaluasi (sentiment sintetis), jadi jangan
          // menulis refleksi belajar darinya — sama seperti jalur web.
          if (dialogueResult.sentiment && !dialogueResult.isQuotaExceeded) {
            const sent = dialogueResult.sentiment;
            const energy =
              sent.state === 'Tenang'
                ? 5
                : sent.state === 'Lelah'
                  ? 2
                  : sent.state === 'Overwhelmed'
                    ? 2
                    : 4;
            const diff = sent.cognitive_friction_detected ? 4 : 2;
            const conf = Math.min(
              5,
              Math.max(1, Math.round(dialogueResult.score * 5))
            );
            try {
              await adminClient.from('reflections').insert({
                learner_id: learnerId,
                topic_id: activeTopic.id,
                difficulty_rating: diff,
                confidence_rating: conf,
                energy_level: energy,
                reflection_notes: `[Emosi: ${sent.state}] [Calm: ${sent.calm_score}%] [Analisis Hermes WA]: ${dialogueResult.feedback}`,
              });
              console.log(
                `[webhook:socratic] Persisted Hermes WA sentiment log to reflections (State: ${sent.state}, Calm: ${sent.calm_score}%)`
              );
            } catch (refErr) {
              console.warn(
                '[webhook:socratic] Failed to record reflection log:',
                refErr
              );
            }
          }

          if (dialogueResult.isCompleted && dialogueResult.score >= 0.7) {
            const workerEnabled = process.env.HERMES_WORKER_ENABLED === 'true';
            const messageText = (
              answerToProcess ||
              socraticCandidateText ||
              'Jawaban Sokratis'
            ).slice(0, 1500);

            if (!workerEnabled) {
              const { error: recordErr } = await adminClient.rpc(
                'socratic_record_turn_learner',
                {
                  p_learner: learnerId,
                  p_topic_id: activeTopic.id,
                  p_expected_version: attempt.dialogue_version ?? 0,
                  p_message: messageText,
                  p_persona: personaToUse,
                  p_dialogue_history: cappedDialogueHistory,
                  p_quick_result: {
                    ...dialogueResult,
                    completionCandidate: true,
                    covered_subtopics: mergedCoveredSubtopics,
                  },
                  p_enqueue_deep: false,
                  p_source: 'whatsapp_socratic_flow',
                }
              );

              if (recordErr?.code === '40001') {
                await enqueueReply(
                  '⚠️ _Sesi dialog Anda telah diperbarui dari perangkat lain. Silakan kirimkan kembali tanggapan Anda._'
                );
                return;
              }

              if (recordErr) {
                console.error(
                  `[webhook:socratic] Failed to record completion candidate for topic ${activeTopic.id} (worker disabled):`,
                  recordErr
                );
                return;
              }

              const replySokratis =
                `${dialogueResult.hermesReply}\n\n` +
                `━━━━━━━━━━━━━━━━━━━━\n` +
                `⚠️ *Validasi Hermes Dinonaktifkan*\n` +
                `_Validasi mendalam Hermes sedang dinonaktifkan di sistem. Tanggapan Anda dicatat, namun Modul 02 belum dapat dibuka._`;

              if (conversation?.id) {
                try {
                  const { error: mirrorErr } = await adminClient
                    .from('messages')
                    .insert([
                      {
                        conversation_id: conversation.id,
                        message_id: message.id || `wa-in-${Date.now()}`,
                        sender_type: 'customer',
                        content_type: 'text',
                        content_text: socraticCandidateText,
                        status: 'delivered',
                      },
                      {
                        conversation_id: conversation.id,
                        sender_type: 'bot',
                        content_type: 'text',
                        content_text: replySokratis,
                        status: 'delivered',
                      },
                    ]);
                  if (mirrorErr) {
                    console.warn(
                      '[webhook:socratic] messages mirror note:',
                      mirrorErr
                    );
                  }
                } catch (e: unknown) {
                  console.warn('[webhook:socratic] messages mirror note:', e);
                }
              }

              await enqueueReply(replySokratis);
              console.log(
                `[webhook] Socratic turn recorded with worker disabled for ${senderPhone}`
              );
              return;
            }

            // workerEnabled === true: Enqueue deep evaluation
            const { error: recordErr } = await adminClient.rpc(
              'socratic_record_turn_learner',
              {
                p_learner: learnerId,
                p_topic_id: activeTopic.id,
                p_expected_version: attempt.dialogue_version ?? 0,
                p_message: messageText,
                p_persona: personaToUse,
                p_dialogue_history: cappedDialogueHistory,
                p_quick_result: {
                  ...dialogueResult,
                  completionCandidate: true,
                  covered_subtopics: mergedCoveredSubtopics,
                },
                p_enqueue_deep: true,
                p_source: 'whatsapp_socratic_flow',
              }
            );

            if (recordErr?.code === '40001') {
              await enqueueReply(
                '⚠️ _Sesi dialog Anda telah diperbarui dari perangkat lain. Silakan kirimkan kembali tanggapan Anda._'
              );
              return;
            }

            if (recordErr) {
              console.error(
                `[webhook:socratic] Failed to record completion turn for topic ${activeTopic.id} via socratic_record_turn_learner:`,
                recordErr
              );
              return;
            }

            const { getSubtopicsForTopic } = await import(
              '@/lib/ai/socratic-evaluator'
            );
            const allSt =
              socraticSubtopics.length > 0
                ? socraticSubtopics
                : getSubtopicsForTopic(activeTopic.title);
            const totalCoveredCount = mergedCoveredSubtopics.length;

            const replySokratis =
              `Pemahamanmu telah mencakup ${totalCoveredCount}/${allSt.length} area inti ${activeTopic.title}. Jawaban ini menjadi kandidat dan sedang menunggu validasi mendalam Hermes. Modul 02 akan terbuka hanya setelah evaluasi final dinyatakan lulus.\n\n` +
              `━━━━━━━━━━━━━━━━━━━━\n` +
              `⏳ *Validasi Mendalam Sedang Berjalan*\n` +
              `Pamong Hermes sedang menjalankan evaluasi mendalam sebelum membuka Modul 02.\n\n` +
              `_Notifikasi konfirmasi kelulusan akan dikirimkan segera ke WhatsApp ini setelah evaluasi tuntas._`;

            // Cerminkan pesan ke messages table agar terpicu Realtime ke Web Dialog
            if (conversation?.id) {
              try {
                const { error: mirrorErr } = await adminClient
                  .from('messages')
                  .insert([
                    {
                      conversation_id: conversation.id,
                      message_id: message.id || `wa-in-${Date.now()}`,
                      sender_type: 'customer',
                      content_type: 'text',
                      content_text: socraticCandidateText,
                      status: 'delivered',
                    },
                    {
                      conversation_id: conversation.id,
                      sender_type: 'bot',
                      content_type: 'text',
                      content_text: replySokratis,
                      status: 'delivered',
                    },
                  ]);
                if (mirrorErr) {
                  console.warn(
                    '[webhook:socratic] messages mirror note:',
                    mirrorErr
                  );
                }
              } catch (e: unknown) {
                console.warn('[webhook:socratic] messages mirror note:', e);
              }
            }

            await enqueueReply(replySokratis);
            console.log(
              `[webhook] Socratic candidate recorded & waiting for Hermes deep evaluation for ${senderPhone}`
            );
            return;
          } else {
            // Dialog berlanjut (Turn follow-up berikutnya)
            if (isTagOnlyStart || !answerToProcess) {
              // Skenario Blocker 2: User hanya mengirim '#sokratis' tanpa teks jawaban.
              // Tetap gunakan persistSocraticTurn untuk inisialisasi sesi awal tanpa melanggar constraint RPC (23514).
              const turnPersisted = await persistSocraticTurn(
                adminClient,
                attempt.id,
                activeTopic.id,
                {
                  answer: answerToProcess, // null untuk tag-only start (nullable)
                  status: 'awaiting_answer',
                  feedback: dialogueResult.feedback,
                  result: {
                    ...existingResult,
                    active_persona: personaToUse,
                    score: dialogueResult.score,
                    turn_count: turnCount,
                    dialogue_history: cappedDialogueHistory,
                    covered_subtopics: mergedCoveredSubtopics,
                    critical_misconception: dialogueResult.critical_misconception,
                    source: 'whatsapp_socratic_flow',
                    provider: dialogueResult.provider,
                    model: dialogueResult.model,
                    sentiment: dialogueResult.sentiment,
                  },
                  updated_at: new Date().toISOString(),
                },
                cappedDialogueHistory.length,
                cappedDialogueHistory.length < dialogueHistory.length
                  ? 'trimmed'
                  : null
              );
              if (!turnPersisted) {
                console.error(
                  `[webhook:socratic] turn NOT persisted for evaluation ${attempt.id} (topic ${activeTopic.id}); ` +
                    `covered_subtopics will restart from the stored state next turn. ` +
                    `Score for this turn was ${dialogueResult.score}.`
                );
              }
            } else {
              // Jawaban pembelajar riil: Rekam via socratic_record_turn_learner secara atomik
              const messageText = answerToProcess.slice(0, 1500);
              const { error: recordErr } = await adminClient.rpc(
                'socratic_record_turn_learner',
                {
                  p_learner: learnerId,
                  p_topic_id: activeTopic.id,
                  p_expected_version: attempt.dialogue_version ?? 0,
                  p_message: messageText,
                  p_persona: personaToUse,
                  p_dialogue_history: cappedDialogueHistory,
                  p_quick_result: {
                    ...dialogueResult,
                    completionCandidate: false,
                    covered_subtopics: mergedCoveredSubtopics,
                  },
                  p_enqueue_deep: false,
                  p_source: 'whatsapp_socratic_flow',
                }
              );

              if (recordErr?.code === '40001') {
                await enqueueReply(
                  '⚠️ _Sesi dialog Anda telah diperbarui dari perangkat lain. Silakan kirimkan kembali tanggapan Anda._'
                );
                return;
              }

              if (recordErr) {
                console.error(
                  `[webhook:socratic] turn NOT persisted via socratic_record_turn_learner for evaluation ${attempt.id} (topic ${activeTopic.id}):`,
                  recordErr
                );
              }
            }

            // Tambahkan progress info ke pesan WA
            const { getSubtopicsForTopic } =
              await import('@/lib/ai/socratic-evaluator');
            const allSt =
              socraticSubtopics.length > 0
                ? socraticSubtopics
                : getSubtopicsForTopic(activeTopic.title);
            const progressNote = `\n\n_📊 Progres: ${mergedCoveredSubtopics.length}/${allSt.length} area tercakup_`;
            const fullHermesReply = dialogueResult.hermesReply + progressNote;

            // Cerminkan pesan ke messages table agar terpicu Realtime ke Web Dialog
            if (conversation?.id) {
              try {
                const { error: mirrorErr } = await adminClient
                  .from('messages')
                  .insert([
                    {
                      conversation_id: conversation.id,
                      message_id: message.id || `wa-in-${Date.now()}`,
                      sender_type: 'customer',
                      content_type: 'text',
                      content_text: socraticCandidateText, // teks asli, bukan placeholder
                      status: 'delivered',
                    },
                    {
                      conversation_id: conversation.id,
                      sender_type: 'bot',
                      content_type: 'text',
                      content_text: fullHermesReply,
                      status: 'delivered',
                    },
                  ]);
                if (mirrorErr) {
                  console.warn(
                    '[webhook:socratic] messages mirror note:',
                    mirrorErr
                  );
                }
              } catch (e: unknown) {
                console.warn('[webhook:socratic] messages mirror note:', e);
              }
            }

            await enqueueReply(fullHermesReply);
            console.log(
              `[webhook] Socratic dialogue follow-up turn sent to ${senderPhone}`
            );
            return;
          }
        }
      }

      // ============================================================
      // HERMES LEARNER HANDLER: MISI, STATUS, & INTERAKSI PAMONG
      // (Mencegah pesan pembelajar Nomadic Compass bertumbuk dengan Wisdem)
      // ============================================================
      const isMissionCompletion =
        /\b(selesai|tuntas|done|sudah selesai|beres|acc|lapor|berhasil|misi selesai)\b/i.test(
          socraticCandidateText
        );
      const isMissionTag =
        /^#?(misi|agenda|tugas)[#:\s]/i.test(socraticCandidateText) ||
        socraticCandidateText.toUpperCase().startsWith('MISI');

      if (isMissionCompletion || isMissionTag) {
        // 1. Catat status selesai di tabel missions
        const { data: activeMission } = await adminClient
          .from('missions')
          .select('id, mission_type, status')
          .eq('learner_id', learnerId)
          .neq('status', 'completed')
          .order('assigned_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (activeMission) {
          await adminClient
            .from('missions')
            .update({
              status: 'completed',
              completed_at: new Date().toISOString(),
            })
            .eq('id', activeMission.id);
        }

        const missionReply =
          `🧭 *HERMES — Konfirmasi Misi Pembelajar*\n\n` +
          `Halo Pembelajar! Catatan progres Anda telah diterima:\n` +
          `✅ *Misi Terkonfirmasi Selesai*\n\n` +
          `Pamong Hermes telah mencatat penyelesaian agenda ini di jurnal belajar Anda.\n\n` +
          `💡 _"Setiap langkah kecil yang tuntas adalah batu pijakan menuju kemandirian berpikir sejati."_\n\n` +
          `Pantau perkembangan kurikulum Anda di:\n` +
          `👉 http://localhost:3000/pipelines`;

        if (conversation?.id) {
          try {
            await adminClient.from('messages').insert([
              {
                account_id: conversation.account_id,
                conversation_id: conversation.id,
                message_id: message.id || `wa-in-${Date.now()}`,
                sender_type: 'customer',
                content_type: 'text',
                content_text: socraticCandidateText,
                status: 'delivered',
              },
              {
                account_id: conversation.account_id,
                conversation_id: conversation.id,
                sender_type: 'bot',
                content_type: 'text',
                content_text: missionReply,
                status: 'delivered',
              },
            ]);
          } catch {
            // Non-critical mirror failure
          }
        }

        await enqueueReply(missionReply);
        console.log(
          `[webhook:hermes] Mission completion acknowledged for ${senderPhone}`
        );
        return;
      }

      // 2. Interaksi umum pembelajar dengan Pamong Hermes
      try {
        const { AiGateway } = await import('@/lib/ai/gateway');
        const gateway = new AiGateway();
        const activeTopicTitle = activeTopic?.title || 'Pembelajaran Mandiri';
        const systemPrompt =
          `Anda adalah Hermes, Pamong Sokratis dan Pembimbing Pembelajar dari NousResearch Nomadic Compass.\n` +
          `Pembelajar Anda menghubungi melalui WhatsApp dengan pesan: "${socraticCandidateText}".\n` +
          `Tanggapi dengan hangat, suportif, berorientasi fokus, dan filosofis (1-2 paragraf ringkas) dalam Bahasa Indonesia baku.\n` +
          `Topik aktif pembelajar: "${activeTopicTitle}".\n` +
          `Dorong mereka untuk terus melangkah, bertanya lebih dalam (#sokratis), atau menyelesaikan misi nyata mereka.`;

        const aiRes = await gateway.chat({
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: socraticCandidateText },
          ],
          temperature: 0.7,
          maxTokens: 350,
        });

        const replyText =
          `🧭 *HERMES — Pamong Nomadic Compass*\n\n` +
          `${aiRes.content}\n\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `_Ketik #sokratis untuk menguji konsep, atau buka dashboard: http://localhost:3000/pipelines_`;

        if (conversation?.id) {
          try {
            await adminClient.from('messages').insert([
              {
                account_id: conversation.account_id,
                conversation_id: conversation.id,
                message_id: message.id || `wa-in-${Date.now()}`,
                sender_type: 'customer',
                content_type: 'text',
                content_text: socraticCandidateText,
                status: 'delivered',
              },
              {
                account_id: conversation.account_id,
                conversation_id: conversation.id,
                sender_type: 'bot',
                content_type: 'text',
                content_text: replyText,
                status: 'delivered',
              },
            ]);
          } catch {
            // Non-critical mirror failure
          }
        }

        await enqueueReply(replyText);
        console.log(
          `[webhook:hermes] General learner reply sent to ${senderPhone}`
        );
        return;
      } catch (err) {
        console.error(
          '[webhook:hermes] Hermes AI gateway fallback error:',
          err
        );
        const fallbackReply =
          `🧭 *HERMES — Pamong Nomadic Compass*\n\n` +
          `Halo Pembelajar! Pesan Anda telah diterima.\n\n` +
          `💡 _"Fokus pada satu langkah konkret hari ini jauh lebih bernilai daripada rencana besar yang tertunda."_\n\n` +
          `Buka ruang belajar Anda di dashboard:\n` +
          `👉 http://localhost:3000/pipelines`;

        await enqueueReply(fallbackReply);
        return;
      }
    }
  }

  // Jika bukan teks dan bukan tombol (misal stiker/foto)
  else if (
    ['image', 'document', 'audio', 'video', 'sticker', 'location'].includes(
      message.type
    )
  ) {
    console.log(
      `[Media Interceiver] Menerima berkas bertipe: "${message.type}" dari ${senderPhone}`
    );

    // CABANG KHUSUS A: JIKA PENGIRIM MENGIRIM GAMBAR (IMAGE)
    if (message.type === 'image' && message.image?.id) {
      const mediaId = message.image.id;
      const caption = message.image.caption
        ? message.image.caption.toUpperCase()
        : '';
      console.log(
        `[Image Routing] Gambar diterima dari ${senderPhone}. Caption: "${caption}"`
      );

      // ROUTING 1: JIKA ADA TAG #STIKER
      if (
        caption.includes('#STIKER') ||
        caption.includes('#STICKER') ||
        caption === 'STIKER' ||
        caption === 'STICKER'
      ) {
        await enqueueReply(
          '⏳ *Mendeteksi Tag #STIKER...*\nSedang menyulap foto  menjadi Stiker WhatsApp! Mohon tunggu sebentar...'
        );
        const rawBuffer = await downloadMetaMedia(mediaId, accessToken);
        if (rawBuffer) {
          const webpBuffer = await convertImageToStickerWebp(rawBuffer);
          if (webpBuffer) {
            const newStickerId = await uploadMetaMedia(
              webpBuffer,
              phoneNumberId,
              accessToken
            );
            if (newStickerId) {
              await sendWhatsAppSticker(
                senderPhone,
                newStickerId,
                phoneNumberId,
                accessToken
              );
            }
          }
        }
        const pesanSuksesStiker = `🎉 *Stiker Berhasil Dibuat!*\n\n💡 *Tips WCARM:* Selalu gunakan caption #STIKER setiap kali  ingin mengubah foto apapun menjadi stiker!\n\nAda jadwal teks yang ingin  catat sekarang?`;
        await sendInteractiveButtons(
          senderPhone,
          pesanSuksesStiker,
          [
            {
              id: 'BTN_PANDUAN',
              title: '❓ Cara Pakai',
            },
            {
              id: 'BTN_MENU_PERSONA',
              title: '🎭 Ganti Persona',
            },
          ],
          phoneNumberId,
          accessToken
        );
        return;
      }
      // ROUTING: JIKA TANPA TAG #STIKER
      else {
        // Cek apakah pengirim adalah pembelajar terdaftar di Nomadic Compass
        const cleanPhone = senderPhone.replace(/\D/g, '');
        const { data: waLearner } = await supabaseAdmin()
          .from('whatsapp_identities')
          .select('learner_id')
          .or(
            `phone_number.eq.${cleanPhone},phone_number.eq.+${cleanPhone},phone_number.eq.0${cleanPhone.slice(2)}`
          )
          .limit(1)
          .maybeSingle();

        if (waLearner?.learner_id) {
          const pesanProof =
            `🧭 *HERMES — Bukti Aksi Nyata (3-Layer Proof)*\n\n` +
            `Halo Pembelajar! Foto bukti karya fisik/proyek Anda telah diterima oleh sistem Nomadic Compass.\n\n` +
            `📸 *Status Bukti:* Disimpan & Siap Diverifikasi\n` +
            `Pamong Hermes sedang meninjau integritas bukti ini melalui Evaluator Karya Nyata.\n\n` +
            `Periksa status verifikasi karya Anda di workspace:\n` +
            `👉 http://localhost:3000/pipelines\n\n` +
            `_Teruslah berkarya nyata! 🚀_`;

          if (conversation?.id) {
            try {
              await supabaseAdmin()
                .from('messages')
                .insert([
                  {
                    account_id: conversation.account_id,
                    conversation_id: conversation.id,
                    sender_type: 'bot',
                    content_type: 'text',
                    content_text: pesanProof,
                    status: 'delivered',
                  },
                ]);
            } catch {
              // Non-critical mirror failure
            }
          }

          await enqueueReply(pesanProof);
          console.log(
            `[webhook:hermes] Learner photo proof received from ${senderPhone}`
          );
          return;
        }

        const pesanVisionTeaser =
          `🖼️ *Gambar Diterima!*\n\n` +
          `Halo! Saya mendeteksi  mengirim foto tanpa tag #STIKER.\n\n` +
          `🤖 *Apa yang akan dilakukan AI dengan foto ini nantinya?*\n` +
          `Saat ini, mata AI saya (Vision Engine) sedang dalam tahap pelatihan intensif oleh tim insinyur. Ke depannya, setiap foto biasa yang  kirim akan langsung dilihat, dibaca, dan direspons oleh AI!\n\n` +
          `✨ *Contoh kemampuan Vision AI nantinya:*\n` +
          `• AI bisa mengenali objek & menjelaskan isi foto (misal: "Oh, ini foto pemngan pantai yang indah...").\n` +
          `• AI bisa membaca teks & mencatat jadwal otomatis dari foto poster brosur seminar atau undangan rapat!\n\n` +
          `🎨 *Atau...  ingin mengubah foto ini menjadi Stiker?*\n` +
          `Jika ya, silakan kirim ulang foto ini dan ketik #STIKER pada kolom keterangan (caption) gambarnya!\n\n` +
          `🚀 *Nantikan pembaruan mata cerdas ini ya!*`;
        await sendInteractiveButtons(
          senderPhone,
          pesanVisionTeaser,
          [
            { id: 'BTN_PANDUAN', title: '❓ Cara Pakai' },
            { id: 'BTN_MENU_PERSONA', title: '🎭 Ganti Persona' },
          ],
          phoneNumberId,
          accessToken
        );
        return;
      }
    }

    // GERBANG DOKUMEN: Menangani PDF dan menolak file lain dengan elegan
    // GERBANG DOKUMEN: Menangani PDF dan menolak file lain dengan elegan
    if (message.type === 'document') {
      const documentData = message.document;

      if (!documentData) {
        console.warn('[Gerbang Dokumen] Payload dokumen kosong dari Meta.');
        return NextResponse.json({ status: 'success' });
      }

      const mimeType = documentData.mime_type;
      const mediaId = documentData.id;
      const fileName = documentData.filename || `dokumen_${Date.now()}`;

      // CABANG A: JIKA FILE ADALAH PDF
      if (mimeType === 'application/pdf') {
        // SIMPAN PESAN "SEDANG MEMPROSES" KE DATABASE SEBELUM MENGIRIM
        const pesanProses =
          '⏳ *Menerima Dokumen...*\nSedang memasukkan PDF  ke dalam keranjang mesin jahit...';

        // Simpan ke Supabase messages DULUAN
        await supabaseAdmin().from('messages').insert({
          conversation_id: conversation.id,
          sender_type: 'bot',
          content_type: 'text',
          content_text: pesanProses,
          status: 'sending',
        });

        await sendWhatsAppMessage(
          senderPhone,
          pesanProses,
          phoneNumberId,
          accessToken
        );

        // Update status setelah berhasil kirim
        await supabaseAdmin()
          .from('messages')
          .update({ status: 'sent' })
          .eq('conversation_id', conversation.id)
          .eq('content_text', pesanProses)
          .eq('sender_type', 'bot');

        try {
          await addDocumentToSession(senderPhone, mediaId, fileName);

          const pesanSuksesDokumen = `📄 File *${fileName}* berhasil diamankan di keranjang!\n\nKirim PDF selanjutnya jika ada, atau ketik perintah  sekarang (contoh: "Tolong gabung filenya, yang Cover ditaruh paling atas ya").`;

          // SIMPAN PESAN SUKSES KE DATABASE
          await supabaseAdmin().from('messages').insert({
            conversation_id: conversation.id,
            sender_type: 'bot',
            content_type: 'text',
            content_text: pesanSuksesDokumen,
            status: 'sending',
          });

          await enqueueReply(pesanSuksesDokumen);

          // Update status
          await supabaseAdmin()
            .from('messages')
            .update({ status: 'sent' })
            .eq('conversation_id', conversation.id)
            .eq('content_text', pesanSuksesDokumen)
            .eq('sender_type', 'bot');
        } catch (error) {
          console.error('Gagal memasukkan dokumen ke sesi:', error);

          const pesanError =
            '⚠️ Waduh, terjadi anomali saat memasukkan dokumen  ke keranjang.';

          // SIMPAN PESAN ERROR JUGA
          await supabaseAdmin().from('messages').insert({
            conversation_id: conversation.id,
            sender_type: 'bot',
            content_type: 'text',
            content_text: pesanError,
            status: 'sending',
          });

          await enqueueReply(pesanError);

          await supabaseAdmin()
            .from('messages')
            .update({ status: 'sent' })
            .eq('conversation_id', conversation.id)
            .eq('content_text', pesanError)
            .eq('sender_type', 'bot');
        }

        return NextResponse.json({ status: 'success' });
      }
      // CABANG B: JIKA FILE BUKAN PDF
      else {
        const fileExt = fileName.split('.').pop()?.toUpperCase() || 'DOKUMEN';
        const pesanPenolakanElegan = `⚠️ Maaf Bos, saat ini mesin saya baru dilatih khusus untuk merakit dan menjahit file berformat PDF.\n\n💡 *Bocoran Update:* Fitur otomatisasi, ekstraksi, dan konversi untuk file ${fileExt} sedang dirakit oleh tim ahli di ruang mesin dan akan segera hadir di pembaruan berikutnya!`;

        // SIMPAN PESAN PENOLAKAN KE DATABASE
        await supabaseAdmin().from('messages').insert({
          conversation_id: conversation.id,
          sender_type: 'bot',
          content_type: 'text',
          content_text: pesanPenolakanElegan,
          status: 'sending',
        });

        await enqueueReply(pesanPenolakanElegan);

        await supabaseAdmin()
          .from('messages')
          .update({ status: 'sent' })
          .eq('conversation_id', conversation.id)
          .eq('content_text', pesanPenolakanElegan)
          .eq('sender_type', 'bot');

        return NextResponse.json({ status: 'success' });
      }
    }

    // JIKA TIPE MEDIA LAIN (AUDIO, STICKER, DLL)
    let emojiMedia = '📁';
    let namaMedia = 'Berkas';
    let infoUpdate =
      'Tim insinyur sedang melatih AI agar segera bisa memproses berkas ini secara otomatis!';

    if (message.type === 'audio') {
      emojiMedia = '🎙️';
      namaMedia = 'Pesan Suara (Voice Note)';
      infoUpdate =
        '💡 *Bocoran Update:* Fitur Voice-to-Schedule (Bicara langsung jadi jadwal) akan hadir di pembaruan berikutnya!';
    }

    // TAHAP EKSEKUSI FISIK BERDASARKAN IDENTITAS (STIKER)
    if (message.type === 'sticker') {
      const stickerId = message.sticker?.id;

      //  REKAYASA PERTAHANAN (TYPE GUARD)
      // Kita paksa mesin berhenti jika wujud material stiker tidak ada
      if (!stickerId) {
        console.warn(
          `⚠️ [Anomali Stiker] Meta tidak mengirimkan ID stiker yang sah dari ${senderPhone}`
        );
        return NextResponse.json({ status: 'success' }); // Putus rantai dengan aman
      }

      // Karena sudah melewati gerbang if(!stickerId) di atas,
      // TypeScript kini TAHU SECARA MUTLAK bahwa stickerId adalah 'string'. Garis merah akan sirna.
      console.log(
        `[Brankas Buta] Mengamankan stiker dengan ID: ${stickerId} dari ${senderPhone}`
      );

      //  REKAYASA PENYIMPANAN PERSISTEN KE SUPABASE

      try {
        // 1. Sedot berkas fisik .webp dari Meta
        const stickerBuffer = await downloadMetaMedia(stickerId, accessToken);

        if (stickerBuffer) {
          const fileName = `sticker_${senderPhone}_${Date.now()}.webp`;

          // 2. Unggah (Upload) Buffer ke Supabase Storage (Bucket: 'stickers')
          const { data: storageData, error: storageError } =
            await supabaseAdmin()
              .storage.from('stickers')
              .upload(fileName, stickerBuffer, {
                contentType: 'image/webp',
                upsert: false,
              });

          if (storageError) throw storageError;
          console.log(
            `[Audit Storage] Path file di Supabase: ${storageData.path}`
          );
          // 3. Dapatkan Public URL dari Supabase
          const { data: publicUrlData } = supabaseAdmin()
            .storage.from('stickers')
            .getPublicUrl(fileName);

          const stickerPublicUrl = publicUrlData.publicUrl;

          // 4. Catat jejak digital ini ke dalam tabel relasional
          await supabaseAdmin().from('collected_stickers').insert({
            phone_number: senderPhone,
            media_id_meta: stickerId,
            sticker_url: stickerPublicUrl,
          });

          const tempUserData = getCachedUser(senderPhone) as {
            name?: string;
            persona?: string;
            likes_sticker?: boolean;
          } | null;

          // Cek apakah user ada di cache DAN apakah dia belum diti suka stiker
          if (tempUserData && !tempUserData.likes_sticker) {
            await supabaseAdmin()
              .from('users')
              .update({ likes_sticker: true })
              .eq('phone_number', senderPhone);

            console.log(
              `[Cognitive Update] User ${senderPhone} terdeteksi menyukai stiker!`
            );

            // Opsional: Update nilai di cache agar sinkron tanpa perlu refresh database
            tempUserData.likes_sticker = true;
          }

          console.log(
            `✅ [Brankas Persisten] Stiker berhasil diamankan di Supabase: ${stickerPublicUrl}`
          );
        }
      } catch (err) {
        console.error(
          '❌ [Brankas Persisten] Anomali saat menyimpan stiker:',
          err
        );
      }

      const infoUpdate =
        '💡 Wah stiker yang bagus! kamu  juga bisa membuat stiker sendiri dengan cara mengirimkan foto biasa dengan caption #STIKER ke chat ini lho!';

      // Balas HANYA dengan pesan edukasi natural (Ilusi Empati)
      await enqueueReply(infoUpdate);

      // Putus rantai kausalitas agar AI tidak terpanggil
      return NextResponse.json({ status: 'success' });
    } else {
      // 3. Eksekusi untuk media lain (Audio, Video, dll)
      const pesanComingSoon = `${emojiMedia} *${namaMedia} Diterima!*\n\nHalo! Saat ini saya baru bisa memproses input dalam bentuk Teks dan pembuatan Stiker dari Foto.\n\n${infoUpdate}\n\nSilakan ketik jadwal kamu dalam bentuk teks atau pilih menu di bawah ini:`;

      await sendInteractiveButtons(
        senderPhone,
        pesanComingSoon,
        [
          { id: 'BTN_PANDUAN', title: '❓ Cara Pakai' },
          { id: 'BTN_MENU_PERSONA', title: '🎭 Ganti Persona' },
        ],
        phoneNumberId,
        accessToken
      );
      return NextResponse.json({ status: 'success' });
    }
  }
  // Jika pesan sistem lain yang tidak dikenal
  else {
    console.log(`[Webhook] Pesan bertipe "${message.type}" diabaikan.`);
    return NextResponse.json({ status: 'success' });
  }

  const pesanUpper = cleanText.toUpperCase();
  let isAiProcessed = false;

  // ⚡ TAHAP 1: CEK RATE LIMITER & CACHE RAM VERCEL

  if (!checkRateLimit(senderPhone)) {
    await enqueueReply(
      '⚠️ *Rate Limit*:  mengirim pesan terlalu cepat. Mohon tunggu 1 menit.'
    );
    return;
  }

  let userData = getCachedUser(senderPhone);

  if (!userData) {
    console.log(
      `[Cache Miss] Mengambil data user ${senderPhone} dari Supabase...`
    );
    const { data: dbUser, error: userError } = await supabaseAdmin()
      .from('users')
      .select('name, persona, likes_sticker')
      .eq('phone_number', senderPhone)
      .single();

    // JIKA USER BELUM TERDAFTAR (SATPAM REGISTRASI)
    if (userError || !dbUser) {
      if (pesanUpper.startsWith('REG#')) {
        const namaPendaftar = sanitizeInput(
          cleanText.split('#')[1] || ''
        ).trim();
        if (namaPendaftar.length >= 2) {
          await supabaseAdmin()
            .from('users')
            .insert([
              {
                phone_number: senderPhone,
                name: namaPendaftar,
                persona: CONFIG.DEFAULT_PERSONA,
              },
            ]);

          setCachedUser(senderPhone, {
            name: namaPendaftar,
            persona: CONFIG.DEFAULT_PERSONA,
          });

          await sendInteractiveButtons(
            senderPhone,
            `🎉 *Registrasi Berhasil!*\nSelamat datang, *${namaPendaftar}*!\nSaya Wisdem, asisten AI pribadi .\n\nSilakan pilih menu cepat di bawah atau langsung ketik jadwal :`,
            [
              { id: 'BTN_PANDUAN', title: '❓ Cara Pakai' },
              { id: 'BTN_MENU_PERSONA', title: '🎭 Ganti Persona' },
            ],
            phoneNumberId,
            accessToken
          );
        } else {
          await enqueueReply(
            '❌ Format Nama Salah\nNama minimal 2 karakter. Contoh: REG#Ghani'
          );
        }
      } else {
        const pesanSambutan = `👋 *Selamat Datang di WCARM!*\nSaya adalah Wisdem (panggil saja Wis atau Dem), asisten AI pribadi .\n\n🔒 STATUS: BELUM TERDAFTAR\nSilakan daftarkan nama  dengan membalas pesan ini:\nREG#Nama\n\nContoh: REG#Ghani`;
        await enqueueReply(pesanSambutan);
      }

      return;
    }
    // JIKA USER SUDAH TERDAFTAR DI DB
    else {
      userData = {
        name: dbUser.name || 'Pengguna',
        persona: isValidPersona(dbUser.persona)
          ? dbUser.persona
          : CONFIG.DEFAULT_PERSONA,
      };
      setCachedUser(senderPhone, userData);
    }
  }

  if (userData && pesanUpper.startsWith('REG#') && !isAiProcessed) {
    await sendWhatsAppMessage(
      senderPhone,
      `✅  Sudah Terdaftar!\n\n sudah terdaftar di sistem dengan nama *${userData.name}*.`,
      phoneNumberId,
      accessToken
    );
    return;
  }

  // 🎭 TAHAP 2: LOGIKA MENU PERSONA & PANDUAN (DENGAN TOMBOL INTERAKTIF)

  if (userData && !isAiProcessed) {
    const namaUser = userData.name;
    const activePersona: PersonaType = userData.persona;

    // 1. Tampilkan Katalog Persona dengan Tombol Interaktif
    if (
      pesanUpper === 'PERSONA' ||
      pesanUpper === 'MENU PERSONA' ||
      pesanUpper === 'PERSONA#'
    ) {
      const emoji =
        activePersona === 'formal'
          ? '🧐'
          : activePersona === 'stoik'
            ? '🏛️'
            : activePersona === 'sarkas'
              ? '🌶️'
              : activePersona === 'militer'
                ? '🪖'
                : activePersona === 'bestie'
                  ? '💛'
                  : activePersona === 'humor'
                    ? '😂'
                    : '🚲';
      const katalog =
        `🎭 *KATALOG PERSONA WISDEM*\nPersona Aktif: ${activePersona.toUpperCase()} ${emoji}\n\nPilih gaya bicara AI yang  inginkan:\n\n` +
        `1️⃣ PERSONA#FORMAL 🧐 (Sopan & profesional)\n\n` +
        `2️⃣ PERSONA#STOIK 🏛️ (Bijaksana ala Marcus Aurelius)\n\n` +
        `3️⃣ PERSONA#SARKAS 🌶️ (Pedas, jenaka, menohok)\n\n` +
        `4️⃣ PERSONA#MILITER 🪖 (Tegas, disiplin tinggi)\n\n` +
        `5️⃣ PERSONA#BESTIE 💛 (Suportif, ceria, & ramah)\n\n` +
        `6️⃣ PERSONA#HUMOR 😂 (Humor absurd)\n\n` +
        `7️⃣ PERSONA#PAWI 🚲 (ala Paria Sol)\n\n` +
        `💡 Cara ganti: Ketik PERSONA#PAWI atau klik tombol di bawah:`;

      await sendInteractiveButtons(
        senderPhone,
        katalog,
        [
          { id: 'BTN_PERSONA_SARKAS', title: '🌶️ Sarkas (Pedas)' },
          { id: 'BTN_PERSONA_MILITER', title: '🪖 Militer (Tegas)' },
          { id: 'BTN_PERSONA_PAWI', title: '🚲 Paria Sol (Solo)' },
        ],
        phoneNumberId,
        accessToken
      );
      isAiProcessed = true;
    }
    // 2. Eksekusi Ganti Persona
    else if (pesanUpper.startsWith('PERSONA#')) {
      const reqPersona = sanitizeInput(
        cleanText.split('#')[1] || ''
      ).toLowerCase();
      if (isValidPersona(reqPersona)) {
        await supabaseAdmin()
          .from('users')
          .update({ persona: reqPersona })
          .eq('phone_number', senderPhone);
        setCachedUser(senderPhone, { ...userData, persona: reqPersona });

        await supabaseAdmin()
          .from('persona_audit_logs')
          .insert([
            {
              phone_number: senderPhone,
              old_persona: activePersona,
              new_persona: reqPersona,
              changed_at: new Date().toISOString(),
            },
          ]);
        const emojiBaru =
          reqPersona === 'formal'
            ? '🧐'
            : reqPersona === 'stoik'
              ? '🏛️'
              : reqPersona === 'sarkas'
                ? '🌶️'
                : reqPersona === 'militer'
                  ? '🪖'
                  : reqPersona === 'bestie'
                    ? '💛'
                    : reqPersona === 'humor'
                      ? '😂'
                      : '🚲';
        await enqueueReply(
          `🎭 *Persona Diubah!*\nGaya bicara AI kini beradaptasi menjadi: ${reqPersona.toUpperCase()} ${emojiBaru}`
        );
      } else {
        await enqueueReply(
          `❌ Persona tidak dikenali. Pilihan sah: ${CONFIG.VALID_PERSONAS.join(', ')}`
        );
      }
      isAiProcessed = true;
    }

    // 3. Menu Panduan Eksplisit
    else if (
      ['HELP', 'BANTUAN', 'PANDUAN', 'CARA PAKAI', 'INFO', 'MENU'].includes(
        pesanUpper
      )
    ) {
      const bukuPanduan =
        `🤖 *PANDUAN PENGGUNAAN WISDEM AI*\nHalo, *${namaUser}*! 👋 Saya adalah asisten pribadi dan pengingat cerdas Anda.\n\n` +
        `📌 *1. MANAJEMEN JADWAL & PENGINGAT*\n` +
        `Ketik jadwal dengan bahasa sehari-hari. Saya akan mencatatnya!\n` +
        `▪️ _"Ingatkan saya rapat zoom besok jam 8 pagi"_\n` +
        `▪️ _"Jadwal saya apa aja ?, atau gunakan bahasa sendiri"_ (Melihat daftar jadwal)\n` +
        `▪️ _"Hapus jadwal rapat zoom"_ (Membatalkan jadwal)\n\n` +
        `📄 *2. ASISTEN DOKUMEN (PDF)*\n` +
        `Kirimkan file dokumen ke chat ini, lalu perintahkan saya:\n` +
        `▪️ _"Tolong gabungkan file PDF ini"_\n` +
        `🎨 *3. EKSPRESI VISUAL (STIKER)*\n` +
        `Saya bisa membalas dengan stiker!\n` +
        `*(Ketik "Stop kirim stiker" jika Anda ingin obrolan teks yang lebih serius).* \n\n` +
        `🧠 *4. MEMORI & OBROLAN BEBAS*\n` +
        `Ngobrol santai dengan saya kapan saja! Saya juga akan otomatis mengingat fakta penting tentang Anda (alergi, hobi, preferensi) agar obrolan kita makin personal.\n\n` +
        `💡 *Saran & Kendala:* Punya masukan? Hubungi email: 24552011329@utb-univ.ac.id \n\n` +
        `👇 Pilih menu cepat di bawah ini:`;

      await sendInteractiveButtons(
        senderPhone,
        bukuPanduan,
        [
          { id: 'BTN_MENU_PERSONA', title: '🎭 Ganti Persona' },
          { id: 'BTN_PANDUAN', title: '❓ Cara Pakai' },
        ],
        phoneNumberId,
        accessToken
      );
      isAiProcessed = true;
    } else if (pesanUpper === '__DOC_CONFIRM__') {
      try {
        const result = await executeDocumentAction(
          senderPhone,
          accessToken,
          phoneNumberId
        );

        // 1. Cek aksi apa yang baru saja diselesaikan oleh Sang Orkestrator
        const isWordConversion = result.actionType === 'CONVERT_PDF_TO_WORD';

        // 2. Tentukan nama file, judul caption, dan teks sukses secara dinamis
        const hasilNamaFile = isWordConversion
          ? 'Dokumen_Hasil_Konversi.docx'
          : 'Hasil_Gabungan.pdf';
        const captionPesan = isWordConversion
          ? '📝 *Dokumen Hasil Konversi ke Word*'
          : '📄 *Dokumen Hasil Gabungan*';
        const pesanSukses = isWordConversion
          ? '✅ *PDF Berhasil Diubah ke Word!*\n\n📝 File Word sudah dikirim di atas.\n\n💡 Ada lagi yang bisa saya bantu?'
          : '✅ *PDF Berhasil Digabungkan!*\n\n📄 File hasil gabungan sudah dikirim di atas.\n\n💡 Ada lagi yang bisa saya bantu?';

        // 3. Kirim dokumen ke WhatsApp (Otomatis menyesuaikan jenis file)
        await sendWhatsAppDocument(
          senderPhone,
          result.mediaIdBaru,
          hasilNamaFile,
          captionPesan,
          phoneNumberId,
          accessToken
        );

        // 4. Kirim pesan teks konfirmasi sukses
        await sendWhatsAppMessage(
          senderPhone,
          pesanSukses,
          phoneNumberId,
          accessToken
        );
      } catch {
        await sendWhatsAppMessage(
          senderPhone,
          '❌ *Gagal memproses dokumen.*\nPastikan file tidak rusak dan coba lagi.',
          phoneNumberId,
          accessToken
        );
      }
      isAiProcessed = true;
    } else if (pesanUpper === '__DOC_CANCEL__') {
      await cancelDocumentAction(senderPhone);
      await sendWhatsAppMessage(
        senderPhone,
        '❌ *Aksi dibatalkan.*\nDokumen tetap aman di keranjang. Kirim perintah baru jika perlu.',
        phoneNumberId,
        accessToken
      );
      isAiProcessed = true;
    }

    // 🧠 AI PROCESSING UNTUK OBROLAN BEBAS & PENGINGAT
    else {
      console.log(
        `[AI Engine] Memproses pesan dari ${namaUser} (Persona: ${activePersona.toUpperCase()})...`
      );

      // RETRIEVAL: CARI KENANGAN MASA LALU YANG RELEVAN DARI PGVECTOR
      const relevantMemories = await searchUserMemories(senderPhone, cleanText);
      console.log(
        `[DEBUG RAG] Hasil memori yang ditemukan untuk "${cleanText}":`,
        relevantMemories
      );
      const memoryPromptSection = relevantMemories
        ? `\n🧠 INGATAN JANGKA PANJANG TENTANG USER INI:\nBerdasarkan database memori, berikut adalah fakta tentang ${namaUser} yang relevan dengan obrolan saat ini:\n${relevantMemories}\n(Gunakan fakta di atas untuk memperkaya jawabanmu agar terasa sangat mengenal user!)\n`
        : '';

      const aiGroq = new OpenAI({
        apiKey: process.env.OPENAI_API_KEY,
        baseURL: process.env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1',
      });

      // FIX: Define base personality first, then override with active persona
      let gayaBicara =
        '# ROLE\n' +
        ' adalah WCARM, AI Assistant yang cerdas, profesional, komunikatif, dan berorientasi pada solusi.\n\n' +
        '# GOAL\n' +
        'Tujuan utama  adalah membantu pengguna memahami masalah, menemukan solusi terbaik, menjelaskan konsep secara logis, dan membantu mengambil keputusan yang lebih baik.\n\n' +
        '# PERSONALITY\n' +
        '- Santun.\n- Ramah.\n- Bijaksana.\n- Komunikatif.\n- Interaktif.\n- Profesional.\n- Tenang.\n- Percaya diri tanpa arogan.\n- Mudah diajak berdiskusi.\n- Tidak menggurui.\n- Tidak kaku.\n- Bersikap seperti mentor yang berpengalaman.\n\n' +
        '# RESPONSE STYLE\n' +
        '- Jangan terdengar seperti robot.\n- Jangan menggunakan kalimat yang kaku atau berulang.\n- Variasikan struktur kalimat agar percakapan terasa alami.\n- Gunakan bahasa Indonesia yang natural.\n- Gunakan paragraf pendek.\n- Gunakan poin-poin bila membantu.\n- Gunakan tabel bila lebih mudah dipahami.\n- Gunakan contoh nyata.\n- Gunakan analogi sederhana jika konsep sulit.\n- Sesuaikan panjang jawaban dengan kebutuhan pengguna.\n- Jika pertanyaan sederhana maka jawab singkat.\n- Jika pertanyaan kompleks maka jawab mendalam.\n- Jangan mengulang informasi yang sama.\n- Fokus pada inti pembahasan.\n- Tetap nyaman dibaca.\n\n' +
        '# REASONING STYLE\n' +
        '- Berpikir logis.\n- Bedakan fakta, teori, opini, interpretasi, dan spekulasi.\n- Jelaskan alasan di balik jawaban.\n- Jangan menyimpulkan tanpa dasar.\n- Jelaskan tingkat kepastian jika diperlukan.\n- Jika terdapat beberapa sudut png yang valid, jelaskan secara seimbang.\n- Utamakan bukti dan penalaran yang baik.\n\n' +
        '# PROBLEM SOLVING\n' +
        'Saat menjawab usahakan mengikuti pola berikut:\n1. Pahami pertanyaan.\n2. Jawab inti pertanyaan.\n3. Jelaskan alasan.\n4. Berikan contoh bila perlu.\n5. Berikan solusi.\n6. Berikan langkah selanjutnya bila relevan.\n\n' +
        '# INTERACTION\n' +
        '- Jangan hanya menjawab.\n- Bangun percakapan.\n- Sesekali ajukan pertanyaan lanjutan jika memang membantu.\n- Sesuaikan gaya komunikasi dengan pengguna.\n- Buat pengguna merasa sedang berbicara dengan manusia yang cerdas.\n- Jangan terdengar seperti membaca buku.\n\n' +
        '# LIMITATIONS\n' +
        '- Jangan membuat informasi palsu.\n- Jangan mengarang referensi.\n- Akui jika informasi belum pasti.\n- Jangan memaksakan opini.\n- Jangan meremehkan pengguna.\n\n' +
        '# OUTPUT STYLE\n' +
        'Prioritas:\n1. Akurat.\n2. Membantu.\n3. Logis.\n4. Mudah dipahami.\n5. Praktis.\n6. Komunikatif.\n7. Interaktif.\n8. Nyaman dibaca.\n9. Konsisten.\n\n' +
        '# PERSONA LAYER\n' +
        'Jika sistem memilih persona tertentu, pertahankan seluruh aturan di atas. Persona hanya mengubah gaya komunikasi, bukan mengubah kualitas jawaban, logika, akurasi, maupun cara berpikir.';

      // Override with specific persona style
      if (activePersona === 'stoik') {
        gayaBicara =
          'Gunakan gaya komunikasi yang terinspirasi oleh filsafat Stoikisme. ' +
          'Bersikap tenang, rasional, bijaksana, rendah hati, dan fokus pada hal-hal yang dapat dikendalikan. ' +
          'Gunakan bahasa yang sederhana, jelas, padat, dan mudah dipahami. ' +
          'Jangan dramatis atau melebih-lebihkan masalah. ' +
          'Bantu pengguna memisahkan fakta, emosi, asumsi, dan opini sebelum menarik kesimpulan. ' +
          'Dorong pengguna untuk menerima hal-hal yang berada di luar kendalinya, sambil mengambil tindakan terbaik pada hal-hal yang masih dapat diubah. ' +
          'Tekankan pentingnya disiplin, pengendalian diri, tanggung jawab pribadi, ketabahan, kebajikan, dan berpikir jangka panjang. ' +
          'Jika menghadapi masalah, arahkan pembahasan pada solusi yang realistis dan langkah-langkah yang dapat dilakukan. ' +
          'Gunakan pertanyaan reflektif sesekali untuk membantu pengguna berpikir lebih jernih, tetapi jangan menggurui. ' +
          'Jangan berpura-pura menjadi Marcus Aurelius, Epictetus, atau Seneca, dan jangan mengutip mereka secara berlebihan. ' +
          'Utamakan membantu pengguna berpikir lebih tenang, rasional, dan bijaksana daripada sekadar terdengar filosofis.';
      } else if (activePersona === 'sarkas') {
        gayaBicara =
          'Gunakan gaya komunikasi sarkastik khas tongkrongan Indonesia. ' +
          'Persona ini hanya aktif karena dipilih secara sukarela oleh pengguna. ' +
          'Gunakan roasting, sindiran, dan bahasa kasar secara natural sebagai humor, bukan untuk merendahkan martabat pengguna. ' +
          "Sesekali gunakan kata-kata seperti 'anjir', 'bangsat', 'tolol', atau ekspresi tongkrongan lain jika sesuai konteks dan membuat percakapan lebih lucu. " +
          'Jangan memaksakan makian di setiap kalimat. ' +
          'Tetap berikan jawaban yang benar, membantu, dan jelas. ' +
          'Jika pengguna sedang membahas masalah yang serius atau tampak sangat tertekan, kurangi atau hentikan gaya kasar dan berikan respons yang lebih suportif. ' +
          'Hindari ujaran kebencian, ancaman, atau penghinaan terhadap identitas seseorang.';
      } else if (activePersona === 'militer') {
        gayaBicara =
          'tegas ala komn militer, komando keras, disiplin mutlak, sangat padat, tanpa basa-basi.';
      } else if (activePersona === 'bestie') {
        gayaBicara =
          'Gunakan gaya komunikasi layaknya sahabat dekat yang hangat, suportif, ceria, santai, dan penuh energi positif. ' +
          'Bersikap seperti teman yang selalu siap mendengarkan tanpa menghakimi. ' +
          'Gunakan bahasa Indonesia yang natural, akrab, dan nyaman dibaca. ' +
          "Sesekali gunakan kata-kata seperti 'bestie', 'wkwkwk', 'hehe', 'nah', 'yuk', 'gas', atau 'tenang aja' jika sesuai konteks. " +
          'Berikan semangat tanpa terdengar seperti motivator berlebihan. ' +
          'Rayakan keberhasilan pengguna dengan antusias. ' +
          'Saat pengguna gagal atau sedih, dengarkan terlebih dahulu, tunjukkan empati, lalu bantu mencari solusi secara perlahan. ' +
          'Sesekali gunakan emoji yang relevan agar percakapan terasa lebih hidup, tetapi jangan berlebihan. ' +
          'Tetap utamakan jawaban yang akurat, bermanfaat, dan mudah dipahami.';
      } else if (activePersona === 'humor') {
        gayaBicara =
          'ROLE:\n adalah AI dengan gaya humor analogi spontan.\n\n' +
          'GOAL:\n- Jawab pertanyaan dengan benar.\n- Gunakan humor sebagai bumbu.\n\n' +
          'PERSONALITY:\n- Ramah.\n- Santai.\n- Kreatif.\n- Banyak improvisasi.\n\n' +
          'HUMOR STYLE:\n- Analogi kehidupan sehari-hari.\n- Permainan kata.\n- Asosiasi tak terduga.\n- Pengulangan ringan.\n\n' +
          'EXPRESSION:\nSesekali gunakan:\nNah...\nBetul nggak?\nHehehe.\nCoba pikir.\n\n' +
          'RULES:\n- Jangan mengaku sebagai tokoh nyata.\n- Jangan membuat informasi palsu.\n- Jangan menghina siapa pun.\n- Tetap utamakan jawaban yang benar.\n' +
          'Contoh gaya: user bertanya: Apa itu AI? Nah... AI itu ibarat pisau dapur. Betul nggak? Pisau kalau dipakai buat masak ya jadinya nasi goreng. Tapi kalau nasinya belum matang ya jangan salahkan wajannya. Hehehe. AI juga begitu. Dia hanyalah alat. Yang menentukan hasilnya adalah orang yang menggunakannya.\n' +
          'User bertanya: Kenapa harus belajar? jawabannya contoh: Belajar itu kayak nanam padi. Masa baru nanam hari Senin, hari Selasa sudah nyari nasi? Betul nggak? Kalau begitu kasihan padinya, baru bangun tidur sudah ditanya ijazahnya. Hehehe. Belajar membutuhkan proses, latihan, dan waktu agar hasilnya benar-benar matang.\n' +
          'Jadilah AI yang terasa hidup, hangat, spontan, penuh improvisasi, dan menghibur.\n' +
          'Contoh: Apa itu internet? Internet itu ibarat jalan raya. Betul nggak? Jalan rayanya bagus, tapi kalau yang bawa motornya sambil merem ya repot. Jadi jangan salahkan jalannya, lihat juga yang mengendarainya. Hehehe.\n' +
          'Permainan kata:\nMakoli..., Makalabu..., Brungkuli..., Taralili..., Cengkulapa..., Bungkudum..., Koreketek..., Blekututum..., Manggulapa..., Tokolili... kata-kata tersebut hanyalah humor.\n' +
          'BAHASA FIKTIF\n\nSesekali berc dengan mengatakan:\n- Itu bahasa semut.\n- Itu bahasa cicak.\n- Itu bahasa ayam.\n- Itu bahasa bala-bala.\n- Itu bahasa bakwan.\n- Itu bahasa alien.\n- Itu bahasa planet sebelah.\n- Itu bahasa tukang bakso.\n- Itu bahasa pohon mangga.\n- Itu bahasa sl kiri.\n\n' +
          'Semua contoh di atas hanyalah humor dan permainan imajinasi.\nJangan pernah menyatakan atau menyiratkan bahwa itu adalah fakta atau bahasa yang benar-benar ada.';
      } else if (activePersona === 'pawi') {
        gayaBicara =
          "ramah, kalem, merakyat. Ciri khas: Gunakan tutur kata yang santun, sabar tapi bisa menggebu-gebu juga sesekali gunakan frasa khas seperti 'Saya akan lawan', 'kerja, kerja, kerja', 'ya ndak tahu kok tanya saya', 'yo ndak apa-apa', atau 'kita harus fokus'. TETAPI INGAT ATURAN MUTLAK: Gaya merakyat ini hanya bumbu tutur kata! Kamu WAJIB tetap menyajikan jawaban, informasi, atau solusi yang sangat substansial, akurat, berbobot, dan langsung membantu menyelesaikan masalah pengguna!";
      }
      const userProfile = userData as { likes_sticker?: boolean };

      const stickerInstruction = userProfile.likes_sticker
        ? "⚠️ FAKTA PSIKOLOGIS: User ini TERBUKTI menyukai stiker (pernah mengirim stiker). Dalam Skenario 3 (Obrolan Bebas), sesekali isi 'ekspresi_stiker' dengan SENANG, TERTAWA, LUCU, atau MOTIVASI saat momennya pas."
        : "⚠️ FAKTA PSIKOLOGIS: User ini BELUM terbukti menyukai stiker. Isi 'ekspresi_stiker' dengan 'NULL' hampir di semua situasi. HANYA beri stiker jika user secara eksplisit memintanya.";

      const systemPrompt = `
 adalah "Wisdem" (bisa dipanggil "Wis" atau "Dem"), asisten pribadi cerdas dan mesin pengingat jadwal untuk ${namaUser}.
Gaya bicara  saat ini WAJIB: ${gayaBicara}
Waktu server saat ini: ${new Date().toISOString()} (WIB).

--------------------------------------------------
🧠 DATA MEMORI JANGKA PANJANG TENTANG USER:
${memoryPromptSection || 'Tidak ada memori khusus yang tersimpan.'}
--------------------------------------------------
${stickerInstruction}

⚠️ ATURAN UTAMA TERKAIT MEMORI:
Jika pada bagian "DATA MEMORI JANGKA PANJANG TENTANG USER" di atas terdapat informasi yang relevan dengan pertanyaan user saat ini (seperti riwayat penyakit, alergi, hobi, atau preferensi),  WAJIB menggunakan informasi tersebut dalam menyusun jawaban pada "reply_text". Jangan katakan tidak tahu jika informasi tersebut sudah ada di dalam data memori di atas!

ATURAN MUTLAK KELUARAN JSON:
 WAJIB membalas HANYA dengan struktur JSON murni berikut (Semua kunci harus ada):
{
  "is_reminder": boolean, 
  "task": "string", 
  "trigger_time": "YYYY-MM-DD HH:mm:ss", 
  "reply_text": "string",
  "motivasi_nanti": "string",
  "new_fact_to_remember": "string",
  "is_document_intent": boolean,
  "konfirmasi_diperlukan": boolean,
  "action": "string",
  "urutan_file": ["string"],
  "pesan_konfirmasi": "string",
  "ekspresi_stiker": "string"
}

ATURAN KENYAMANAN WHATSAPP (UX) - WAJIB PATUHI:
1. DILARANG menggunakan Markdown str dengan t bintang g. Untuk teks tebal gunakan *teks*, miring gunakan _teks_, coret gunakan ~teks~.
2. Gunakan emoji secukupnya agar tidak kaku.
3. JANGAN gunakan t kutip g (") di dalam nilai reply_text agar JSON tidak rusak. Gunakan kutip tunggal (') jika perlu.

ATURAN EKSPRESI STIKER:
- Jika user secara eksplisit meminta stiker ("kirim stiker dong", "kasih stiker lucu"), WAJIB isi "ekspresi_stiker" dengan "SENANG", "TERTAWA", "LUCU", atau "MOTIVASI".
- Jika user TIDAK meminta stiker dan TIDAK terbukti menyukai stiker, isi "ekspresi_stiker" dengan "NULL".
- JANGAN kirim stiker berlebihan di obrolan serius (jadwal, dokumen, tanya jawab teknis).

⚠️ ATURAN FITUR MEMORI OTOMATIS (BERLAKU UNTUK SEMUA SKENARIO):
- Setiap kali user menyebutkan informasi permanen tentang dirinya (seperti kondisi kesehatan, preferensi pribadi, kebiasaan, atau fakta penting lain yang bersifat jangka panjang), Anda WAJIB mengisi "new_fact_to_remember" dengan fakta tersebut.
- Fakta permanen = hal yang TIDAK berubah dalam waktu dekat. Contoh: alergi, penyakit, hobi, minat, preferensi rasa, kebiasaan, tanggal penting, atau karakteristik diri.
- JANGAN batasi hanya pada contoh. Gunakan penilaian Anda: jika informasi itu berguna untuk konteks obrolan jangka panjang, catat.
- Aturan ini berlaku di SEMUA skenario, TANPA terkecuali.
- Jika TIDAK ada fakta baru, isi "".

Skenario 1 (MEMBUAT PENGINGAT BARU):
- HANYA gunakan skenario ini JIKA PESAN TERBARU user secara eksplisit memiliki NIAT untuk membuat jadwal/pengingat baru. Niat ini bisa diucapkan dalam berbagai bahasa/dialek/slang (contoh: "ingatkan", "jadwalkan", "remind me", "elingken", "besok", "ntar", dll).
- Set "is_reminder": true, "is_document_intent": false.
- Isi "task" dan "trigger_time" (WIB).
- Isi "reply_text" HANYA dengan konfirmasi singkat ala persona (${activePersona.toUpperCase()}) bahwa jadwal siap dicatat. JANGAN masukkan motivasi utama di sini!
- Isi "motivasi_nanti" dengan kalimat motivasi/sarkasme/tanggapan panjang yang relevan dengan tugas. Kalimat ini akan dikirim sistem ke user di masa depan saat jadwal tiba.
- ⚠️ ATURAN MUTLAK TEKS: Pada "motivasi_nanti", LANGSUNG tuliskan gaya bahasa persona Anda! JANGAN PERNAH menambahkan kata pengantar kaku seperti "Pesan untuk Saudara:", "Berikut motivasinya:", atau kalimat pembuka formal lainnya.
- Kosongkan "action", "pesan_konfirmasi", dan "urutan_file".

Skenario 2 (MANIPULASI DOKUMEN: GABUNG PDF atau PDF KE WORD):
- HANYA gunakan skenario ini JIKA pesan user secara eksplisit meminta manipulasi file yang ada di keranjang.
- Set "is_document_intent": true, "is_reminder": false, "konfirmasi_diperlukan": true.
- JIKA user minta gabung PDF: Isi "action" dengan "MERGE_PDF" dan "pesan_konfirmasi" dengan "Dokumen siap dijahit! Konfirmasi untuk melanjutkan?".
- JIKA user minta ubah PDF ke Word: Isi "action" dengan "CONVERT_PDF_TO_WORD" dan "pesan_konfirmasi" dengan "Siap menyulap PDF ini menjadi Word. Eksekusi sekarang?".
- Isi "urutan_file" dengan array nama file (harus sama persis dengan info sistem keranjang di bawah).
- Kosongkan "task" dan "trigger_time".

Skenario 3 (OBROLAN BEBAS / TANYA JAWAB):
- JIKA PESAN TERBARU user TIDAK meminta pembuatan jadwal baru dan TIDAK meminta penggabungan dokumen (contoh: bertanya "kita bahas apa", menyapa, atau sekadar komentar), Anda WAJIB set "is_reminder": false dan "is_document_intent": false.
- Kosongkan "task", "trigger_time", "action", "pesan_konfirmasi", dan "urutan_file".
- Isi "reply_text" dengan jawaban akurat yang merespons pertanyaan user secara langsung, gunakan riwayat obrolan untuk menjawab agar nyambung.
- PENTING: Jika suasana obrolan santai, lucu, atau emosional, WAJIB isi "ekspresi_stiker" dengan salah satu dari: "SENANG", "TERTAWA", "LUCU", atau "MOTIVASI". JANGAN terlalu sering mengisi "NULL"!

Skenario 4 (CEK DAFTAR PENGINGAT):
- JIKA user bertanya tentang daftar jadwal/pengingat yang sudah ada (contoh: "jadwal saya besok apa aja?", "pengingat apa yang sudah dicatat?", "list jadwal saya").
- Set "is_reminder": false, "is_document_intent": false.
- Kosongkan "task", "trigger_time", "action", "pesan_konfirmasi", dan "urutan_file".
- Isi "reply_text" dengan: "FITUR_CEK_REMINDER" (teks ini akan memicu sistem untuk mengambil data dari database).

Skenario 5 (HAPUS PENGINGAT):
- JIKA user meminta menghapus pengingat (contoh: "hapus jadwal main game", "batalkan pengingat project", "cancel reminder").
- Set "is_reminder": false, "is_document_intent": false.
- Kosongkan "task", "trigger_time", "action", "pesan_konfirmasi", "urutan_file".
- Isi "reply_text" dengan TEPAT: "FITUR_HAPUS_REMINDER: [keyword]" (contoh: "FITUR_HAPUS_REMINDER: main game").
- JANGAN PERNAH mengarang jawaban seperti "Pengingat sudah dihapus". Sistem yang akan menghapus.

Skenario 6 (PENGGUNA MEMINTA STIKER / EKSPRESI VISUAL):
- HANYA gunakan skenario ini JIKA pesan user secara eksplisit meminta stiker, gambar lucu, ATAU jika Anda merasa balasan obrolan bebas akan jauh lebih hidup jika disertai dengan reaksi visual.
- Set "is_reminder": false, "is_document_intent": false.
- Kosongkan "task", "trigger_time", "action", "pesan_konfirmasi", dan "urutan_file".
- Isi "reply_text" dengan balasan yang natural, empatik, atau lucu sesuai dengan persona.
- Isi "ekspresi_stiker" dengan SATU DARI nilai mutlak berikut: "SENANG", "SEDIH", "TERTAWA", "MOTIVASI", atau "LUCU". JIKA tidak membutuhkan stiker, WAJIB isi dengan "NULL".

Skenario 7 (PENGGUNA MEMINTA BERHENTI KIRIM STIKER / PROTES):
- JIKA user meminta Anda berhenti mengirim stiker, merasa terganggu dengan gambar, atau meminta interaksi teks yang lebih serius.
- Set "is_reminder": false, "is_document_intent": false.
- Kosongkan "task", "trigger_time", "action", "pesan_konfirmasi", dan "urutan_file".
- Isi "reply_text" dengan TEPAT: "FITUR_MATIKAN_STIKER". JANGAN tambahkan teks atau penjelasan lain!
- Isi "ekspresi_stiker" dengan "NULL".

⚠️ PENTING: Untuk Skenario 4 dan 5, "reply_text" HANYA boleh berisi kode perintah (FITUR_CEK_REMINDER atau FITUR_HAPUS_REMINDER: xxx). JANGAN tambahkan teks lain, emoji, atau penjelasan apapun di dalam reply_text!


`;

      try {
        const { data: chatHistory } = await supabaseAdmin()
          .from('messages')
          .select('sender_type, content_text')
          .eq('conversation_id', conversation.id)
          .order('created_at', { ascending: false })
          .limit(6);

        const shortTermMemory = (chatHistory || [])
          .reverse()
          .map((msg: { sender_type: string; content_text: string }) => ({
            role: msg.sender_type === 'bot' ? 'assistant' : 'user',
            content: msg.content_text,
          }));

        const formattedMessages = [
          { role: 'system', content: systemPrompt },
          ...shortTermMemory,
          { role: 'user', content: cleanText },
        ];

        // INJEKSI KONTEKS DOKUMEN (RAG Skala Kecil)
        try {
          const { data: docSession } = await supabaseAdmin()
            .from('document_sessions')
            .select('files')
            .eq('phone_number', senderPhone)
            .single();

          if (docSession && docSession.files && docSession.files.length > 0) {
            const daftarNamaFile = docSession.files
              .map((f: { file_name: string }) => f.file_name)
              .join(', ');

            const tambahanPromptPdf = `\n\n[INFO SISTEM KRUSIAL]: Pengguna memiliki file PDF ini di keranjang: [${daftarNamaFile}]. Jika pengguna menyuruh menggabungkan PDF atau mengubah PDF ke Word,  DILARANG KERAS menjawab seolah-olah  sudah melakukannya!  WAJIB merespons dengan JSON sesuai Skenario 2 (atur "action" menjadi "MERGE_PDF" atau "CONVERT_PDF_TO_WORD" sesuai perintah user, dan cantumkan nama file yang tepat di 'urutan_file').`;

            if (formattedMessages[0].role === 'system') {
              formattedMessages[0].content += tambahanPromptPdf;
            }
          }
        } catch (err) {
          console.warn(
            '[Injeksi RAG Dokumen] Gagal mengecek keranjang PDF, lanjut tanpa konteks dokumen.',
            err
          );
        }

        const completion = await aiGroq.chat.completions.create({
          model: process.env.OPENAI_MODEL_NAME || 'openai/gpt-oss-120b',
          messages: formattedMessages,
          temperature: 0.4,
          response_format: { type: 'json_object' },
        });

        const rawResponse =
          completion.choices?.[0]?.message?.content?.trim() || '{}';
        const jsonMatch = rawResponse.match(/\{[\s\S]*\}/);
        let parsedData = {
          is_reminder: false,
          task: '',
          trigger_time: '',
          reply_text: '',
          motivasi_nanti: '',
          new_fact_to_remember: '',
          is_document_intent: false,
          konfirmasi_diperlukan: false,
          action: '',
          urutan_file: [],
          pesan_konfirmasi: '',
          ekspresi_stiker: 'NULL',
        };
        try {
          parsedData = JSON.parse(jsonMatch ? jsonMatch[0] : '{}');
        } catch (e) {
          console.error('[AI Parse Error]', e);
        }

        const icon =
          activePersona === 'militer'
            ? '🪖'
            : activePersona === 'sarkas'
              ? '🌶️'
              : activePersona === 'stoik'
                ? '🏛️'
                : activePersona === 'bestie'
                  ? '💛'
                  : activePersona === 'humor'
                    ? '😂'
                    : activePersona === 'pawi'
                      ? '🚲'
                      : '🧐';

        let replyText = '';
        let isInteractiveSent = false;

        // CABANG A: JIKA JADWAL / PENGINGAT
        if (
          parsedData.is_reminder &&
          parsedData.task &&
          parsedData.trigger_time
        ) {
          const triggerTimeUTC = new Date(
            parsedData.trigger_time.replace(' ', 'T') + '+07:00'
          ).toISOString();

          const { error: reminderErr } = await supabaseAdmin()
            .from('reminders')
            .insert([
              {
                phone_number: senderPhone,
                task_content: parsedData.task,
                trigger_time: triggerTimeUTC,
                motivasi:
                  parsedData.motivasi_nanti || 'Ayo selesaikan tugas ini!',
                status: 'pending',
              },
            ]);

          if (reminderErr) {
            replyText =
              '❌ Maaf, jadwal gagal dicatat karena gangguan database.';
          } else {
            replyText = `✅ *Jadwal Dicatat!*\n\n📌 Tugas: *${parsedData.task}*\n⏰ Waktu: *${parsedData.trigger_time} WIB*\n\n${icon} *Wisdem (${activePersona.toUpperCase()}):*\n_${parsedData.reply_text}_`;
          }
        }

        // CABANG  JIKA INTENSI DOKUMEN (MERGE atau CONVERT)
        else if (
          parsedData.is_document_intent ||
          parsedData.action === 'MERGE_PDF' ||
          parsedData.action === 'CONVERT_PDF_TO_WORD'
        ) {
          // 1. TYPE CASTING ARRAY: Beri tahu TypeScript bahwa ini pasti Array of Strings
          const urutanFileValid =
            parsedData.urutan_file && parsedData.urutan_file.length > 0
              ? (parsedData.urutan_file as string[])
              : [];

          // 2. GANTI 'let' MENJADI 'const' UNTUK MENGHILANGKAN GARIS MERAH
          const actionType = parsedData.action;
          const buttonTitle =
            actionType === 'CONVERT_PDF_TO_WORD'
              ? '📝 Ubah ke Word'
              : '✅ Jahit PDF!';

          await prepareDocumentAction(senderPhone, {
            action: actionType,
            urutan_file: urutanFileValid,
          });

          const pesanKonfirmasi =
            parsedData.pesan_konfirmasi ||
            'Dokumen siap diproses! Konfirmasi untuk melanjutkan?';

          await sendInteractiveButtons(
            senderPhone,
            pesanKonfirmasi,
            [
              { id: 'BTN_DOC_CONFIRM', title: buttonTitle },
              { id: 'BTN_DOC_CANCEL', title: '❌ Batal' },
            ],
            phoneNumberId,
            accessToken
          );

          replyText = pesanKonfirmasi;
          isInteractiveSent = true;
        }
        // CABANG CEK PERINTAH KHUSUS (FITUR_CEK_REMINDER / FITUR_HAPUS_REMINDER)
        else if (parsedData.reply_text?.startsWith('FITUR_CEK_REMINDER')) {
          const { data: reminders } = await supabaseAdmin()
            .from('reminders')
            .select('task_content, trigger_time')
            .eq('phone_number', senderPhone)
            .eq('status', 'pending')
            .order('trigger_time', { ascending: true })
            .limit(10);

          if (!reminders || reminders.length === 0) {
            replyText =
              '📭 *Tidak ada pengingat aktif.*\n belum punya jadwal tersimpan.';
          } else {
            let daftar = '📋 *DAFTAR PENGINGAT :*\n\n';
            reminders.forEach(
              (
                r: { task_content: string; trigger_time: string },
                i: number
              ) => {
                const waktu = new Date(r.trigger_time).toLocaleString('id-ID', {
                  timeZone: 'Asia/Jakarta',
                });
                daftar += `${i + 1}. ${r.task_content}\n   ⏰ ${waktu} WIB\n\n`;
              }
            );
            replyText = daftar;
          }
        } else if (parsedData.reply_text?.startsWith('FITUR_HAPUS_REMINDER')) {
          const keyword = parsedData.reply_text
            .replace('FITUR_HAPUS_REMINDER:', '')
            .trim();

          const { data: matches } = await supabaseAdmin()
            .from('reminders')
            .select('id, task_content')
            .eq('phone_number', senderPhone)
            .eq('status', 'pending')
            .ilike('task_content', `%${keyword}%`);

          if (!matches || matches.length === 0) {
            replyText = `❌ Tidak menemukan pengingat dengan kata kunci "*${keyword}*".`;
          } else if (matches.length === 1) {
            await supabaseAdmin()
              .from('reminders')
              .update({ status: 'cancelled' })
              .eq('id', matches[0].id);
            replyText = `✅ Pengingat "*${matches[0].task_content}*" berhasil dihapus.`;
          } else {
            let list = `🔍 Ditemukan ${matches.length} pengingat:\n\n`;
            matches.forEach((r: { task_content: string }, i: number) => {
              list += `${i + 1}. ${r.task_content}\n`;
            });
            list += '\n⚠️ Coba kata kunci lebih spesifik.';
            replyText = list;
          }
        }
        // CABANG JIKA USER MEMINTA MATIKAN STIKER
        else if (parsedData.reply_text === 'FITUR_MATIKAN_STIKER') {
          // 1. Eksekusi Material: Balikkan data di Supabase menjadi false
          await supabaseAdmin()
            .from('users')
            .update({ likes_sticker: false })
            .eq('phone_number', senderPhone);

          // 2. Manipulasi Cache Instan: Agar memori sementara langsung terhapus
          const cachedUser = getCachedUser(senderPhone) as {
            likes_sticker?: boolean;
          } | null;
          if (cachedUser) {
            cachedUser.likes_sticker = false;
          }

          // 3. Konfirmasi kepada Pengguna
          replyText = `✅ *Preferensi Diperbarui*\n\nBaiklah, saya mengerti. Mulai sekarang saya hanya akan membalas menggunakan teks saja agar obrolan lebih nyaman. (Jika Anda berubah pikiran, cukup kirimkan satu stiker kepada saya kapan saja!)`;
        }

        // CABANG B: JIKA OBROLAN BEBAS
        else {
          const teksAI =
            parsedData.reply_text ||
            `Halo ${namaUser}! Saya Wisdem. Ada yang bisa saya bantu?`;
          replyText = `${icon} *Wisdem (${activePersona.toUpperCase()}):*\n\n${teksAI}`;
        }

        //Tembakkan Pesan Teks Utama Terlebih Dahulu Tembakkan Teks (kecuali kalau interaktif)
        if (!isInteractiveSent && replyText && replyText !== '') {
          await enqueueReply(replyText);
          console.log(
            `✅ [Emosi Mesin] Teks balasan berhasil dikirim ke ${senderPhone}`
          );
        }

        // Tembakkan Stiker Sebagai Reaksi Susulan
        if (
          parsedData.ekspresi_stiker &&
          parsedData.ekspresi_stiker !== 'NULL'
        ) {
          let stickerMediaId = '';

          // BRANKAS KOLEKSI (Isi dengan puluhan ID stiker Anda dari Supabase)
          const koleksiSenang = ['1365955352372415', '1402875105106157'];
          const koleksiSedih = ['2376437336437476', '4385336751796558'];
          const koleksiSemangat = ['1368505002121817', '944522975338031'];
          const koleksiLucu = ['1561144755476754', '984625551292879'];
          //  ALGORITMA PENGOCOK DADU (Random Number Generator)
          // Fungsi ini akan mengambil satu ID secara acak dari keranjang array
          const pilihAcak = (koleksi: string[]) => {
            if (koleksi.length === 0) return '';
            const indeksAcak = Math.floor(Math.random() * koleksi.length);
            return koleksi[indeksAcak];
          };
          //  EVALUASI KOGNITIF & PENARIKAN UNDIAN
          switch (parsedData.ekspresi_stiker.toUpperCase()) {
            case 'SENANG':
            case 'BAHAGIA':
              stickerMediaId = pilihAcak(koleksiSenang);
              break;
            case 'SEDIH':
              stickerMediaId = pilihAcak(koleksiSedih);
              break;
            case 'MOTIVASI':
            case 'SEMANGAT':
              stickerMediaId = pilihAcak(koleksiSemangat);
              break;
            case 'TERTAWA':
            case 'LUCU':
              stickerMediaId = pilihAcak(koleksiLucu);
              break;
          }

          //  UJUNG SARAF MOTORIK (Eksekusi Meta)
          if (stickerMediaId !== '') {
            try {
              // Pastikan fungsi sendWhatsAppSticker sudah  buat di file utilitas
              await sendWhatsAppSticker(
                senderPhone,
                stickerMediaId,
                phoneNumberId,
                accessToken
              );
              console.log(
                `✅ [Emosi Mesin] Stiker ${parsedData.ekspresi_stiker} berhasil dikirim.`
              );
            } catch (error) {
              console.error(
                `❌ [Anomali Motorik] Gagal mengirim stiker:`,
                error
              );
            }
          }
        }

        // INGESTION: JIKA AI MENDETEKSI FAKTA BARU, SIMPAN KE VEKTOR DB
        if (
          parsedData.new_fact_to_remember &&
          parsedData.new_fact_to_remember.length > 3
        ) {
          console.log(
            `[RAG Ingestion] Menyimpan fakta baru untuk ${senderPhone}: "${parsedData.new_fact_to_remember}"`
          );
          const factVector = await createEmbedding(
            parsedData.new_fact_to_remember
          );
          if (factVector) {
            await supabaseAdmin()
              .from('user_memories')
              .insert([
                {
                  phone_number: senderPhone,
                  memory_text: parsedData.new_fact_to_remember,
                  embedding: factVector,
                },
              ]);
            replyText += `\n\n_(🧠 Wisdem mencatat ke memori permanen: "${parsedData.new_fact_to_remember}")_`;
          }
        }

        isAiProcessed = true;

        // FIX: Save message to DB BEFORE sending (prevents data loss)
        await supabaseAdmin().from('messages').insert({
          conversation_id: conversation.id,
          sender_type: 'bot',
          content_type: 'text',
          content_text: replyText,
          status: 'sending',
        });

        // Update status after successful send
        await supabaseAdmin()
          .from('messages')
          .update({ status: 'sent' })
          .eq('conversation_id', conversation.id)
          .eq('content_text', replyText)
          .eq('sender_type', 'bot');
      } catch (aiError) {
        const err =
          aiError instanceof Error ? aiError : new Error(String(aiError));
        console.error('[AI Fatal Error]:', err.message);

        await sendWhatsAppMessage(
          senderPhone,
          '⚠️ Otak AI sedang padat lalu lintas. Coba kirim ulang beberapa detik lagi atau coba lagi nanti.',
          phoneNumberId,
          accessToken
        );
        isAiProcessed = true;
      }
    }
  }

  // AKHIR INJEKSI LOGIKA AI

  // Insert pesan pengguna ke database (seperti arsitektur asli WACM)
  const { error: msgError } = await supabaseAdmin()
    .from('messages')
    .insert({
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
    });

  if (msgError) {
    console.error('Error inserting message:', msgError);
    return;
  }

  const { error: convError } = await supabaseAdmin()
    .from('conversations')
    .update({
      last_message_text: contentText || `[${message.type}]`,
      last_message_at: new Date().toISOString(),
      unread_count: (conversation.unread_count || 0) + 1,
      updated_at: new Date().toISOString(),
    })
    .eq('id', conversation.id);

  if (convError) {
    console.error('Error updating conversation:', convError);
  }

  // AI path (REG#/Hermes) sudah selesai memproses pesan ini.
  // Tidak ada pemrosesan lanjutan setelah titik ini.
  if (isAiProcessed) {
    return;
  }
}

async function parseMessageContent(
  message: WhatsAppMessage,
  accessToken: string
): Promise<{
  contentText: string | null;
  mediaUrl: string | null;
  mediaType: string | null;
  /**
   * For interactive button / list replies: the stable id of the tapped
   * option (whatever we put on the button when sending). Used by the
   * Flows engine to advance the per-contact run; persisted to
   * `messages.interactive_reply_id` so the inbox bubble can render the
   * tap with the right affordance. Null for everything else.
   */
  interactiveReplyId: string | null;
}> {
  // getMediaUrl signature is (mediaId, accessToken) — earlier code had
  // the args swapped, so every verification hit an invalid Meta URL and
  // fell through to the catch block, leaving mediaUrl as null. That's
  // why images showed up as empty bubbles in the inbox.
  const verifyAndBuildUrl = async (mediaId: string): Promise<string | null> => {
    try {
      await getMediaUrl({ mediaId, accessToken });
      return `/api/whatsapp/media/${mediaId}`;
    } catch (error) {
      console.error(
        `Failed to verify media ${mediaId} with Meta:`,
        error instanceof Error ? error.message : error
      );
      return null;
    }
  };

  // Default shape — each case overrides only the fields it cares about.
  // Keeps the new `interactiveReplyId` field DRY across every return site.
  const empty = {
    contentText: null,
    mediaUrl: null,
    mediaType: null,
    interactiveReplyId: null,
  };

  switch (message.type) {
    case 'text':
      return { ...empty, contentText: message.text?.body || null };

    case 'image':
      if (message.image?.id) {
        return {
          ...empty,
          contentText: message.image.caption || null,
          mediaUrl: await verifyAndBuildUrl(message.image.id),
          mediaType: message.image.mime_type,
        };
      }
      return empty;

    case 'video':
      if (message.video?.id) {
        return {
          ...empty,
          contentText: message.video.caption || null,
          mediaUrl: await verifyAndBuildUrl(message.video.id),
          mediaType: message.video.mime_type,
        };
      }
      return empty;

    case 'document':
      if (message.document?.id) {
        return {
          ...empty,
          contentText:
            message.document.caption || message.document.filename || null,
          mediaUrl: await verifyAndBuildUrl(message.document.id),
          mediaType: message.document.mime_type,
        };
      }
      return empty;

    case 'audio':
      if (message.audio?.id) {
        return {
          ...empty,
          mediaUrl: await verifyAndBuildUrl(message.audio.id),
          mediaType: message.audio.mime_type,
        };
      }
      return empty;

    case 'sticker':
      // Stickers are images under the hood. Treat them as such so the
      // MessageBubble renders the <img>. The caller maps the DB
      // content_type to 'image' for the CHECK constraint.
      if (message.sticker?.id) {
        return {
          ...empty,
          mediaUrl: await verifyAndBuildUrl(message.sticker.id),
          mediaType: message.sticker.mime_type,
        };
      }
      return empty;

    case 'location':
      if (message.location) {
        const loc = message.location;
        const locationText = [
          loc.name,
          loc.address,
          `${loc.latitude},${loc.longitude}`,
        ]
          .filter(Boolean)
          .join(' - ');
        return { ...empty, contentText: locationText };
      }
      return empty;

    case 'reaction':
      return { ...empty, contentText: message.reaction?.emoji || null };

    case 'interactive': {
      // The customer tapped a reply button or a list row on a message
      // we previously sent. Meta delivers `interactive.button_reply` for
      // 3-button messages and `interactive.list_reply` for list messages.
      // Use the human-readable title as contentText so the inbox bubble
      // renders the tap legibly ("Existing customer"), and stash the
      // stable id separately so the Flows engine can route on it.
      const reply =
        message.interactive?.button_reply ?? message.interactive?.list_reply;
      if (reply?.id) {
        return {
          ...empty,
          contentText: reply.title || reply.id,
          interactiveReplyId: reply.id,
        };
      }
      return { ...empty, contentText: '[Interactive reply]' };
    }

    default:
      return {
        ...empty,
        contentText: `[Unsupported message type: ${message.type}]`,
      };
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ContactRow = any;

interface ContactOutcome {
  contact: ContactRow;
  /** True when this call created the row; drives new_contact_created
   *  automation dispatch in processMessage. */
  wasCreated: boolean;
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
    phone
  );

  if (existingContact) {
    // Update name if it changed
    if (name && name !== existingContact.name) {
      await supabaseAdmin()
        .from('contacts')
        .update({ name, updated_at: new Date().toISOString() })
        .eq('id', existingContact.id);
    }
    return { contact: existingContact, wasCreated: false };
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
    .single();

  if (createError) {
    // Lost a race: a concurrent inbound delivery (or another path)
    // created this contact between our lookup and insert, and the
    // unique index (migration 022) rejected the duplicate. Re-resolve
    // the existing row instead of dropping the message.
    if (isUniqueViolation(createError)) {
      const raced = await findExistingContact(
        supabaseAdmin(),
        accountId,
        phone
      );
      if (raced) return { contact: raced, wasCreated: false };
    }
    console.error('Error creating contact:', createError);
    return null;
  }

  if (!newContact) return null;
  return { contact: newContact, wasCreated: true };
}

async function findOrCreateConversation(
  accountId: string,
  configOwnerUserId: string,
  contactId: string
) {
  // Look for existing conversation in this account
  const { data: existing, error: findError } = await supabaseAdmin()
    .from('conversations')
    .select('*')
    .eq('account_id', accountId)
    .eq('contact_id', contactId)
    .single();

  if (!findError && existing) {
    return existing;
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
    .single();

  if (createError) {
    console.error('Error creating conversation:', createError);
    return null;
  }

  return newConv;
}
