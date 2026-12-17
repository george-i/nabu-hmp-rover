export const PROFILE_STORAGE_KEY = 'nabu-rover.profile.v1';
export const missionRoles = Object.freeze(['Student', 'Developer', 'Engineer', 'Researcher']);
const sessionPath = '/api/mission-session';

function readProfile(raw) {
  try {
    const profile = JSON.parse(raw);
    if (profile && typeof profile.name === 'string' && profile.name.trim()
      && Number.isSafeInteger(profile.age) && profile.age > 0 && missionRoles.includes(profile.role)
      && typeof profile.signedIn === 'boolean') {
      const { name, age, role, signedIn } = profile;
      return { name, age, role, signedIn };
    }
  } catch { /* Treat corrupt storage like a fresh profile. */ }
  return null;
}

export function loadMissionProfile(storage) {
  try { return readProfile((storage ?? globalThis.localStorage).getItem(PROFILE_STORAGE_KEY)); }
  catch { return null; }
}

export async function restoreMissionProfile(profile, { signal, request = globalThis.fetch } = {}) {
  if (!profile?.signedIn) return profile;
  try {
    const response = await request(sessionPath, { signal, cache: 'no-store' });
    if (response.ok && (await response.json()).signedIn === true) return profile;
  } catch { /* Without server confirmation, require sign-in again. */ }
  return { ...profile, signedIn: false };
}

export async function signInToMission({ name, age, role, password }, storage = globalThis.localStorage, request = globalThis.fetch) {
  name = name.trim();
  age = Number(age);
  if (!name || !Number.isSafeInteger(age) || age < 1 || !missionRoles.includes(role) || !password) {
    return { error: 'Enter a name, a whole-number age, a role, and a password.' };
  }
  const response = await request(sessionPath, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }),
  });
  if (response.status === 401) return { error: 'That does not match the app access password.' };
  if (response.status === 503) return { error: 'The app access password is not configured. Contact the app owner.' };
  if (response.status !== 204) return { error: 'Could not verify the app access password. Please try again.' };

  const profile = { name, age, role, signedIn: true };
  try { storage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile)); }
  catch (error) {
    await request(sessionPath, { method: 'DELETE' }).catch(() => {});
    throw error;
  }
  return { profile };
}

export async function signOutOfMission(profile, request = globalThis.fetch) {
  const response = await request(sessionPath, { method: 'DELETE' });
  if (response.status !== 204) throw new Error('Could not end the mission session');
  if (!profile) return null;
  const signedOut = { ...profile, signedIn: false };
  try { globalThis.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(signedOut)); }
  catch { /* The server session has already been revoked. */ }
  return signedOut;
}

