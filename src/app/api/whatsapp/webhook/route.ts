import { NextResponse } from 'next/server'
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js'
import { decrypt, encrypt, isLegacyFormat } from '@/lib/whatsapp/encryption'
import { enqueueJob } from '@/lib/durable-jobs/queue'
import { enqueueOutboxEvent } from '@/lib/durable-jobs/outbox'
import { verifyMetaWebhookSignature } from '@/lib/whatsapp/webhook-signature'
import { sendTextMessage } from '@/lib/whatsapp/meta-api'
import { normalizePhone } from '@/lib/whatsapp/phone-utils'
import { parseChallengeTokenFromMessage, handleInboundAuthChallenge } from '@/lib/auth/wa-challenge'
import { type WhatsAppWebhookEntry } from '@/lib/whatsapp/inbound-message-processor'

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

    // 1. Direct .env Verification First (O(1) instant timing-safe handshake)
    const envVerifyToken = process.env.META_WA_VERIFY_TOKEN
    if (envVerifyToken) {
      const a = Buffer.from(verifyToken)
      const b = Buffer.from(envVerifyToken)
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        console.log('[webhook GET] Successfully verified using process.env.META_WA_VERIFY_TOKEN')
        return new Response(challenge, {
          status: 200,
          headers: { 'Content-Type': 'text/plain' },
        })
      }
    }

    // 2. Database Fallback (whatsapp_config table)
    const { data: configs, error: configError } = await supabaseAdmin()
      .from('whatsapp_config')
      .select('id, verify_token')

    if (!configError && configs && configs.length > 0) {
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
          // Skip invalid tokens
        }
      }

      if (matchedConfig) {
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
        return new Response(challenge, {
          status: 200,
          headers: { 'Content-Type': 'text/plain' },
        })
      }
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

// Delivers the login reply inline for real-time UX, with a safe fallback:
// if Meta's send API rejects, the reply is handed to the transactional
// outbox as 'pending' so the outbox worker redelivers just the text later.
// This never re-runs the auth handshake, so there is no double-processing
// risk — the outbox row carries only the reply text, not the challenge.
async function deliverLoginReply(
  senderPhone: string,
  replyText: string,
  phoneNumberId: string
): Promise<void> {
  try {
    await sendTextMessage({ to: senderPhone, text: replyText, phoneNumberId })
    // Sent successfully — record as 'published' so the outbox worker
    // never re-sends it. The row stays purely as an audit trail.
    await enqueueOutboxEvent(supabaseAdmin(), {
      eventType: 'whatsapp.reply',
      aggregateType: 'login_challenge',
      aggregateId: null,
      destination: 'whatsapp',
      payload: { to: senderPhone, text: replyText, phoneNumberId },
      status: 'published',
    })
  } catch (inlineErr) {
    console.warn(
      '[webhook POST] Login reply failed inline; deferring to outbox for retry:',
      inlineErr
    )
    try {
      await enqueueOutboxEvent(supabaseAdmin(), {
        eventType: 'whatsapp.reply',
        aggregateType: 'login_challenge',
        aggregateId: null,
        destination: 'whatsapp',
        payload: { to: senderPhone, text: replyText, phoneNumberId },
        status: 'pending',
      })
    } catch (deferErr) {
      // Login itself already succeeded (challenge consumed + broadcast
      // fired). Losing the reply is unfortunate but must not fail the
      // handshake — the user still lands on the dashboard.
      console.error('[webhook POST] Could not defer login reply to outbox:', deferErr)
    }
  }
}

// POST - Pure ingest layer: verify signature -> dedupe -> persist event ->
// fast-path login handshake or enqueue durable job -> fast ACK. Business
// logic runs off the queue via /api/cron/jobs (task_type
// `process_inbound_webhook`) — the sole exception is the AUTH login
// handshake, which is handled inline (step 5) because it is a real-time
// interaction that cannot wait for a scheduler.
export async function POST(request: Request) {
  const startTime = performance.now()
  try {
    const rawBody = await request.text()
    const signature = request.headers.get('x-hub-signature-256')

    // 1. Verifikasi Tanda Tangan Meta (HMAC-SHA256)
    if (!verifyMetaWebhookSignature(rawBody, signature)) {
      console.warn('[webhook POST] rejected request with invalid signature')
      return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
    }

    // 2. Parse Payload JSON
    let body: { entry?: WhatsAppWebhookEntry[] }
    try {
      body = JSON.parse(rawBody)
    } catch {
      return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
    }

    // 3. Hitung Deduplication Key untuk Menjamin Idempotency (PRD §3.4)
    const firstMessage = body?.entry?.[0]?.changes?.[0]?.value?.messages?.[0]
    const messageId = firstMessage?.id
    const dedupeKey = messageId
      ? `meta:msg:${messageId}`
      : `meta:digest:${crypto.createHash('sha256').update(rawBody).digest('hex')}`

    // 4. Catat event ke buffer tabel webhook_events (Durable Fast Ingestion)
    const { error: dbError } = await supabaseAdmin()
      .from('webhook_events')
      .insert({
        provider: 'meta',
        dedupe_key: dedupeKey,
        provider_message_id: messageId ?? null,
        event_type: firstMessage?.type ? `whatsapp_${firstMessage.type}` : 'whatsapp_webhook',
        payload: body,
        status: 'queued',
      })

    // Jika pesan duplikat (Postgres code 23505), segera ACK 200 OK tanpa double execution
    if (dbError && (dbError.code === '23505' || dbError.message?.includes('duplicate key'))) {
      console.log(`[webhook POST] Duplicate event detected [${dedupeKey}], acknowledging immediately.`)
      return NextResponse.json({ status: 'already_received' }, { status: 200 })
    }

    // 5. FAST-PATH: Login handshake (AUTH <token>) is a real-time
    // interaction — the user is staring at a QR code with a 5-minute
    // TTL, so waiting for the cron-driven queue worker (which may not
    // even be running in local dev) turns "instant login" into a
    // permanent hang. Everything else (chat replies, CRM contact sync,
    // media) stays on the queue and keeps the <300ms ACK SLO.
    //
    // Order matters: handleInboundAuthChallenge consumes the challenge
    // and fires the Realtime broadcast BEFORE we attempt the WhatsApp
    // reply — so the browser session unlocks even if Meta's send API
    // is degraded.
    if (firstMessage?.type === 'text' && firstMessage.text?.body) {
      const messageText = firstMessage.text.body
      if (parseChallengeTokenFromMessage(messageText)) {
        const value = body.entry?.[0]?.changes?.[0]?.value
        const senderPhone = normalizePhone(firstMessage.from || '')
        const senderName = value?.contacts?.[0]?.profile?.name
        const phoneNumberId = value?.metadata?.phone_number_id

        try {
          const authResult = await handleInboundAuthChallenge(
            supabaseAdmin(),
            senderPhone,
            messageText,
            senderName
          )

          if (authResult.handled) {
            console.log(
              `[webhook POST] Login fast-path handled for ${senderPhone}. ` +
              `Success: ${!!authResult.authUserId}, reason: ${authResult.reason ?? 'verified'}`
            )

            if (authResult.replyText && phoneNumberId) {
              await deliverLoginReply(senderPhone, authResult.replyText, phoneNumberId)
            }

            return NextResponse.json({ status: 'received' }, { status: 200 })
          }
        } catch (fastPathErr) {
          // Terminal for AUTH messages: by the time we get here the
          // challenge may already be consumed, and re-enqueuing would let
          // the worker re-run handleInboundAuthChallenge — sending a second
          // WhatsApp reply (double-processing). ACK instead; the failure is
          // surfaced in logs, and the user simply refreshes the QR code.
          // (Non-AUTH messages never reach this branch.)
          console.error(
            '[webhook POST] Login fast-path errored after possible consumption; ' +
            'ACKing without queue re-processing to prevent double reply:',
            fastPathErr
          )
          return NextResponse.json({ status: 'received' }, { status: 200 })
        }
      }
    }

    // 6. Masukkan ke Durable Job Queue — pemrosesan terjadi di worker async
    await enqueueJob(supabaseAdmin(), {
      queueName: 'whatsapp_inbound',
      taskType: 'process_inbound_webhook',
      payload: {
        dedupeKey,
        body,
      },
    }).catch((err) => {
      console.error('[webhook POST] Failed to enqueue durable job:', err)
    })

    const latencyMs = Math.round(performance.now() - startTime)
    console.log(`[webhook POST] Ingested and ACKed in ${latencyMs} ms [${dedupeKey}]`)

    // 7. Respon Fast ACK ke Meta (< 300 ms target SLO)
    return NextResponse.json({ status: 'received' }, { status: 200 })

  } catch (error) {
    console.error('!!! TERJADI ERROR DI DALAM POST !!!', error)
    return new NextResponse('Error', { status: 500 })
  }
}
