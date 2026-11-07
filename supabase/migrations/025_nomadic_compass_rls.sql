-- ==============================================================================
-- 🧭 NOMADIC COMPASS: ROW LEVEL SECURITY (RLS) POLICIES
-- Migration: 025_nomadic_compass_rls.sql
-- Description: Enforces strict multi-tenant learner data isolation using
--              current_learner_id() derived from auth.uid() session mapping.
--              Blocks unauthorized browser access to server-only tables.
-- Baseline: PRD v2.5.0 §3.6 (Supabase Auth & RLS) & §9.3 (Privacy Boundaries)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. LEARNERS (Profiles)
-- ------------------------------------------------------------------------------
ALTER TABLE learners ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Learners can view own profile" ON learners;
CREATE POLICY "Learners can view own profile"
  ON learners FOR SELECT
  USING (id = current_learner_id());

DROP POLICY IF EXISTS "Learners can update own profile" ON learners;
CREATE POLICY "Learners can update own profile"
  ON learners FOR UPDATE
  USING (id = current_learner_id())
  WITH CHECK (id = current_learner_id());

-- ------------------------------------------------------------------------------
-- 2. LEARNER AUTH LINKS
-- ------------------------------------------------------------------------------
ALTER TABLE learner_auth_links ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own auth links" ON learner_auth_links;
CREATE POLICY "Users can view own auth links"
  ON learner_auth_links FOR SELECT
  USING (auth_user_id = auth.uid());

-- Insert/Update/Delete dibatasi hanya melalui server (Service Role) saat verifikasi webhook

-- ------------------------------------------------------------------------------
-- 3. WHATSAPP IDENTITIES (SERVER-ONLY TABLE)
-- ------------------------------------------------------------------------------
-- Tabel identitas nomor telepon WA bersifat rahasia server.
-- Dilarang diekspos ke browser; tidak ada policy publik untuk anon/authenticated.
ALTER TABLE whatsapp_identities ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------------------------
-- 4. LOGIN CHALLENGES (WA-to-Web Verification)
-- ------------------------------------------------------------------------------
ALTER TABLE login_challenges ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own login challenges" ON login_challenges;
CREATE POLICY "Users can view own login challenges"
  ON login_challenges FOR SELECT
  USING (auth_user_id = auth.uid());

DROP POLICY IF EXISTS "Users can create login challenges" ON login_challenges;
CREATE POLICY "Users can create login challenges"
  ON login_challenges FOR INSERT
  WITH CHECK (auth_user_id = auth.uid());

DROP POLICY IF EXISTS "Users can update own login challenges" ON login_challenges;
CREATE POLICY "Users can update own login challenges"
  ON login_challenges FOR UPDATE
  USING (auth_user_id = auth.uid())
  WITH CHECK (auth_user_id = auth.uid());

-- ------------------------------------------------------------------------------
-- 5. RELIABILITY: WEBHOOK EVENTS, JOBS, OUTBOX (SERVER-ONLY TABLES)
-- ------------------------------------------------------------------------------
-- Hanya Service Role / Backend Worker yang dapat mengakses buffer reliability
ALTER TABLE webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE outbox_events ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------------------------
-- 6. TOPICS (Heutagogy Curriculum)
-- ------------------------------------------------------------------------------
ALTER TABLE topics ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Learners can view own topics" ON topics;
CREATE POLICY "Learners can view own topics"
  ON topics FOR SELECT
  USING (learner_id = current_learner_id());

DROP POLICY IF EXISTS "Learners can insert own topics" ON topics;
CREATE POLICY "Learners can insert own topics"
  ON topics FOR INSERT
  WITH CHECK (learner_id = current_learner_id());

DROP POLICY IF EXISTS "Learners can update own topics" ON topics;
CREATE POLICY "Learners can update own topics"
  ON topics FOR UPDATE
  USING (learner_id = current_learner_id())
  WITH CHECK (learner_id = current_learner_id());

DROP POLICY IF EXISTS "Learners can delete own topics" ON topics;
CREATE POLICY "Learners can delete own topics"
  ON topics FOR DELETE
  USING (learner_id = current_learner_id());

-- ------------------------------------------------------------------------------
-- 7. RECALL ITEMS & RECALL EVENTS (Active Recall)
-- ------------------------------------------------------------------------------
ALTER TABLE recall_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Learners can manage own recall items" ON recall_items;
CREATE POLICY "Learners can manage own recall items"
  ON recall_items FOR ALL
  USING (learner_id = current_learner_id())
  WITH CHECK (learner_id = current_learner_id());

ALTER TABLE recall_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Learners can view own recall events" ON recall_events;
CREATE POLICY "Learners can view own recall events"
  ON recall_events FOR SELECT
  USING (learner_id = current_learner_id());

DROP POLICY IF EXISTS "Learners can insert own recall events" ON recall_events;
CREATE POLICY "Learners can insert own recall events"
  ON recall_events FOR INSERT
  WITH CHECK (learner_id = current_learner_id());

-- ------------------------------------------------------------------------------
-- 8. PROACTIVE MISSIONS & DELIVERIES
-- ------------------------------------------------------------------------------
ALTER TABLE missions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Learners can view own missions" ON missions;
CREATE POLICY "Learners can view own missions"
  ON missions FOR SELECT
  USING (learner_id = current_learner_id());

DROP POLICY IF EXISTS "Learners can update own missions" ON missions;
CREATE POLICY "Learners can update own missions"
  ON missions FOR UPDATE
  USING (learner_id = current_learner_id())
  WITH CHECK (learner_id = current_learner_id());

ALTER TABLE mission_deliveries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Learners can view own mission deliveries" ON mission_deliveries;
CREATE POLICY "Learners can view own mission deliveries"
  ON mission_deliveries FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM missions
    WHERE missions.id = mission_deliveries.mission_id
      AND missions.learner_id = current_learner_id()
  ));

-- ------------------------------------------------------------------------------
-- 9. PROOF ATTEMPTS (Nglakoni Action Proofs)
-- ------------------------------------------------------------------------------
ALTER TABLE proof_attempts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Learners can view own proof attempts" ON proof_attempts;
CREATE POLICY "Learners can view own proof attempts"
  ON proof_attempts FOR SELECT
  USING (learner_id = current_learner_id());

DROP POLICY IF EXISTS "Learners can insert own proof attempts" ON proof_attempts;
CREATE POLICY "Learners can insert own proof attempts"
  ON proof_attempts FOR INSERT
  WITH CHECK (learner_id = current_learner_id());

DROP POLICY IF EXISTS "Learners can update own proof attempts" ON proof_attempts;
CREATE POLICY "Learners can update own proof attempts"
  ON proof_attempts FOR UPDATE
  USING (learner_id = current_learner_id())
  WITH CHECK (learner_id = current_learner_id());

-- ------------------------------------------------------------------------------
-- 10. KNOWLEDGE VAULT (RAG Sources & Chunks)
-- ------------------------------------------------------------------------------
ALTER TABLE knowledge_sources ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Learners can manage own knowledge sources" ON knowledge_sources;
CREATE POLICY "Learners can manage own knowledge sources"
  ON knowledge_sources FOR ALL
  USING (learner_id = current_learner_id())
  WITH CHECK (learner_id = current_learner_id());

ALTER TABLE knowledge_chunks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Learners can manage own knowledge chunks" ON knowledge_chunks;
CREATE POLICY "Learners can manage own knowledge chunks"
  ON knowledge_chunks FOR ALL
  USING (learner_id = current_learner_id())
  WITH CHECK (learner_id = current_learner_id());

-- ------------------------------------------------------------------------------
-- 11. REFLECTIONS (Ngroso Pillar)
-- ------------------------------------------------------------------------------
ALTER TABLE reflections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Learners can manage own reflections" ON reflections;
CREATE POLICY "Learners can manage own reflections"
  ON reflections FOR ALL
  USING (learner_id = current_learner_id())
  WITH CHECK (learner_id = current_learner_id());

-- ------------------------------------------------------------------------------
-- 12. AI USAGE EVENTS (Telemetry)
-- ------------------------------------------------------------------------------
ALTER TABLE ai_usage_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Learners can view own AI usage events" ON ai_usage_events;
CREATE POLICY "Learners can view own AI usage events"
  ON ai_usage_events FOR SELECT
  USING (learner_id = current_learner_id());
