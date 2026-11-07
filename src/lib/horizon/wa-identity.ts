import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * WhatsApp identity resolution & reconciliation — SERVER ONLY.
 *
 * `whatsapp_identities` is a server-only table (migration 025 enables RLS with
 * no SELECT policy), so every read/write here goes through the service-role
 * client. The browser never touches this table directly; it learns the
 * connection status through `/api/horizon/whatsapp/status`.
 *
 * The central problem this module solves: a learner's phone number can end up
 * bound to the wrong `learner_id`. Two historical write paths created learners
 * independently — `direct-link` keyed a fresh learner off the phone hash, and
 * the WA-inbound login challenge created another — so one human could hold two
 * learners, with the browser session resolved to the one *without* the
 * identity. The settings panel then reads "Offline" forever even though the
 * row exists. `reconcileWhatsAppIdentity` repairs that binding on read; the
 * fixed write paths in the API routes stop recreating the split.
 */

const ANON_EMAIL_SUFFIX = '@nomadic-compass.internal';

export interface WaIdentityStatus {
  connected: boolean;
  phoneNumber: string | null;
  verifiedAt: string | null;
  learnerId: string | null;
  /** True when an orphaned identity row was re-attached during this call. */
  reconciled?: boolean;
  /** True when the phone belongs to a learner owned by another real user. */
  conflict?: boolean;
}

export class WaIdentityConflictError extends Error {}

/**
 * SHA-256 digest of the digits-only phone number — the same key every write
 * path in the codebase uses (`direct-link`, `findOrCreateLearnerByPhone`).
 */
export function waIdHashFromPhone(rawPhone: string): string {
  const digits = (rawPhone || '').replace(/\D/g, '');
  return crypto.createHash('sha256').update(digits).digest('hex');
}

/**
 * Resolve the learner the current auth session is bound to.
 *
 * `learner_auth_links` is append-only-ish: several legacy paths upserted
 * without a matching conflict target, so one auth user can own multiple link
 * rows. The most recently verified, non-revoked link is the active one — this
 * mirrors `current_learner_id()` in migration 024.
 */
export async function resolveActiveLearnerId(
  admin: SupabaseClient,
  authUserId: string
): Promise<string | null> {
  const { data } = await admin
    .from('learner_auth_links')
    .select('learner_id')
    .eq('auth_user_id', authUserId)
    .is('revoked_at', null)
    .order('verified_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return data?.learner_id ?? null;
}

/**
 * Read the learner's linked phone. A learner may hold several identities
 * (multiple numbers over time); the latest is the active one.
 *
 * Uses `.limit(1)` before `.maybeSingle()` on purpose — a bare `.maybeSingle()`
 * throws PGRST116 when more than one row matches, which used to cascade into
 * the dashboard's catch-all fallback and silently report "Offline".
 */
export async function readLearnerWhatsApp(
  admin: SupabaseClient,
  learnerId: string
): Promise<{ phoneNumber: string | null; verifiedAt: string | null }> {
  const { data } = await admin
    .from('whatsapp_identities')
    .select('phone_number, verified_at')
    .eq('learner_id', learnerId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return {
    phoneNumber: data?.phone_number ?? null,
    verifiedAt: data?.verified_at ?? null,
  };
}

/**
 * Persist a phone number for a learner into `whatsapp_identities`.
 *
 * `wa_id_hash` is UNIQUE, so a hash collision means the number is already
 * owned elsewhere — surfaced as `WaIdentityConflictError` for the caller to
 * answer with a 409 rather than silently stealing the row.
 */
export async function attachPhoneToLearner(
  admin: SupabaseClient,
  learnerId: string,
  phoneE164: string
): Promise<void> {
  const hash = waIdHashFromPhone(phoneE164);
  const now = new Date().toISOString();

  const { data: existing } = await admin
    .from('whatsapp_identities')
    .select('id, learner_id')
    .eq('wa_id_hash', hash)
    .maybeSingle();

  if (existing) {
    if (existing.learner_id !== learnerId) {
      throw new WaIdentityConflictError(
        'Nomor WhatsApp sudah ditautkan ke pembelajar lain.'
      );
    }
    await admin
      .from('whatsapp_identities')
      .update({ phone_number: phoneE164, updated_at: now })
      .eq('id', existing.id);
    return;
  }

  const { error } = await admin.from('whatsapp_identities').insert({
    learner_id: learnerId,
    wa_id_hash: hash,
    phone_number: phoneE164,
  });
  // A 23505 here means a concurrent link won the hash race — treat it as a
  // conflict rather than leaving the learner with a stale identity.
  if (error && error.code !== '23505') {
    throw new Error(`Gagal menyimpan identitas WhatsApp: ${error.message}`);
  }
}

/**
 * Decide whether an identity owned by `otherLearnerId` may be moved to the
 * caller's learner. Only two situations are safe:
 *   1. The other learner has no active auth link at all (a true orphan).
 *   2. Every active link belongs to an ephemeral anonymous session
 *      (`*@nomadic-compass.internal`) — the same human, proving the number
 *      via the WA login challenge. Those links are revoked on the way out.
 *
 * A real, non-anonymous user owning the number blocks the move.
 */
export async function mayMoveIdentityFrom(
  admin: SupabaseClient,
  authUserId: string,
  otherLearnerId: string
): Promise<boolean> {
  const { data: links } = await admin
    .from('learner_auth_links')
    .select('auth_user_id')
    .eq('learner_id', otherLearnerId)
    .is('revoked_at', null)
    .neq('auth_user_id', authUserId);

  const others = links ?? [];
  if (others.length === 0) return true;

  for (const link of others) {
    const { data: userInfo } = await admin.auth.admin.getUserById(link.auth_user_id);
    const email = userInfo?.user?.email;
    if (!email || !email.endsWith(ANON_EMAIL_SUFFIX)) return false;
  }

  const now = new Date().toISOString();
  for (const link of others) {
    await admin
      .from('learner_auth_links')
      .update({ revoked_at: now })
      .eq('auth_user_id', link.auth_user_id)
      .eq('learner_id', otherLearnerId)
      .is('revoked_at', null);
  }
  return true;
}

/**
 * Read the caller's WhatsApp connection status, repairing a split binding on
 * the fly. `hintedPhone` is the phone the auth user linked with (stored in
 * `user_metadata.phone_number` by the direct-link flow) — it's the only
 * server-side hint available for finding a misfiled identity row.
 */
export async function reconcileWhatsAppIdentity(
  admin: SupabaseClient,
  authUserId: string,
  hintedPhone?: string | null
): Promise<WaIdentityStatus> {
  const learnerId = await resolveActiveLearnerId(admin, authUserId);
  const unlinked: WaIdentityStatus = {
    connected: false,
    phoneNumber: null,
    verifiedAt: null,
    learnerId,
  };
  if (!learnerId) {
    return { connected: false, phoneNumber: null, verifiedAt: null, learnerId: null };
  }

  const own = await readLearnerWhatsApp(admin, learnerId);
  if (own.phoneNumber) {
    return { connected: true, ...own, learnerId };
  }

  // Self-healing: the row exists but is filed under another learner.
  if (hintedPhone) {
    const { data: misfiled } = await admin
      .from('whatsapp_identities')
      .select('id, learner_id, phone_number, verified_at')
      .eq('wa_id_hash', waIdHashFromPhone(hintedPhone))
      .maybeSingle();

    if (misfiled && misfiled.learner_id !== learnerId) {
      if (await mayMoveIdentityFrom(admin, authUserId, misfiled.learner_id)) {
        await admin
          .from('whatsapp_identities')
          .update({ learner_id: learnerId, updated_at: new Date().toISOString() })
          .eq('id', misfiled.id);
        return {
          connected: true,
          phoneNumber: misfiled.phone_number,
          verifiedAt: misfiled.verified_at ?? null,
          learnerId,
          reconciled: true,
        };
      }
      return { ...unlinked, conflict: true };
    }
  }

  return unlinked;
}
