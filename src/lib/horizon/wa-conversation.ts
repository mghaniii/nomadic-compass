import type { SupabaseClient } from '@supabase/supabase-js';
import { findExistingContact } from '@/lib/contacts/dedupe';
import { readLearnerWhatsApp } from '@/lib/horizon/wa-identity';

/**
 * Learner → CRM conversation bridge — SERVER ONLY.
 *
 * The Socratic dialog is stored twice: as `module_evaluations.result.dialogue_history`
 * (what the Socratic tab renders) and as rows in the CRM tables the WhatsApp
 * Inbox tab reads (`conversations` + `messages`). The WhatsApp webhook already
 * mirrors its turns into the CRM tables for the same human; this module gives
 * the *web* dialog the identical treatment so both channels show one thread.
 *
 * Target resolution is identity → contact → conversation. The previous
 * "newest conversation of the account" lookup filed one learner's private
 * dialog into whichever contact happened to be created last.
 *
 * The mirror never creates rows: no WhatsApp identity, no matching contact, or
 * no conversation all resolve to `null`. Creating them here would let a
 * web-only learner spawn phantom entries in the CRM inbox — worse than a
 * missing mirror, because the inbox is a customer-facing surface.
 */

/** Everything `mirrorDialogTurn` needs; kept narrow so the shape is reviewable. */
export interface DialogTurnMirror {
  accountId: string;
  conversationId: string;
  learnerText: string;
  hermesText: string;
}

/**
 * Resolve the CRM conversation bound to `learnerId`'s WhatsApp number, or
 * `null` when there is nothing safe to write into.
 *
 * `readLearnerWhatsApp` returns the newest identity row and `findExistingContact`
 * applies the same "same number" rule the webhook and CSV import use (issue
 * #212), so a learner linked as `+62 812…`, `62812…` or `0812…` resolves alike.
 */
export async function resolveLearnerConversationId(
  admin: SupabaseClient,
  params: { learnerId: string; accountId: string }
): Promise<string | null> {
  const { phoneNumber } = await readLearnerWhatsApp(admin, params.learnerId);
  if (!phoneNumber) return null;

  const contact = await findExistingContact(admin, params.accountId, phoneNumber);
  if (!contact?.id) return null;

  const { data, error } = await admin
    .from('conversations')
    .select('id')
    .eq('account_id', params.accountId)
    .eq('contact_id', contact.id)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) return null;
  return data?.id ?? null;
}

/**
 * Mirror one dialog turn (learner message + Hermes reply) into the CRM thread,
 * then refresh the conversation preview so the list re-sorts.
 *
 * `sender_type` follows the WhatsApp webhook mapping so the same human reads
 * the same way on both channels: the learner is `customer` (inbound bubble)
 * and Hermes is `bot` (outbound bubble) — see `message-bubble.tsx`.
 *
 * `unread_count` is deliberately NOT incremented: the learner is looking at
 * the web dialog while these rows land, so a badge would be a false positive.
 * Inbound WhatsApp deliveries keep incrementing it in the webhook.
 *
 * Returns `true` when both writes succeeded; callers treat `false` as a
 * best-effort miss and keep serving the dialog.
 */
export async function mirrorDialogTurn(
  admin: SupabaseClient,
  turn: DialogTurnMirror
): Promise<boolean> {
  // `messages` TIDAK punya kolom `account_id` — tabelnya `id, conversation_id,
  // sender_type, sender_id, content_type, content_text, media_url, template_name,
  // message_id, status, created_at` (001_initial_schema). Menyertakan
  // `account_id` membuat PostgREST menolak dengan PGRST204 ("Could not find the
  // 'account_id' column … in the schema cache") dan cermin ini gagal diam-diam.
  // Kepemilikan akun disimpulkan lewat `conversations.account_id`, bukan disimpan
  // per pesan.
  const { error: messageError } = await admin.from('messages').insert([
    {
      conversation_id: turn.conversationId,
      sender_type: 'customer',
      content_type: 'text',
      content_text: turn.learnerText,
      status: 'delivered',
    },
    {
      conversation_id: turn.conversationId,
      sender_type: 'bot',
      content_type: 'text',
      content_text: turn.hermesText,
      status: 'delivered',
    },
  ]);

  if (messageError) return false;

  const now = new Date().toISOString();
  const { error: conversationError } = await admin
    .from('conversations')
    .update({
      last_message_text: turn.hermesText,
      last_message_at: now,
      updated_at: now,
    })
    .eq('id', turn.conversationId);

  return !conversationError;
}
