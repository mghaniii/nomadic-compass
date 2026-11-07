import { createClient } from '@supabase/supabase-js';
import { decrypt } from './encryption';

/**
 * Resolve the Meta access token for a given phone_number_id.
 *
 * Precedence mirrors the original webhook handler: the direct .env credential
 * wins (single-tenant deployments), the decrypted `whatsapp_config` row is the
 * fallback. Returns null when neither is available so callers can skip the
 * send rather than firing an unauthenticated request.
 */
export async function resolveWhatsAppAccessToken(
  phoneNumberId: string,
  supabase = createAdminClient()
): Promise<string | null> {
  const envAccessToken = process.env.META_WA_ACCESS_TOKEN;
  if (envAccessToken) {
    return envAccessToken;
  }

  const { data, error } = await supabase
    .from('whatsapp_config')
    .select('access_token')
    .eq('phone_number_id', phoneNumberId)
    .maybeSingle();

  if (error || !data?.access_token) {
    if (error) {
      console.error('[credentials] failed to fetch whatsapp_config:', error.message);
    }
    return null;
  }

  try {
    return decrypt(data.access_token);
  } catch (err) {
    console.error('[credentials] failed to decrypt access_token:', err);
    return null;
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let _adminClient: any = null;
function createAdminClient() {
  if (!_adminClient) {
    _adminClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );
  }
  return _adminClient;
}
