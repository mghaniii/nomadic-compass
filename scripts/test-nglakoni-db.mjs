// Executes the real migration/RPCs in PostgreSQL (PGlite), never a remote database.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let PGlite;
try { ({ PGlite } = require('@electric-sql/pglite')); }
catch { ({ PGlite } = require('../.next/nglakoni-db-test/node_modules/@electric-sql/pglite')); }
const db = new PGlite();
const core = await readFile(new URL('../supabase/migrations/024_nomadic_compass_core.sql', import.meta.url), 'utf8');
const base = await readFile(new URL('../supabase/migrations/001_initial_schema.sql', import.meta.url), 'utf8');
let assertions = 0;
async function query(sql, args = []) { return (await db.query(sql, args)).rows; }
async function command(user, action, data = {}) { return (await query('SELECT nglakoni_command($1,$2,$3) AS data', [user, action, data]))[0].data; }
async function rejects(fn, code) { await assert.rejects(fn, e => e.code === code); assertions++; }
function check(value, expected) { assert.deepEqual(value, expected); assertions++; }
function table(source, name) {
  const match = source.match(new RegExp(`CREATE TABLE IF NOT EXISTS ${name} \\([\\s\\S]*?\\n\\);`));
  assert.ok(match, `Missing table ${name}`);
  return match[0];
}
try {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth; CREATE SCHEMA storage;
    CREATE TABLE auth.users(id UUID PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    CREATE FUNCTION auth.role() RETURNS TEXT LANGUAGE sql AS $$ SELECT current_setting('request.jwt.claim.role',true) $$;
    CREATE FUNCTION uuid_generate_v4() RETURNS UUID LANGUAGE sql AS $$ SELECT gen_random_uuid() $$;
    CREATE TABLE accounts(id UUID PRIMARY KEY);
    CREATE TABLE profiles(user_id UUID PRIMARY KEY REFERENCES auth.users(id), account_id UUID REFERENCES accounts(id), account_role TEXT);
    CREATE TABLE contacts(id UUID PRIMARY KEY);
    CREATE TABLE conversations(id UUID PRIMARY KEY);
    CREATE TABLE storage.buckets(id TEXT PRIMARY KEY,name TEXT,public BOOLEAN,file_size_limit BIGINT,allowed_mime_types TEXT[]);
    CREATE TABLE storage.objects(id UUID DEFAULT gen_random_uuid(),bucket_id TEXT,name TEXT,metadata JSONB);
    GRANT USAGE ON SCHEMA public,auth TO authenticated,service_role;
  `);
  for (const name of ['learners','learner_auth_links','topics','missions','proof_attempts','jobs','reflections']) await db.exec(table(core, name));
  for (const name of ['pipelines','pipeline_stages','deals']) await db.exec(table(base, name));
  await db.exec(`ALTER TABLE deals ALTER COLUMN contact_id DROP NOT NULL;
    ALTER TABLE deals ADD COLUMN account_id UUID REFERENCES accounts(id);
    ALTER TABLE pipelines ADD COLUMN account_id UUID REFERENCES accounts(id);
    CREATE FUNCTION current_learner_id() RETURNS UUID LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
      SELECT learner_id FROM learner_auth_links WHERE auth_user_id=auth.uid() AND revoked_at IS NULL LIMIT 1 $$;`);
  await db.exec(await readFile(new URL('../supabase/migrations/027_topics_ai_modules.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/028_nglakoni_real_pipeline.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/029_socratic_deep_evaluation.sql', import.meta.url), 'utf8'));
  const user = randomUUID(), other = randomUUID(), learner = randomUUID(), otherLearner = randomUUID(), account = randomUUID(), topic = randomUUID(), otherTopic = randomUUID();
  await query('INSERT INTO auth.users VALUES ($1),($2)', [user, other]);
  await query('INSERT INTO accounts VALUES ($1)', [account]);
  await query("INSERT INTO profiles VALUES ($1,$3,'owner'),($2,$3,'agent')", [user, other, account]);
  await query("INSERT INTO learners(id,display_name) VALUES($1,'A'),($2,'B')", [learner, otherLearner]);
  await query('INSERT INTO learner_auth_links(auth_user_id,learner_id) VALUES($1,$2),($3,$4)', [user,learner,other,otherLearner]);
  await query("INSERT INTO topics(id,learner_id,title) VALUES($1,$2,'Rust & Memory Safety'),($3,$4,'Unrelated topic')", [topic,learner,otherTopic,otherLearner]);
  check((await command(user,'context',{topicId:topic})).modulePassed,false);
  check((await query('SELECT count(*)::int AS n FROM missions'))[0].n,0);
  await rejects(() => command(other,'context',{topicId:topic}), 'P0002');
  await rejects(() => command(user,'context',{topicId:randomUUID()}), 'P0002');
  await command(user,'initialize',{topicId:topic});
  const started = await command(user,'start',{topicId:topic});
  const mission = started.missionId;
  check((await command(user,'start',{topicId:topic})).missionId,mission);
  check((await query('SELECT count(*)::int AS n FROM deals'))[0].n,1);
  await rejects(() => command(user,'prepare',{missionId:mission,idempotencyKey:randomUUID(),size:32,mimeType:'image/png'}),'23514');
  await rejects(() => command(user,'reflect',{topicId:topic,reflectionNotes:'Belum lulus'}),'23514');
  const evaluation = await command(user,'module-question',{topicId:topic});
  check((await command(user,'module-question',{topicId:topic})).id,evaluation.id);
  async function claim(worker = 'test') { return (await query('SELECT * FROM nglakoni_claim($1)',[worker]))[0]; }
  async function finish(job, result, worker='test', retry=false) { return (await query('SELECT nglakoni_finish($1,$2,$3,$4,$5) AS ok',[job.id,worker,job.attempts,result,retry]))[0].ok; }
  // A dedicated worker must leave WhatsApp and future scheduled jobs untouched.
  await db.exec("INSERT INTO jobs(queue_name,task_type,payload) VALUES('default','process_inbound_webhook','{}'); INSERT INTO jobs(queue_name,task_type,payload,run_at) VALUES('nglakoni','module-question','{}',now()+interval '1 day');");
  let job = await claim();
  check(job.task_type,'module-question');
  check(await claim('worker-2'),undefined);
  check(await finish(job,{question:'Explain ownership and borrowing.'},'wrong-worker'),false);
  check(await finish(job,{question:'Explain ownership and borrowing.'}),true);
  check(await finish(job,{question:'Different question'}),false);
  const answer = 'Ownership prevents multiple mutable aliases; borrowing grants temporary access.';
  await command(user,'module-answer',{attemptId:evaluation.id,answer});
  await command(user,'module-answer',{attemptId:evaluation.id,answer});
  job=await claim();
  check(await finish(job,{score:0.9,confidence:0.9,critical_misconception:false,feedback:'Lulus'}),true);
  check((await command(user,'context',{topicId:topic})).modulePassed,true);
  await command(user,'reflect',{topicId:topic,reflectionNotes:'Saya memahami kepemilikan, ingin mencoba borrow checker.'});
  const key = randomUUID();
  const permit = await command(user,'prepare',{missionId:mission,idempotencyKey:key,size:32,mimeType:'image/png'});
  check((await command(user,'prepare',{missionId:mission,idempotencyKey:key,size:32,mimeType:'image/png'})).id,permit.id);
  await rejects(() => command(user,'prepare',{missionId:mission,idempotencyKey:key,size:33,mimeType:'image/png'}),'40001');
  await rejects(() => command(other,'submit',{uploadId:permit.id}),'P0002');
  await rejects(() => command(user,'submit',{uploadId:permit.id}),'23514');
  await query("INSERT INTO storage.objects(bucket_id,name) VALUES('nglakoni-proofs',$1)",[permit.storage_path]);
  const proof=await command(user,'submit',{uploadId:permit.id});
  check((await command(user,'submit',{uploadId:permit.id})).id,proof.id);
  job=await claim();
  // Lease expiry and reclaim fences an old worker even if its worker name is reused.
  await query("UPDATE jobs SET lock_until=now()-interval '1 second' WHERE id=$1",[job.id]);
  const reclaimed=await claim();
  check(reclaimed.id,job.id);
  check(await finish(job,{status:'verified'}),false);
  check(await finish(reclaimed,{status:'awaiting_answer',question:'Why does this borrow fail?',rubric:{visual_relevance:0.9,confidence:0.9,missing_requirements:[],detected_elements:['Rust code'],observations:'Compiler output matches project.'}}),true);
  await rejects(() => command(user,'proof-answer',{proofAttemptId:proof.id,version:999,answer}),'40001');
  await command(user,'proof-answer',{proofAttemptId:proof.id,version:proof.version,answer});
  await command(user,'proof-answer',{proofAttemptId:proof.id,version:proof.version,answer});
  job=await claim();
  check(await finish(job,{status:'verified',score:0.9,confidence:0.9,critical_misconception:false,feedback:'Lulus'}),true);
  check(await finish(job,{status:'verified',score:0.9,confidence:0.9,critical_misconception:false}),false);
  const final=await command(user,'context',{topicId:topic});
  check(final.proof.status,'verified'); check(final.mission.status,'completed');
  check((await query('SELECT sum(amount)::int AS xp FROM nglakoni_xp_ledger'))[0].xp,150);
  check((await query('SELECT status FROM deals WHERE mission_id=$1',[mission]))[0].status,'won');
  check(final.topic.ai_modules.find(m=>m.moduleNumber==='02').status,'completed');
  check(final.topic.ai_modules.find(m=>m.moduleNumber==='03').status,'active');
  // Dialog cepat hanya membuat job ketika menjadi kandidat lulus. Hermes worker
  // tetap menjadi satu-satunya pihak yang boleh menetapkan status passed.
  const socraticTopic=randomUUID();
  await query("INSERT INTO topics(id,learner_id,title) VALUES($1,$2,'Concurrency in Go')",[socraticTopic,learner]);
  await command(user,'initialize',{topicId:socraticTopic});
  async function recordTurn(version,completionCandidate,enqueue=true) {
    return (await query('SELECT socratic_record_turn($1,$2,$3,$4,$5,$6,$7,$8) AS data',[
      user,socraticTopic,version,'Penjelasan learner yang cukup panjang.','sokratis',
      [{role:'learner',text:'Penjelasan learner yang cukup panjang.',timestamp:new Date().toISOString()}],
      {completionCandidate,score:completionCandidate?0.9:0.5,confidence:0.9,critical_misconception:false,
        feedback:'Evaluasi cepat.',covered_subtopics:completionCandidate?['A','B']:[]},enqueue,
    ]))[0].data;
  }
  let turn=await recordTurn(0,false,false);
  check(turn.evaluationStatus,'idle');
  check((await query("SELECT count(*)::int AS n FROM jobs WHERE task_type='socratic-deep-evaluation'"))[0].n,0);
  turn=await recordTurn(1,true,true);
  check(turn.evaluationStatus,'queued');
  await rejects(()=>recordTurn(1,true,true),'40001');
  job=await claim('socratic-worker');
  check(job.task_type,'socratic-deep-evaluation');
  check((await query('SELECT socratic_finish_evaluation($1,$2,$3,$4,false) AS ok',[
    job.id,'socratic-worker',job.attempts,{score:0.9,confidence:0.9,critical_misconception:false,feedback:'Lulus mendalam.'}
  ]))[0].ok,true);
  check((await command(user,'context',{topicId:socraticTopic})).modulePassed,true);
  await query("SELECT hermes_worker_heartbeat('socratic-worker',$1)",[{version:'test'}]);
  const statusResult=(await query('SELECT socratic_status($1,$2) AS data',[user,socraticTopic]))[0].data;
  check(statusResult.evaluationStatus,'passed');
  check(statusResult.pendingJobs,0);
  // Hasil job versi lama tidak boleh menimpa dialog yang lebih baru.
  const staleTopic=randomUUID();
  await query("INSERT INTO topics(id,learner_id,title) VALUES($1,$2,'Versioned Dialogue')",[staleTopic,learner]);
  await command(user,'initialize',{topicId:staleTopic});
  async function recordStaleTurn(version,completionCandidate,enqueue) {
    return (await query('SELECT socratic_record_turn($1,$2,$3,$4,$5,$6,$7,$8) AS data',[
      user,staleTopic,version,'Jawaban untuk menguji version fence.','sokratis',
      [{role:'learner',text:'Jawaban untuk menguji version fence.'}],
      {completionCandidate,score:0.9,feedback:'Kandidat.',covered_subtopics:['A']},enqueue,
    ]))[0].data;
  }
  await recordStaleTurn(0,true,true);
  job=await claim('stale-worker');
  await recordStaleTurn(1,false,false);
  check((await query('SELECT socratic_finish_evaluation($1,$2,$3,$4,false) AS ok',[
    job.id,'stale-worker',job.attempts,{score:0.99,confidence:0.99,critical_misconception:false,feedback:'Stale pass'}
  ]))[0].ok,true);
  check((await command(user,'context',{topicId:staleTopic})).modulePassed,false);
  await recordStaleTurn(2,true,true);
  job=await claim('reject-worker');
  check((await query('SELECT socratic_finish_evaluation($1,$2,$3,$4,false) AS ok',[
    job.id,'reject-worker',job.attempts,{score:0.4,confidence:0.9,critical_misconception:false,feedback:'Belum cukup.'}
  ]))[0].ok,true);
  check((await command(user,'context',{topicId:staleTopic})).modulePassed,false);
  // Changing content invalidates a previously passed module, regardless of stored status.
  await query("UPDATE topics SET title='Changed learning goal' WHERE id=$1",[topic]);
  check((await command(user,'context',{topicId:topic})).modulePassed,false);
  // Test actual browser role permissions/triggers, not just service-side filtering.
  await db.exec('GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO authenticated;');
  await query("SELECT set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.role','authenticated',false)",[user]);
  await db.exec('SET ROLE authenticated');
  await rejects(()=>command(user,'start',{topicId:topic}),'42501');
  await rejects(()=>query("UPDATE deals SET status='won' WHERE mission_id=$1",[mission]),'42501');
  await rejects(()=>query("UPDATE topics SET ai_modules='[]' WHERE id=$1",[topic]),'42501');
  await rejects(()=>query("INSERT INTO nglakoni_xp_ledger(mission_id,learner_id,proof_id,amount) VALUES($1,$2,$3,150)",[randomUUID(),learner,proof.id]),'42501');
  check((await query('SELECT count(*)::int AS n FROM module_evaluations WHERE learner_id=$1',[otherLearner]))[0].n,0);
  await db.exec('RESET ROLE');
  await query("SELECT set_config('request.jwt.claim.role','service_role',false)");
  await query('UPDATE learner_auth_links SET revoked_at=now() WHERE auth_user_id=$1',[user]);
  await rejects(()=>command(user,'context',{topicId:topic}),'42501');
  console.log(`Nglakoni PostgreSQL integration: ${assertions} assertions passed.`);
} finally { await db.close(); }
