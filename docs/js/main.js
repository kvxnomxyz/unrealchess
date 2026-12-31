import { restoreSession, getSession, onSession, clearSession, api } from './api.js';
import { h, fill, loadSprites, avatar, toast, icon } from './ui.js';
import { homePage, modesPage, setupPage, joinPage, gamesPage, profilePage, aboutPage, authDialog } from './pages.js';
import { adminPage } from './admin.js';
import { placementPage, onlinePage } from './ranked.js';
import { gamePage } from './game.js';

const root = document.getElementById('app'), account = document.getElementById('account'); let leave = null, shown = null;
const setTitle = t => { document.title = t ? t + ' | UnrealChess' : 'UnrealChess: chess, but not as you know it'; };
const ROUTES = [
  [/^\/?$/, homePage, ''], [/^\/modes$/, modesPage, 'Modes'], [/^\/play\/([a-z0-9-]+)$/, setupPage, 'New game'], [/^\/game\/([a-f0-9-]{36})$/, gamePage, 'Game'],
  [/^\/join\/([A-Fa-f0-9]{12})$/, joinPage, 'Join a game'], [/^\/placement$/, placementPage, 'Placement'], [/^\/online(?:\/((?:[a-z0-9-]+\/)?\d+\+\d+|[a-z0-9-]+))?$/, onlinePage, 'Play online'], [/^\/games$/, gamesPage, 'My games'], [/^\/profile$/, profilePage, 'Profile'], [/^\/about$/, aboutPage, 'About'], [/^\/admin$/, adminPage, 'Fair play']
];
export function navigate(hash, replace = false) {
  if (replace) { history.replaceState(null, '', hash); route(); } else if (location.hash === hash) route(); else location.hash = hash;
}
async function signOut() {
  try { await api('/v1/auth/logout', 'POST', {}); } catch { /* the local session is cleared regardless */ }
  clearSession(); navigate('#/');
}
function route() {
  const path = location.hash.slice(1) || '/', first = shown === null; leave?.(); leave = null; shown = path;
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  const hit = ROUTES.map(([re, page, title]) => [re.exec(path), page, title]).find(x => x[0]);
  root.className = hit ? hit[1].name : ''; for (const a of document.querySelectorAll('.top nav a, .rail>a:not(.rail-brand)')) { if (a.getAttribute('href') === '#' + path || (a.dataset.icon === 'globe' && /^\/(online|placement)/.test(path)) || (a.dataset.icon === 'play' && path.startsWith('/play/'))) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  if (!hit) { document.body.dataset.view = 'app'; setTitle('Not found'); fill(root, h('section', { class: 'empty page' }, h('h1', {}, 'Nothing on this square'), h('p', {}, 'The page does not exist.'), h('a', { class: 'btn primary', href: '#/' }, 'Go home'))); return; }
  document.body.dataset.view = hit[1] === homePage ? 'home' : hit[1] === gamePage ? 'game' : 'app'; setTitle(hit[2]); fill(root); leave = hit[1](root, hit[0][1], { navigate, setTitle, signOut }) || null;
  scrollTo({ top: 0, behavior: 'instant' });
  if (!first) root.focus({ preventScroll: true });
}
function paintAccount() {
  const s = getSession(); for (const a of document.querySelectorAll('[data-admin]')) a.hidden = !s?.account.admin;
  for (const box of [account, document.getElementById('rail-account')]) fill(box, s ? h('a', { class: 'me-link', href: '#/profile', 'aria-label': 'Profile: ' + s.account.username }, avatar(s.account), h('span', {}, s.account.username)) : h('button', { class: 'btn', type: 'button', onclick: () => authDialog() }, 'Sign in'));
}
onSession((s, reason) => { paintAccount(); if (reason === 'expired') { toast('Your session ended. Sign in again to carry on.', 'error'); authDialog('Your session ended. Sign in again to carry on.'); } });
document.getElementById('skip').addEventListener('click', e => { e.preventDefault(); root.focus(); });
for (const a of document.querySelectorAll('[data-icon]')) a.prepend(icon(a.dataset.icon));
restoreSession(); await loadSprites(); paintAccount(); addEventListener('hashchange', route); route();
