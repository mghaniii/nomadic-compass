-- Phase 1: apply AFTER 027. No legacy records are deleted or trusted implicitly.
BEGIN;

ALTER TABLE topics ADD COLUMN IF NOT EXISTS last_activated_at TIMESTAMPTZ;

ALTER TABLE deals ADD COLUMN IF NOT EXISTS mission_id UUID REFERENCES missions(id);
CREATE UNIQUE INDEX IF NOT EXISTS deals_one_mission ON deals(mission_id) WHERE mission_id IS NOT NULL;
ALTER TABLE proof_attempts ADD COLUMN IF NOT EXISTS storage_path TEXT;
ALTER TABLE proof_attempts ADD COLUMN IF NOT EXISTS verifier_version TEXT;
ALTER TABLE missions ADD COLUMN IF NOT EXISTS active_proof_id UUID REFERENCES proof_attempts(id);

CREATE TABLE nglakoni_pipelines (
  account_id UUID PRIMARY KEY REFERENCES accounts(id),
  pipeline_id UUID NOT NULL UNIQUE REFERENCES pipelines(id),
  ngerti UUID NOT NULL REFERENCES pipeline_stages(id),
  ngroso UUID NOT NULL REFERENCES pipeline_stages(id),
  aksi UUID NOT NULL REFERENCES pipeline_stages(id),
  karya UUID NOT NULL REFERENCES pipeline_stages(id)
);
CREATE TABLE module_evaluations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  learner_id UUID NOT NULL REFERENCES learners(id),
  topic_id UUID NOT NULL REFERENCES topics(id),
  module_id TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','awaiting_answer','evaluating','passed','rejected','inconclusive','failed')),
  question TEXT, answer TEXT, feedback TEXT, result JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX module_evaluations_lookup ON module_evaluations(topic_id, content_hash, created_at DESC);
CREATE TABLE nglakoni_uploads (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  learner_id UUID NOT NULL REFERENCES learners(id), mission_id UUID NOT NULL REFERENCES missions(id),
  idempotency_key UUID NOT NULL,
  storage_path TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL CHECK (mime_type IN ('image/jpeg','image/png','image/webp')),
  byte_size INTEGER NOT NULL CHECK (byte_size > 0 AND byte_size <= 10485760),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + interval '1 hour',
  proof_id UUID REFERENCES proof_attempts(id),
  UNIQUE (learner_id, idempotency_key)
);
CREATE TABLE nglakoni_xp_ledger (
  mission_id UUID PRIMARY KEY REFERENCES missions(id),
  learner_id UUID NOT NULL REFERENCES learners(id), proof_id UUID NOT NULL REFERENCES proof_attempts(id),
  amount INTEGER NOT NULL CHECK (amount = 150), created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE nglakoni_provider_usage (
  provider TEXT NOT NULL, usage_date DATE NOT NULL DEFAULT CURRENT_DATE,
  requests INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (provider, usage_date)
);

ALTER TABLE nglakoni_pipelines ENABLE ROW LEVEL SECURITY;
ALTER TABLE module_evaluations ENABLE ROW LEVEL SECURITY;
ALTER TABLE nglakoni_uploads ENABLE ROW LEVEL SECURITY;
ALTER TABLE nglakoni_xp_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE nglakoni_provider_usage ENABLE ROW LEVEL SECURITY;
CREATE POLICY nglakoni_pipeline_read ON nglakoni_pipelines FOR SELECT TO authenticated
  USING (account_id = (SELECT account_id FROM profiles WHERE user_id = auth.uid()));
CREATE POLICY module_evaluation_read ON module_evaluations FOR SELECT TO authenticated USING (learner_id = current_learner_id());
CREATE POLICY nglakoni_upload_read ON nglakoni_uploads FOR SELECT TO authenticated USING (learner_id = current_learner_id());
CREATE POLICY nglakoni_xp_read ON nglakoni_xp_ledger FOR SELECT TO authenticated USING (learner_id = current_learner_id());
REVOKE ALL ON module_evaluations,nglakoni_uploads,nglakoni_xp_ledger,nglakoni_provider_usage,nglakoni_pipelines FROM anon,authenticated;
GRANT SELECT ON module_evaluations,nglakoni_uploads,nglakoni_xp_ledger,nglakoni_pipelines TO authenticated;
GRANT ALL ON module_evaluations,nglakoni_uploads,nglakoni_xp_ledger,nglakoni_provider_usage,nglakoni_pipelines TO service_role;

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES ('nglakoni-proofs','nglakoni-proofs',false,10485760,ARRAY['image/jpeg','image/png','image/webp']);
-- No public/browser storage write policies. Server issues scoped signed upload tokens.

CREATE FUNCTION nglakoni_module_hash(p_topic topics) RETURNS TEXT
LANGUAGE sql STABLE SET search_path=public AS $$
  SELECT md5(jsonb_build_object('id',m->>'id','title',m->>'title',
    'description',m->>'description','topic',p_topic.title,'outcome',p_topic.desired_outcome)::text)
  FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_topic.ai_modules)='array' THEN p_topic.ai_modules ELSE '[]'::jsonb END) m
  WHERE m->>'moduleNumber'='01' LIMIT 1
$$;

CREATE FUNCTION nglakoni_module_passed(p_topic topics) RETURNS BOOLEAN
LANGUAGE sql STABLE SET search_path=public AS $$
  SELECT EXISTS (SELECT 1 FROM module_evaluations e WHERE e.topic_id=p_topic.id
    AND e.learner_id=p_topic.learner_id AND e.content_hash=nglakoni_module_hash(p_topic) AND e.status='passed')
$$;

-- Legacy permissive RLS must not allow forging privileged state through PostgREST.
CREATE FUNCTION nglakoni_guard_browser() RETURNS TRIGGER LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF coalesce(auth.role(),'') NOT IN ('anon','authenticated') THEN
    IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;
  IF TG_TABLE_NAME='topics' THEN
    IF TG_OP='INSERT' THEN
      IF NEW.ai_modules IS NOT NULL THEN RAISE EXCEPTION 'Use the learning target API' USING ERRCODE='42501'; END IF;
    ELSIF TG_OP='UPDATE' AND NEW.ai_modules IS DISTINCT FROM OLD.ai_modules THEN
      RAISE EXCEPTION 'Module state is server managed' USING ERRCODE='42501';
    END IF;
  ELSIF TG_TABLE_NAME='deals' THEN
    IF TG_OP<>'INSERT' AND OLD.mission_id IS NOT NULL THEN RAISE EXCEPTION 'Mission deal is server managed' USING ERRCODE='42501'; END IF;
    IF TG_OP<>'DELETE' AND (NEW.mission_id IS NOT NULL OR EXISTS(SELECT 1 FROM nglakoni_pipelines WHERE pipeline_id=NEW.pipeline_id)) THEN
      RAISE EXCEPTION 'Mission deal is server managed' USING ERRCODE='42501';
    END IF;
  ELSIF TG_TABLE_NAME='pipeline_stages' THEN
    IF TG_OP<>'INSERT' AND EXISTS(SELECT 1 FROM nglakoni_pipelines WHERE pipeline_id=OLD.pipeline_id) THEN RAISE EXCEPTION 'Learning stages are server managed' USING ERRCODE='42501'; END IF;
    IF TG_OP<>'DELETE' AND EXISTS(SELECT 1 FROM nglakoni_pipelines WHERE pipeline_id=NEW.pipeline_id) THEN RAISE EXCEPTION 'Learning stages are server managed' USING ERRCODE='42501'; END IF;
  ELSE
    RAISE EXCEPTION 'Use the authenticated learning API' USING ERRCODE='42501';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
CREATE TRIGGER nglakoni_topic_guard BEFORE INSERT OR UPDATE ON topics FOR EACH ROW EXECUTE FUNCTION nglakoni_guard_browser();
CREATE TRIGGER nglakoni_deal_guard BEFORE INSERT OR UPDATE OR DELETE ON deals FOR EACH ROW EXECUTE FUNCTION nglakoni_guard_browser();
CREATE TRIGGER nglakoni_stage_guard BEFORE INSERT OR UPDATE OR DELETE ON pipeline_stages FOR EACH ROW EXECUTE FUNCTION nglakoni_guard_browser();
CREATE TRIGGER nglakoni_proof_guard BEFORE INSERT OR UPDATE OR DELETE ON proof_attempts FOR EACH ROW EXECUTE FUNCTION nglakoni_guard_browser();
CREATE TRIGGER nglakoni_mission_guard BEFORE INSERT OR UPDATE OR DELETE ON missions FOR EACH ROW EXECUTE FUNCTION nglakoni_guard_browser();

CREATE FUNCTION nglakoni_sync(p_topic UUID) RETURNS VOID LANGUAGE plpgsql SET search_path=public AS $$
DECLARE t topics; step INTEGER;
BEGIN
  SELECT * INTO STRICT t FROM topics WHERE id=p_topic;
  step := CASE WHEN NOT nglakoni_module_passed(t) THEN 1
    WHEN NOT EXISTS(SELECT 1 FROM reflections WHERE learner_id=t.learner_id AND topic_id=t.id) THEN 2 ELSE 3 END;
  UPDATE deals d SET stage_id=CASE
    WHEN p.status='verified' AND p.verifier_version='nglakoni-v1' THEN n.karya
    WHEN step=1 THEN n.ngerti WHEN step=2 THEN n.ngroso ELSE n.aksi END,
    status=CASE WHEN p.status='verified' AND p.verifier_version='nglakoni-v1' THEN 'won' ELSE 'open' END
  FROM missions m JOIN nglakoni_pipelines n ON true LEFT JOIN proof_attempts p ON p.id=m.active_proof_id
  WHERE d.mission_id=m.id AND d.account_id=n.account_id AND m.topic_id=t.id AND m.learner_id=t.learner_id;
END $$;

-- Every command revalidates identity/account in the same transaction; service role only.
CREATE FUNCTION nglakoni_command(p_user UUID,p_action TEXT,p_data JSONB DEFAULT '{}') RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE l UUID; a UUID; role_name TEXT; t topics; m missions; n nglakoni_pipelines; e module_evaluations;
  u nglakoni_uploads; p proof_attempts; result JSONB; module JSONB; h TEXT; sid UUID[]; pid UUID;
  i INTEGER; version_number INTEGER; proof_uuid UUID; job_uuid UUID; reflected BOOLEAN;
BEGIN
  SELECT learner_id INTO l FROM learner_auth_links WHERE auth_user_id=p_user AND revoked_at IS NULL ORDER BY verified_at DESC LIMIT 1;
  SELECT account_id,account_role::text INTO a,role_name FROM profiles WHERE user_id=p_user;
  IF l IS NULL OR a IS NULL THEN RAISE EXCEPTION 'Verified learner required' USING ERRCODE='42501'; END IF;
  IF p_action<>'context' AND role_name='viewer' THEN RAISE EXCEPTION 'Read-only account' USING ERRCODE='42501'; END IF;
  IF p_data ? 'topicId' THEN
    SELECT * INTO t FROM topics WHERE id=(p_data->>'topicId')::uuid AND learner_id=l;
  ELSIF p_data ? 'missionId' THEN
    SELECT tt.* INTO t FROM topics tt JOIN missions mm ON mm.topic_id=tt.id WHERE mm.id=(p_data->>'missionId')::uuid AND mm.learner_id=l AND tt.learner_id=l;
  ELSIF p_data ? 'uploadId' THEN
    SELECT tt.* INTO t FROM topics tt JOIN missions mm ON mm.topic_id=tt.id JOIN nglakoni_uploads uu ON uu.mission_id=mm.id WHERE uu.id=(p_data->>'uploadId')::uuid AND uu.learner_id=l AND tt.learner_id=l;
  ELSIF p_data ? 'proofAttemptId' THEN
    SELECT tt.* INTO t FROM topics tt JOIN missions mm ON mm.topic_id=tt.id JOIN proof_attempts pp ON pp.mission_id=mm.id WHERE pp.id=(p_data->>'proofAttemptId')::uuid AND pp.learner_id=l AND tt.learner_id=l;
  ELSIF p_data ? 'attemptId' THEN
    SELECT tt.* INTO t FROM topics tt JOIN module_evaluations ee ON ee.topic_id=tt.id WHERE ee.id=(p_data->>'attemptId')::uuid AND ee.learner_id=l AND tt.learner_id=l;
  ELSE
    SELECT * INTO t FROM topics WHERE learner_id=l AND status='active' ORDER BY last_activated_at DESC NULLS LAST,created_at DESC,id LIMIT 1;
  END IF;
  IF t.id IS NULL THEN
    IF p_action='context' AND p_data='{}'::jsonb THEN RETURN jsonb_build_object('topic',null); END IF;
    RAISE EXCEPTION 'Topic not found' USING ERRCODE='P0002';
  END IF;
  -- Serialize all topic transitions, including concurrent module answers/uploads.
  IF p_action<>'context' THEN SELECT * INTO t FROM topics WHERE id=t.id FOR UPDATE; END IF;
  h := nglakoni_module_hash(t);
  SELECT * INTO m FROM missions WHERE topic_id=t.id AND learner_id=l AND idempotency_key='nglakoni:v1:'||l||':'||t.id;
  IF p_data ? 'missionId' AND (m.id IS NULL OR m.id<>(p_data->>'missionId')::uuid) THEN RAISE EXCEPTION 'Mission not linked to this board' USING ERRCODE='P0002'; END IF;
  IF p_action='context' THEN
    SELECT * INTO e FROM module_evaluations WHERE topic_id=t.id AND learner_id=l AND content_hash=h ORDER BY created_at DESC,id DESC LIMIT 1;
    SELECT * INTO p FROM proof_attempts WHERE id=m.active_proof_id AND learner_id=l;
    RETURN jsonb_build_object('topic',to_jsonb(t),'mission',CASE WHEN m.id IS NULL THEN NULL ELSE to_jsonb(m) END,
      'deal',(SELECT to_jsonb(d) FROM deals d WHERE d.mission_id=m.id AND d.account_id=a),
      'modulePassed',nglakoni_module_passed(t),'moduleAttempt',CASE WHEN e.id IS NULL THEN NULL ELSE to_jsonb(e) END,
      'reflection',(SELECT to_jsonb(r) FROM reflections r WHERE r.topic_id=t.id AND r.learner_id=l ORDER BY created_at DESC LIMIT 1),
      'proof',CASE WHEN p.id IS NULL THEN NULL ELSE to_jsonb(p) END);
  END IF;

  IF p_action='initialize' THEN
    IF h IS NULL THEN
      UPDATE topics SET ai_modules=jsonb_build_array(
        jsonb_build_object('id',uuid_generate_v4(),'moduleNumber','01','moduleType','course','title','Pahami: '||t.title,'description',coalesce(t.description,t.title),'status','active','statusLabel','Siap Dimulai','typeLabel','MODUL 01'),
        jsonb_build_object('id',uuid_generate_v4(),'moduleNumber','02','moduleType','project','title','Praktik: '||t.title,'description',coalesce(t.desired_outcome,'Buat karya yang menerapkan konsep dan jelaskan hasilnya.'),'status','locked','statusLabel','Terkunci','typeLabel','MODUL 02'),
        jsonb_build_object('id',uuid_generate_v4(),'moduleNumber','03','moduleType','review','title','Ulas: '||t.title,'description','Uji kembali konsep setelah praktik.','status','locked','statusLabel','Terkunci','typeLabel','MODUL 03')) WHERE id=t.id;
    END IF;
    RETURN jsonb_build_object('initialized',true);
  END IF;

  IF p_action='start' THEN
    UPDATE topics SET status='active',last_activated_at=now() WHERE id=t.id;
    PERFORM pg_advisory_xact_lock(hashtextextended(a::text,0));
    SELECT * INTO n FROM nglakoni_pipelines WHERE account_id=a;
    IF n.account_id IS NULL THEN
      INSERT INTO pipelines(user_id,account_id,name) VALUES(p_user,a,'Nglakoni • Alur Belajar') RETURNING id INTO pid;
      sid := ARRAY[]::uuid[];
      FOR i IN 1..4 LOOP
        INSERT INTO pipeline_stages(pipeline_id,name,position,color) VALUES(pid,
          (ARRAY['01 Paham (Ngerti)','02 Refleksi (Ngroso)','03 Aksi Nyata (Nglakoni)','04 Karya Terverifikasi'])[i],i-1,'#496457') RETURNING id INTO proof_uuid;
        sid := array_append(sid,proof_uuid);
      END LOOP;
      INSERT INTO nglakoni_pipelines VALUES(a,pid,sid[1],sid[2],sid[3],sid[4]) RETURNING * INTO n;
    END IF;
    INSERT INTO missions(learner_id,topic_id,mission_type,title,description,status,idempotency_key)
    VALUES(l,t.id,'nglakoni_physical_proof',t.title,coalesce(t.desired_outcome,t.description),'in_progress','nglakoni:v1:'||l||':'||t.id)
    ON CONFLICT(idempotency_key) DO UPDATE SET title=excluded.title RETURNING * INTO m;
    IF EXISTS(SELECT 1 FROM deals WHERE mission_id=m.id AND account_id<>a) THEN RAISE EXCEPTION 'Mission belongs to another account' USING ERRCODE='42501'; END IF;
    INSERT INTO deals(user_id,account_id,pipeline_id,stage_id,mission_id,title,status,value)
    VALUES(p_user,a,n.pipeline_id,n.ngerti,m.id,t.title,'open',0) ON CONFLICT(mission_id) WHERE mission_id IS NOT NULL DO NOTHING;
    PERFORM nglakoni_sync(t.id);
    RETURN jsonb_build_object('missionId',m.id);
  END IF;

  IF p_action='module-question' THEN
    IF h IS NULL THEN RAISE EXCEPTION 'Initialize modules first' USING ERRCODE='23514'; END IF;
    SELECT * INTO e FROM module_evaluations WHERE topic_id=t.id AND content_hash=h AND status IN ('queued','awaiting_answer','evaluating','passed') ORDER BY created_at DESC LIMIT 1;
    IF e.id IS NULL THEN
      SELECT value INTO module FROM jsonb_array_elements(t.ai_modules) WHERE value->>'moduleNumber'='01' LIMIT 1;
      INSERT INTO module_evaluations(learner_id,topic_id,module_id,content_hash) VALUES(l,t.id,module->>'id',h) RETURNING * INTO e;
      INSERT INTO jobs(queue_name,task_type,payload) VALUES('nglakoni','module-question',jsonb_build_object('attemptId',e.id)) RETURNING id INTO job_uuid;
    END IF;
    RETURN to_jsonb(e)||jsonb_build_object('jobId',job_uuid);
  ELSIF p_action='module-answer' THEN
    SELECT * INTO e FROM module_evaluations WHERE id=(p_data->>'attemptId')::uuid AND learner_id=l AND topic_id=t.id FOR UPDATE;
    IF e.id IS NULL THEN RAISE EXCEPTION 'Attempt not found' USING ERRCODE='P0002'; END IF;
    IF e.content_hash IS DISTINCT FROM h THEN RAISE EXCEPTION 'Module content changed' USING ERRCODE='40001'; END IF;
    IF e.status IN ('evaluating','passed') AND e.answer=p_data->>'answer' THEN RETURN to_jsonb(e); END IF;
    IF e.status<>'awaiting_answer' THEN RAISE EXCEPTION 'Answer not expected' USING ERRCODE='40001'; END IF;
    IF length(trim(coalesce(p_data->>'answer',''))) NOT BETWEEN 10 AND 8000 THEN RAISE EXCEPTION 'Invalid answer' USING ERRCODE='23514'; END IF;
    UPDATE module_evaluations SET answer=p_data->>'answer',status='evaluating',updated_at=now() WHERE id=e.id RETURNING * INTO e;
    INSERT INTO jobs(queue_name,task_type,payload) VALUES('nglakoni','module-answer',jsonb_build_object('attemptId',e.id)) RETURNING id INTO job_uuid;
    RETURN to_jsonb(e)||jsonb_build_object('jobId',job_uuid);
  ELSIF p_action='reflect' THEN
    IF NOT nglakoni_module_passed(t) THEN RAISE EXCEPTION 'Complete module 01 first' USING ERRCODE='23514'; END IF;
    IF length(trim(coalesce(p_data->>'reflectionNotes',''))) NOT BETWEEN 1 AND 8000 THEN RAISE EXCEPTION 'Invalid reflection' USING ERRCODE='23514'; END IF;
    INSERT INTO reflections(learner_id,topic_id,reflection_notes,difficulty_rating,confidence_rating,energy_level)
    VALUES(l,t.id,p_data->>'reflectionNotes',(p_data->>'difficultyRating')::int,(p_data->>'confidenceRating')::int,(p_data->>'energyLevel')::int) RETURNING to_jsonb(reflections.*) INTO result;
    PERFORM nglakoni_sync(t.id); RETURN result;
  END IF;

  IF m.id IS NULL OR NOT EXISTS(SELECT 1 FROM deals WHERE mission_id=m.id AND account_id=a) THEN RAISE EXCEPTION 'Start this mission first' USING ERRCODE='23514'; END IF;
  IF p_data ? 'missionId' AND (p_data->>'missionId')::uuid<>m.id THEN RAISE EXCEPTION 'Mission not found' USING ERRCODE='P0002'; END IF;
  SELECT EXISTS(SELECT 1 FROM reflections WHERE topic_id=t.id AND learner_id=l) INTO reflected;
  IF NOT nglakoni_module_passed(t) OR NOT reflected THEN RAISE EXCEPTION 'Complete module and reflection first' USING ERRCODE='23514'; END IF;
  SELECT * INTO m FROM missions WHERE id=m.id FOR UPDATE;

  IF p_action='prepare' THEN
    IF m.status='completed' THEN RAISE EXCEPTION 'Mission already complete' USING ERRCODE='40001'; END IF;
    SELECT * INTO u FROM nglakoni_uploads WHERE learner_id=l AND idempotency_key=(p_data->>'idempotencyKey')::uuid;
    IF u.id IS NOT NULL THEN
      IF u.mission_id<>m.id OR u.mime_type<>p_data->>'mimeType' OR u.byte_size<>(p_data->>'size')::int THEN RAISE EXCEPTION 'Idempotency key conflict' USING ERRCODE='40001'; END IF;
    ELSE
      proof_uuid:=uuid_generate_v4();
      INSERT INTO nglakoni_uploads(id,learner_id,mission_id,idempotency_key,storage_path,mime_type,byte_size)
      VALUES(proof_uuid,l,m.id,(p_data->>'idempotencyKey')::uuid,l||'/'||m.id||'/'||proof_uuid,p_data->>'mimeType',(p_data->>'size')::int) RETURNING * INTO u;
    END IF;
    IF u.expires_at<now() THEN RAISE EXCEPTION 'Upload expired; prepare again with a new key' USING ERRCODE='40001'; END IF;
    RETURN to_jsonb(u);
  ELSIF p_action='submit' THEN
    SELECT * INTO u FROM nglakoni_uploads WHERE id=(p_data->>'uploadId')::uuid AND learner_id=l AND mission_id=m.id FOR UPDATE;
    IF u.id IS NULL THEN RAISE EXCEPTION 'Upload not found' USING ERRCODE='P0002'; END IF;
    IF u.proof_id IS NOT NULL THEN SELECT * INTO p FROM proof_attempts WHERE id=u.proof_id; RETURN to_jsonb(p); END IF;
    IF u.expires_at<now() THEN RAISE EXCEPTION 'Upload expired' USING ERRCODE='40001'; END IF;
    IF m.status='completed' THEN RAISE EXCEPTION 'Mission already complete' USING ERRCODE='40001'; END IF;
    IF NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='nglakoni-proofs' AND name=u.storage_path) THEN RAISE EXCEPTION 'File not uploaded' USING ERRCODE='23514'; END IF;
    SELECT coalesce(max(version),0)+1 INTO version_number FROM proof_attempts WHERE mission_id=m.id;
    INSERT INTO proof_attempts(mission_id,learner_id,version,media_url,media_type,storage_path,status)
    VALUES(m.id,l,version_number,u.storage_path,'image',u.storage_path,'uploaded') RETURNING * INTO p;
    UPDATE nglakoni_uploads SET proof_id=p.id WHERE id=u.id;
    UPDATE missions SET active_proof_id=p.id,status='awaiting_proof' WHERE id=m.id;
    INSERT INTO jobs(queue_name,task_type,payload) VALUES('nglakoni','proof-vision',jsonb_build_object('proofAttemptId',p.id,'version',p.version)) RETURNING id INTO job_uuid;
    PERFORM nglakoni_sync(t.id); RETURN to_jsonb(p)||jsonb_build_object('jobId',job_uuid);
  ELSIF p_action='proof-answer' THEN
    SELECT * INTO p FROM proof_attempts WHERE id=(p_data->>'proofAttemptId')::uuid AND learner_id=l AND mission_id=m.id FOR UPDATE;
    IF p.id IS NULL THEN RAISE EXCEPTION 'Proof not found' USING ERRCODE='P0002'; END IF;
    IF p.id<>m.active_proof_id OR p.version<>(p_data->>'version')::int THEN RAISE EXCEPTION 'Stale proof version' USING ERRCODE='40001'; END IF;
    IF p.socratic_answer=p_data->>'answer' THEN RETURN to_jsonb(p); END IF;
    IF p.status<>'awaiting_answer' OR p.socratic_answer IS NOT NULL THEN RAISE EXCEPTION 'Answer not expected' USING ERRCODE='40001'; END IF;
    IF length(trim(coalesce(p_data->>'answer',''))) NOT BETWEEN 10 AND 8000 THEN RAISE EXCEPTION 'Invalid answer' USING ERRCODE='23514'; END IF;
    UPDATE proof_attempts SET socratic_answer=p_data->>'answer',updated_at=now() WHERE id=p.id RETURNING * INTO p;
    INSERT INTO jobs(queue_name,task_type,payload) VALUES('nglakoni','proof-answer',jsonb_build_object('proofAttemptId',p.id,'version',p.version)) RETURNING id INTO job_uuid;
    RETURN to_jsonb(p)||jsonb_build_object('jobId',job_uuid);
  END IF;
  RAISE EXCEPTION 'Unknown action' USING ERRCODE='23514';
END $$;

CREATE FUNCTION nglakoni_claim(p_worker TEXT) RETURNS SETOF jobs
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  RETURN QUERY WITH candidate AS (
    SELECT id FROM jobs WHERE queue_name='nglakoni' AND run_at<=now()
      AND (status IN ('queued','retry') OR (status='processing' AND lock_until<now()))
    ORDER BY run_at,created_at LIMIT 1 FOR UPDATE SKIP LOCKED
  ) UPDATE jobs j SET status='processing',locked_by=p_worker,lock_until=now()+interval '180 seconds',attempts=attempts+1,updated_at=now()
    FROM candidate c WHERE j.id=c.id RETURNING j.*;
END $$;

-- Result persistence, stale-result protection and XP are one atomic transaction.
CREATE FUNCTION nglakoni_finish(p_job UUID,p_worker TEXT,p_lease INTEGER,p_result JSONB,p_retry BOOLEAN DEFAULT false) RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE j jobs; e module_evaluations; p proof_attempts; m missions; t topics; passed BOOLEAN; next_status TEXT;
BEGIN
  SELECT * INTO j FROM jobs WHERE id=p_job AND queue_name='nglakoni' FOR UPDATE;
  IF j.status<>'processing' OR j.locked_by IS DISTINCT FROM p_worker OR j.attempts<>p_lease OR j.lock_until<now() THEN RETURN false; END IF;
  IF p_retry AND j.attempts<j.max_attempts THEN
    UPDATE jobs SET status='retry',run_at=now()+make_interval(secs=>power(2,j.attempts)::int*10),locked_by=null,lock_until=null,error_details=p_result WHERE id=j.id;
    RETURN true;
  END IF;
  IF j.task_type LIKE 'module-%' THEN
    SELECT tt.* INTO t FROM topics tt JOIN module_evaluations ee ON ee.topic_id=tt.id WHERE ee.id=(j.payload->>'attemptId')::uuid FOR UPDATE OF tt;
    SELECT * INTO e FROM module_evaluations WHERE id=(j.payload->>'attemptId')::uuid FOR UPDATE;
    IF e.content_hash IS NOT DISTINCT FROM nglakoni_module_hash(t) AND e.status IN ('queued','evaluating') THEN
      IF p_result->>'status' IN ('inconclusive','failed') THEN next_status:=p_result->>'status';
      ELSIF j.task_type='module-question' AND length(trim(coalesce(p_result->>'question','')))>0 THEN next_status:='awaiting_answer';
      ELSIF j.task_type='module-answer' THEN
        passed:=coalesce((p_result->>'score')::numeric>=0.70 AND (p_result->>'confidence')::numeric>=0.70 AND (p_result->>'critical_misconception')::boolean=false,false);
        next_status:=CASE WHEN passed THEN 'passed' ELSE 'rejected' END;
      ELSE next_status:='inconclusive'; END IF;
      UPDATE module_evaluations SET status=next_status,question=coalesce(p_result->>'question',question),feedback=p_result->>'feedback',result=p_result,updated_at=now() WHERE id=e.id;
      IF next_status='passed' THEN
        UPDATE topics SET ai_modules=(SELECT jsonb_agg(CASE WHEN x->>'id'=e.module_id THEN x||'{"status":"completed","statusLabel":"Lulus evaluasi server"}'::jsonb
          WHEN x->>'moduleNumber'='02' THEN x||'{"status":"active","statusLabel":"Siap Praktik"}'::jsonb ELSE x END ORDER BY ord)
          FROM jsonb_array_elements(ai_modules) WITH ORDINALITY a(x,ord)),updated_at=now() WHERE id=t.id;
        PERFORM nglakoni_sync(t.id);
      END IF;
    END IF;
  ELSE
    SELECT tt.* INTO t FROM topics tt JOIN missions mm ON mm.topic_id=tt.id JOIN proof_attempts pp ON pp.mission_id=mm.id WHERE pp.id=(j.payload->>'proofAttemptId')::uuid FOR UPDATE OF tt;
    SELECT mm.* INTO m FROM missions mm JOIN proof_attempts pp ON pp.mission_id=mm.id WHERE pp.id=(j.payload->>'proofAttemptId')::uuid FOR UPDATE OF mm;
    SELECT * INTO p FROM proof_attempts WHERE id=(j.payload->>'proofAttemptId')::uuid FOR UPDATE;
    IF p.id=m.active_proof_id AND p.version=(j.payload->>'version')::int AND p.status IN ('uploaded','scanning','vision_processing','awaiting_answer') THEN
      next_status:=p_result->>'status';
      IF next_status NOT IN ('awaiting_answer','verified','rejected','inconclusive','failed') OR next_status IS NULL THEN next_status:='inconclusive'; END IF;
      IF next_status='verified' AND (j.task_type<>'proof-answer' OR p.status<>'awaiting_answer' OR p.socratic_answer IS NULL
        OR NOT nglakoni_module_passed(t) OR NOT EXISTS(SELECT 1 FROM reflections WHERE topic_id=t.id AND learner_id=t.learner_id)
        OR NOT coalesce((p_result->>'score')::numeric>=0.70 AND (p_result->>'confidence')::numeric>=0.70 AND (p_result->>'critical_misconception')::boolean=false,false)) THEN next_status:='inconclusive'; END IF;
      IF next_status='awaiting_answer' AND (j.task_type<>'proof-vision' OR coalesce(length(p_result->>'question'),0)=0
        OR NOT coalesce((p_result->'rubric'->>'visual_relevance')::numeric>=0.70 AND (p_result->'rubric'->>'confidence')::numeric>=0.70
        AND jsonb_array_length(p_result->'rubric'->'missing_requirements')=0,false)) THEN next_status:='inconclusive'; END IF;
      UPDATE proof_attempts SET status=next_status,ocr_text=coalesce(p_result->>'ocr_text',ocr_text),ocr_provider=coalesce(p_result->>'provider',ocr_provider),
        rubric_evaluation=coalesce(p_result->'rubric',rubric_evaluation),socratic_question=coalesce(p_result->>'question',socratic_question),
        rejection_reason=p_result->>'feedback',verifier_version=CASE WHEN next_status='verified' THEN 'nglakoni-v1' ELSE verifier_version END,updated_at=now() WHERE id=p.id;
      IF next_status='verified' THEN
        UPDATE missions SET status='completed',completed_at=now(),updated_at=now() WHERE id=m.id;
        INSERT INTO nglakoni_xp_ledger VALUES(m.id,p.learner_id,p.id,150,now()) ON CONFLICT(mission_id) DO NOTHING;
        UPDATE topics SET ai_modules=(SELECT jsonb_agg(CASE WHEN x->>'moduleNumber'='02' THEN x||'{"status":"completed","statusLabel":"Karya terverifikasi"}'::jsonb
          WHEN x->>'moduleNumber'='03' THEN x||'{"status":"active","statusLabel":"Siap Review"}'::jsonb ELSE x END ORDER BY ord)
          FROM jsonb_array_elements(ai_modules) WITH ORDINALITY a(x,ord)),updated_at=now() WHERE id=t.id;
      END IF;
      PERFORM nglakoni_sync(t.id);
    END IF;
  END IF;
  UPDATE jobs SET status=CASE WHEN p_retry THEN 'failed' ELSE 'completed' END,completed_at=now(),locked_by=null,lock_until=null,error_details=p_result WHERE id=j.id;
  RETURN true;
END $$;

CREATE FUNCTION nglakoni_reserve_quota(p_provider TEXT,p_limit INTEGER) RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE used INTEGER;
BEGIN
  IF p_limit<=0 OR p_provider NOT IN ('cloudflare','gemini','groq') THEN RETURN false; END IF;
  INSERT INTO nglakoni_provider_usage(provider,usage_date,requests) VALUES(p_provider,CURRENT_DATE,1)
    ON CONFLICT(provider,usage_date) DO UPDATE SET requests=nglakoni_provider_usage.requests+1 WHERE nglakoni_provider_usage.requests<p_limit RETURNING requests INTO used;
  RETURN used IS NOT NULL;
END $$;

REVOKE ALL ON FUNCTION nglakoni_command(UUID,TEXT,JSONB),nglakoni_claim(TEXT),nglakoni_finish(UUID,TEXT,INTEGER,JSONB,BOOLEAN),nglakoni_reserve_quota(TEXT,INTEGER),nglakoni_sync(UUID),nglakoni_module_hash(topics),nglakoni_module_passed(topics) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION nglakoni_command(UUID,TEXT,JSONB),nglakoni_claim(TEXT),nglakoni_finish(UUID,TEXT,INTEGER,JSONB,BOOLEAN),nglakoni_reserve_quota(TEXT,INTEGER),nglakoni_sync(UUID),nglakoni_module_hash(topics),nglakoni_module_passed(topics) TO service_role;
COMMIT;
