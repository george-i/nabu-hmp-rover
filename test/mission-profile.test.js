import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createMissionAccess } from '../mission-access.js';
import { loadMissionProfile, PROFILE_STORAGE_KEY, restoreMissionProfile, signInToMission, signOutOfMission } from '../src/mission-profile.js';

function memoryStorage() {
  const entries = new Map();
  return { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) };
}

const fields = { name: ' Ada ', age: '24', role: 'Researcher', password: 'a unique test password' };

async function startAccessServer(t, password) {
  const server = createMissionAccess(password).listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie;
  return async (path, options) => {
    const response = await fetch(`${base}${path}`, { ...options, headers: { ...options?.headers, ...(cookie ? { Cookie: cookie } : {}) } });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) {
      assert.match(setCookie, /HttpOnly/i);
      assert.match(setCookie, /SameSite=Strict/i);
      // Intentionally keep the original cookie on logout to verify server revocation.
      if (options?.method === 'POST') cookie = setCookie.split(';')[0];
    }
    return response;
  };
}

test('only the configured password starts a session and no password material is saved locally', async t => {
  const request = await startAccessServer(t, fields.password);
  const storage = memoryStorage();
  const legacy = { name: 'Ada', age: 24, role: 'Researcher', signedIn: true, salt: 'old', verifier: 'old' };
  storage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(legacy));
  const saved = loadMissionProfile(storage);
  assert.equal((await restoreMissionProfile(saved, { request })).signedIn, false);
  assert.match((await signInToMission({ ...fields, password: 'incorrect' }, storage, request)).error, /does not match/);
  assert.equal((await restoreMissionProfile(saved, { request })).signedIn, false);

  const { profile } = await signInToMission(fields, storage, request);
  assert.deepEqual(loadMissionProfile(storage), profile);
  assert.deepEqual(JSON.parse(storage.getItem(PROFILE_STORAGE_KEY)), { name: 'Ada', age: 24, role: 'Researcher', signedIn: true });
  assert.deepEqual(await restoreMissionProfile(profile, { request }), profile);
  const signedOut = { ...profile, signedIn: false };
  assert.deepEqual(await signOutOfMission(profile, request), signedOut);
  assert.deepEqual(await restoreMissionProfile(profile, { request }), signedOut);
});

test('empty configuration, invalid fields, and corrupt storage do not grant access', async t => {
  const request = await startAccessServer(t, '');
  const storage = memoryStorage();
  storage.setItem(PROFILE_STORAGE_KEY, 'broken data');
  assert.equal(loadMissionProfile(storage), null);
  for (const invalid of [{ name: ' ' }, { age: '1.5' }, { age: '0' }, { role: 'Admin' }, { password: '' }]) {
    assert.match((await signInToMission({ ...fields, ...invalid }, storage, request)).error, /Enter a name/);
  }
  assert.match((await signInToMission(fields, storage, request)).error, /not configured/);
  assert.equal(storage.getItem(PROFILE_STORAGE_KEY), 'broken data');
});

