# Nomadic Compass Hermes Bridge

This package is the boundary between the durable queue and the official
NousResearch Hermes gateway. It owns runtime credentials; skills never receive
the gateway bearer key or a Supabase service-role key.

The bridge must submit only `socratic-deep-evaluation` runs, validate the five
model fields with `extra="forbid"`, attach trusted engine metadata, and call a
fenced Supabase RPC for persistence. It must not update business tables
directly or execute learner-supplied code.

The gateway contract is `POST /v1/runs`, `GET /v1/runs/{run_id}`, and
`POST /v1/runs/{run_id}/stop`. Run creation uses a deterministic
`Idempotency-Key` so a restart reuses the same Hermes run.