import { describe, it, expect } from 'vitest';

import {
  attachPhoneToLearner,
  reconcileWhatsAppIdentity,
  resolveActiveLearnerId,
  readLearnerWhatsApp,
  waIdHashFromPhone,
  WaIdentityConflictError,
} from './wa-identity';
import { makeFakeAdmin, type TestState } from './wa-test-client';

const LEARNER_A = '00000000-0000-0000-0000-00000000000a';
const LEARNER_B = '00000000-0000-0000-0000-00000000000b';
const AUTH_USER = '00000000-0000-0000-0000-0000000000u1';
const OTHER_USER = '00000000-0000-0000-0000-0000000000u2';

function hashFor(raw: string) {
  return waIdHashFromPhone(raw);
}

function baseState(overrides: Partial<TestState> = {}): TestState {
  return {
    links: [],
    identities: [],
    emails: { [AUTH_USER]: 'real@example.com' },
    ...overrides,
  };
}

describe('resolveActiveLearnerId', () => {
  it('returns the most recently verified, non-revoked link', async () => {
    const state = baseState({
      links: [
        { auth_user_id: AUTH_USER, learner_id: LEARNER_A, verified_at: '2026-01-01T00:00:00Z', revoked_at: null },
        { auth_user_id: AUTH_USER, learner_id: LEARNER_B, verified_at: '2026-09-01T00:00:00Z', revoked_at: null },
      ],
    });
    const admin = makeFakeAdmin(state);
    expect(await resolveActiveLearnerId(admin, AUTH_USER)).toBe(LEARNER_B);
  });

  it('skips revoked links', async () => {
    const state = baseState({
      links: [
        { auth_user_id: AUTH_USER, learner_id: LEARNER_B, verified_at: '2026-09-01T00:00:00Z', revoked_at: '2026-09-02T00:00:00Z' },
        { auth_user_id: AUTH_USER, learner_id: LEARNER_A, verified_at: '2026-01-01T00:00:00Z', revoked_at: null },
      ],
    });
    const admin = makeFakeAdmin(state);
    expect(await resolveActiveLearnerId(admin, AUTH_USER)).toBe(LEARNER_A);
  });

  it('returns null when the user has no link', async () => {
    const admin = makeFakeAdmin(baseState());
    expect(await resolveActiveLearnerId(admin, AUTH_USER)).toBeNull();
  });
});

describe('readLearnerWhatsApp', () => {
  it('returns the latest identity for the learner', async () => {
    const state = baseState({
      identities: [
        { id: 'i1', learner_id: LEARNER_A, wa_id_hash: hashFor('628111'), phone_number: '+628111', verified_at: null, created_at: '2026-01-01T00:00:00Z' },
        { id: 'i2', learner_id: LEARNER_A, wa_id_hash: hashFor('628222'), phone_number: '+628222', verified_at: null, created_at: '2026-09-01T00:00:00Z' },
      ],
    });
    const admin = makeFakeAdmin(state);
    expect((await readLearnerWhatsApp(admin, LEARNER_A)).phoneNumber).toBe('+628222');
  });

  it('returns null when the learner has no identity', async () => {
    const admin = makeFakeAdmin(baseState());
    expect((await readLearnerWhatsApp(admin, LEARNER_A)).phoneNumber).toBeNull();
  });
});

describe('attachPhoneToLearner', () => {
  it('inserts a new identity when the hash is free', async () => {
    const state = baseState();
    const admin = makeFakeAdmin(state);
    await attachPhoneToLearner(admin, LEARNER_A, '+6281234567890');

    expect(state.identities).toHaveLength(1);
    expect(state.identities[0].learner_id).toBe(LEARNER_A);
    expect(state.identities[0].wa_id_hash).toBe(hashFor('+6281234567890'));
    expect(state.identities[0].phone_number).toBe('+6281234567890');
  });

  it('updates the number when the hash already belongs to the same learner', async () => {
    const state = baseState({
      identities: [
        { id: 'i1', learner_id: LEARNER_A, wa_id_hash: hashFor('6281234567890'), phone_number: '6281234567890', verified_at: null, created_at: '2026-01-01T00:00:00Z' },
      ],
    });
    const admin = makeFakeAdmin(state);

    await attachPhoneToLearner(admin, LEARNER_A, '+6281234567890');

    expect(state.identities).toHaveLength(1);
    expect(state.identities[0].phone_number).toBe('+6281234567890');
  });

  it('refuses to overwrite an identity owned by another learner', async () => {
    const state = baseState({
      identities: [
        { id: 'i1', learner_id: LEARNER_B, wa_id_hash: hashFor('6281234567890'), phone_number: '+6281234567890', verified_at: null, created_at: '2026-01-01T00:00:00Z' },
      ],
    });
    const admin = makeFakeAdmin(state);

    await expect(
      attachPhoneToLearner(admin, LEARNER_A, '+6281234567890')
    ).rejects.toBeInstanceOf(WaIdentityConflictError);

    // Untouched — the number stays with its owner.
    expect(state.identities[0].learner_id).toBe(LEARNER_B);
  });
});

describe('reconcileWhatsAppIdentity', () => {
  it('reports connected when the session learner already owns an identity', async () => {
    const state = baseState({
      links: [{ auth_user_id: AUTH_USER, learner_id: LEARNER_A, verified_at: '2026-09-01T00:00:00Z', revoked_at: null }],
      identities: [
        { id: 'i1', learner_id: LEARNER_A, wa_id_hash: hashFor('6281234567890'), phone_number: '+6281234567890', verified_at: '2026-09-01T00:00:00Z', created_at: '2026-09-01T00:00:00Z' },
      ],
    });
    const admin = makeFakeAdmin(state);

    const result = await reconcileWhatsAppIdentity(admin, AUTH_USER, '+6281234567890');

    expect(result).toEqual({
      connected: true,
      phoneNumber: '+6281234567890',
      verifiedAt: '2026-09-01T00:00:00Z',
      learnerId: LEARNER_A,
    });
  });

  it('reports unlinked when there is no learner at all', async () => {
    const admin = makeFakeAdmin(baseState());
    const result = await reconcileWhatsAppIdentity(admin, AUTH_USER, '+6281234567890');
    expect(result.connected).toBe(false);
    expect(result.learnerId).toBeNull();
  });

  it('reports unlinked without a phone hint even when a misfiled row exists', async () => {
    const state = baseState({
      links: [{ auth_user_id: AUTH_USER, learner_id: LEARNER_A, verified_at: '2026-09-01T00:00:00Z', revoked_at: null }],
      identities: [
        { id: 'i1', learner_id: LEARNER_B, wa_id_hash: hashFor('6281234567890'), phone_number: '+6281234567890', verified_at: null, created_at: '2026-01-01T00:00:00Z' },
      ],
    });
    const admin = makeFakeAdmin(state);

    const result = await reconcileWhatsAppIdentity(admin, AUTH_USER, null);
    expect(result.connected).toBe(false);
    expect(result.reconciled).toBeUndefined();
  });

  it('re-attaches an orphaned identity to the session learner', async () => {
    const state = baseState({
      links: [{ auth_user_id: AUTH_USER, learner_id: LEARNER_A, verified_at: '2026-09-01T00:00:00Z', revoked_at: null }],
      // Identity filed under a learner with no auth link at all — the split
      // that left the panel reading "Offline".
      identities: [
        { id: 'i1', learner_id: LEARNER_B, wa_id_hash: hashFor('6281234567890'), phone_number: '+6281234567890', verified_at: null, created_at: '2026-01-01T00:00:00Z' },
      ],
    });
    const admin = makeFakeAdmin(state);

    const result = await reconcileWhatsAppIdentity(admin, AUTH_USER, '+6281234567890');

    expect(result.connected).toBe(true);
    expect(result.phoneNumber).toBe('+6281234567890');
    expect(result.learnerId).toBe(LEARNER_A);
    expect(result.reconciled).toBe(true);
    expect(state.identities[0].learner_id).toBe(LEARNER_A);
  });

  it('does not steal an identity owned by another real user', async () => {
    const state = baseState({
      links: [
        { auth_user_id: AUTH_USER, learner_id: LEARNER_A, verified_at: '2026-09-01T00:00:00Z', revoked_at: null },
        { auth_user_id: OTHER_USER, learner_id: LEARNER_B, verified_at: '2026-09-01T00:00:00Z', revoked_at: null },
      ],
      identities: [
        { id: 'i1', learner_id: LEARNER_B, wa_id_hash: hashFor('6281234567890'), phone_number: '+6281234567890', verified_at: null, created_at: '2026-01-01T00:00:00Z' },
      ],
      emails: { [AUTH_USER]: 'real@example.com', [OTHER_USER]: 'someone-else@example.com' },
    });
    const admin = makeFakeAdmin(state);

    const result = await reconcileWhatsAppIdentity(admin, AUTH_USER, '+6281234567890');

    expect(result.connected).toBe(false);
    expect(result.conflict).toBe(true);
    expect(state.identities[0].learner_id).toBe(LEARNER_B);
  });

  it('takes over an identity held only by an anonymous session', async () => {
    const state = baseState({
      links: [
        { auth_user_id: AUTH_USER, learner_id: LEARNER_A, verified_at: '2026-09-01T00:00:00Z', revoked_at: null },
        { auth_user_id: OTHER_USER, learner_id: LEARNER_B, verified_at: '2026-09-01T00:00:00Z', revoked_at: null },
      ],
      identities: [
        { id: 'i1', learner_id: LEARNER_B, wa_id_hash: hashFor('6281234567890'), phone_number: '+6281234567890', verified_at: null, created_at: '2026-01-01T00:00:00Z' },
      ],
      emails: { [AUTH_USER]: 'real@example.com', [OTHER_USER]: 'anon-abc@nomadic-compass.internal' },
    });
    const admin = makeFakeAdmin(state);

    const result = await reconcileWhatsAppIdentity(admin, AUTH_USER, '+6281234567890');

    expect(result.connected).toBe(true);
    expect(result.reconciled).toBe(true);
    expect(state.identities[0].learner_id).toBe(LEARNER_A);
    // The ephemeral link is retired so the real account owns the identity.
    expect(state.links[1].revoked_at).not.toBeNull();
  });
});
