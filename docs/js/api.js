// The only place that talks to the UnrealChess Worker API.
export const API_BASE = String(window.UNREALCHESS_CONFIG?.apiBase || '').replace(/\/+$/, '');
const KEY = 'unrealchess.session';

export class ApiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

let session = null;
const listeners = new Set();
export const getSession = () => session;
export const onSession = fn => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = reason => listeners.forEach(fn => fn(session, reason));

const stores = () => { const s = []; for (const n of ['sessionStorage', 'localStorage']) { try { s.push(window[n]); } catch { /* storage blocked */ } } return s; };

export function restoreSession() {
  for (const store of stores()) {
    try {
      const s = JSON.parse(store.getItem(KEY));
      if (s?.token && s.expiresAt > Date.now()) { session = s; return; }
      store.removeItem(KEY);
    } catch { /* ignore a damaged entry */ }
  }
}
function writeSession(remember) {
  const [tab, device] = [window.sessionStorage, window.localStorage];
  try { (remember ? device : tab).setItem(KEY, JSON.stringify(session)); (remember ? tab : device).removeItem(KEY); } catch { /* memory only */ }
}
export function setSession(next, remember) {
  session = { ...next, remember: !!remember };
  writeSession(remember); clearAvatars(); emit('signed-in');
}
export function updateAccount(account) {
  if (!session) return;
  session.account = { ...session.account, ...account };
  writeSession(session.remember); emit('updated');
}
export function clearSession(reason = 'signed-out') {
  if (!session) return;
  session = null;
  for (const s of stores()) s.removeItem(KEY);
  clearAvatars(); emit(reason);
}

export async function request(path, method = 'GET', data, { raw, signal } = {}) {
  const headers = {}, token = session?.token;
  if (token) headers.Authorization = 'Bearer ' + token;
  let body;
  if (raw) { headers['Content-Type'] = raw.type; body = raw; }
  else if (data !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(data); }
  let res;
  try { res = await fetch(API_BASE + path, { method, headers, body, signal, cache: 'no-store' }); }
  catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new ApiError(0, 'offline', "Can't reach the UnrealChess server. Check your connection and try again.");
  }
  if (!res.ok) {
    let err = {};
    try { err = (await res.json()).error || {}; } catch { /* not JSON */ }
    // Only end the session if this request was made with the current token.
    if (res.status === 401 && token && token === session?.token) clearSession('expired');
    throw new ApiError(res.status, err.code || 'http_' + res.status, err.message || 'The server returned an error (' + res.status + ').');
  }
  return res;
}
export const api = async (path, method, data, opts) => (await request(path, method, data, opts)).json();

// Avatars need the bearer token, so they are fetched as bytes and shown as blob URLs.
const avatars = new Map();
export function avatarBlob(account, fresh = false) {
  if (!account?.avatarUrl || !session) return Promise.resolve(null);
  if (fresh) dropAvatar(account.id);
  if (!avatars.has(account.id)) {
    avatars.set(account.id, request(account.avatarUrl).then(r => r.blob()).then(b => URL.createObjectURL(b)).catch(() => null));
  }
  return avatars.get(account.id);
}
function dropAvatar(id) { avatars.get(id)?.then(u => u && URL.revokeObjectURL(u)); avatars.delete(id); }
function clearAvatars() { for (const id of [...avatars.keys()]) dropAvatar(id); }

let modesPromise = null, modes = null;
export function loadModes(retry = false) {
  if (retry) modesPromise = null;
  return modesPromise ??= (async () => {
    try { modes = { ...(await api('/v1/modes')), live: true }; }
    catch {
      // The catalogue still renders when the API is down, clearly marked as offline.
      modes = { ...(await (await fetch(new URL('./modes-fallback.json', import.meta.url))).json()), live: false };
      setTimeout(() => { modesPromise = null; }, 0);
    }
    return modes;
  })();
}
export const modeById = id => modes?.modes.find(m => m.id === id);
export const modeName = id => modeById(id)?.name || id;

// What the last online search asked for, so "Find a new opponent" can repeat it.
export const lastSearch = { mode: null };
export const POOL_NAME = { regular: 'Regular ELO', mod: 'Mod ELO' };

// A custom start position is not marked in the game record, so remember it for rematches in this tab.
export const rememberFen = (id, fen) => { try { sessionStorage.setItem('fen:' + id, fen); } catch { /* ignore */ } };
export const customFen = id => { try { return sessionStorage.getItem('fen:' + id); } catch { return null; } };
