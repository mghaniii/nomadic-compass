import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// Lazy, shared service-role client for server-side admin operations.
// Consolidated from lib/automations/admin-client.ts and lib/flows/admin-client.ts
// (they were identical). All callers updated to import from here.
let _adminClient: SupabaseClient | null = null

export function supabaseAdmin(): SupabaseClient {
  if (!_adminClient) {
    _adminClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
    )
  }
  return _adminClient
}