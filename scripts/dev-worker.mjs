/**
 * Dev-only scheduler for the durable job queue + transactional outbox.
 *
 * Why this exists: the webhook is a pure ingest layer. It ACKs Meta in
 * milliseconds and hands the real work to two queue workers that are meant
 * to be triggered by an external scheduler (Vercel Cron in production):
 *
 *   /api/cron/jobs    -> drains `process_inbound_webhook` jobs
 *                        (CRM contact sync, conversation routing, chat replies)
 *   /api/cron/outbox  -> drains `pending` outbox events
 *                        (every outbound WhatsApp reply the app sends)
 *
 * In local dev there is no external scheduler, so without this script those
 * jobs sit in the database forever. The classic symptom is "the WhatsApp
 * message arrived but the bot never replied" — the app is fine, the queue
 * was simply never drained.
 *
 * Usage:  pnpm dev:worker   (run alongside `pnpm dev` in a second terminal)
 *
 * Safety: it refuses to run when NODE_ENV is production, and it only polls
 * the two authenticated cron endpoints — it never touches the database
 * directly, so the same claim/lock/concurrency rules as production apply.
 */

import { config } from 'dotenv'
import { setTimeout as sleep } from 'node:timers/promises'

config({ path: '.env.local' })

const PORT = process.env.PORT || '3000'
const BASE_URL = process.env.DEV_WORKER_BASE_URL || `http://localhost:${PORT}`
const CRON_SECRET = process.env.CRON_SECRET || 'dev-secret'
const INTERVAL_MS = Number(process.env.DEV_WORKER_INTERVAL_MS || 5000)

if (process.env.NODE_ENV === 'production') {
  console.error('✖ dev-worker must never run in production (it polls cron endpoints on a fixed interval).')
  process.exit(1)
}

const ENDPOINTS = [
  { name: 'jobs', path: '/api/cron/jobs', countKey: 'claimed' },
  { name: 'outbox', path: '/api/cron/outbox', countKey: 'processed' },
]

let running = true

async function poll({ name, path, countKey }) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 20000)
  try {
    const res = await fetch(`${BASE_URL}${path}`, {
      headers: { Authorization: `Bearer ${CRON_SECRET}` },
      signal: controller.signal,
    })

    if (res.status === 401) {
      console.error(`✖ [${name}] 401 Unauthorized — CRON_SECRET in .env.local does not match the dev server.`)
      return
    }
    if (!res.ok) {
      console.error(`✖ [${name}] HTTP ${res.status}`)
      return
    }

    const data = await res.json()
    const count = data[countKey] ?? 0
    // Stay quiet when idle; only surface real work.
    if (count > 0) {
      const detail = name === 'jobs'
        ? `claimed:${count} succeeded:${data.succeeded ?? 0} failed:${data.failed ?? 0}`
        : `processed:${count} succeeded:${data.succeeded ?? 0} failed:${data.failed ?? 0}`
      console.log(`✔ [${name}] ${detail}`)
    }
  } catch (err) {
    // Dev server is probably still booting or was stopped.
    console.error(`✖ [${name}] unreachable — is "pnpm dev" running on :${PORT}?`, err.message)
  } finally {
    clearTimeout(timeout)
  }
}

async function loop() {
  console.log(`▸ dev-worker polling ${BASE_URL} every ${INTERVAL_MS / 1000}s (CRON_SECRET: ${CRON_SECRET === 'dev-secret' ? 'default dev-secret' : 'from .env.local'})`)
  while (running) {
    for (const ep of ENDPOINTS) {
      if (!running) break
      await poll(ep)
    }
    if (running) await sleep(INTERVAL_MS)
  }
}

process.on('SIGINT', () => {
  running = false
  console.log('\n▸ dev-worker stopping (letting the current poll finish)...')
})
process.on('SIGTERM', () => {
  running = false
})

loop()
