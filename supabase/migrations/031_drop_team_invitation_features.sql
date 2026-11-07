-- ============================================================
-- 031_drop_team_invitation_features.sql — Remove team/invitation
-- features eliminated in Phase 1 refactor (ARS-20260917-01-REV2).
--
-- Drops the invitation RPCs, member management RPCs, ownership
-- transfer RPC, and the account_invitations table. The foundational
-- account/role system from 017 (account_role_enum, accounts,
-- is_account_member, profiles.account_id/account_role, all RLS)
-- and default_currency from 021 are preserved.
--
-- Idempotent — safe to run multiple times.
-- ============================================================

-- Drop invitation RPCs (from 019)
DROP FUNCTION IF EXISTS public.peek_invitation(TEXT);
DROP FUNCTION IF EXISTS public.redeem_invitation(TEXT);

-- Drop member management RPCs (from 018)
DROP FUNCTION IF EXISTS public.set_member_role(UUID, account_role_enum);
DROP FUNCTION IF EXISTS public.remove_account_member(UUID);

-- Drop ownership transfer RPC (from 018) — unused after transfer-ownership endpoint removal
DROP FUNCTION IF EXISTS public.transfer_account_ownership(UUID);

-- Drop invitations table (from 017) — its policies are dropped automatically
DROP TABLE IF EXISTS public.account_invitations;