(() => {
/* The key below is Supabase's publishable key. It is meant to be public;
   what each signed-in person may read or change is enforced by the database rules. */
const SB_URL = 'https://kmniisryvuzesorrecrd.supabase.co';
const SB_KEY = 'sb_publishable_cI7zt9yFSOhO_yepITuHzA_dDDyMvG0';
const SKEY = 'ignix_session_v1';
const CATS = ['SOLO BR','CLASH SQUAD','SOLO PER KILL','DUO PER KILL','LONE WOLF'];
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const val = id => ($(id)?.value ?? '').trim();
const whole = s => /^\d+$/.test(s) ? Number(s) : NaN;
try { localStorage.removeItem('ignix_demo_v1'); } catch (e) {}

/* ---------- server ---------- */
const readSession = () => { try { return JSON.parse(localStorage.getItem(SKEY)); } catch (e) { return null; } };
let session = readSession();
function setSession(s) {
  session = s;
  try { s ? localStorage.setItem(SKEY, JSON.stringify(s)) : localStorage.removeItem(SKEY); } catch (e) {}
}
const keep = d => setSession({access: d.access_token, refresh: d.refresh_token, exp: Date.now() + d.expires_in * 1000, uid: d.user.id, email: d.user.email});

async function http(path, {method = 'GET', body, token, headers = {}} = {}) {
  let res;
  try {
    res = await fetch(SB_URL + path, {
      method,
      headers: {apikey: SB_KEY, ...(token ? {Authorization: 'Bearer ' + token} : {}), ...(body ? {'Content-Type': 'application/json'} : {}), ...headers},
      body: body ? JSON.stringify(body) : undefined
    });
  } catch (e) { throw new Error('Cannot reach the server. Check your internet and try again.'); }
  let data = null;
  try { const t = await res.text(); data = t ? JSON.parse(t) : null; } catch (e) {}
  if (!res.ok) throw Object.assign(new Error(data?.msg || data?.message || data?.error_description || 'Something went wrong. Try again.'), {status: res.status, code: data?.error_code || data?.code});
  return data;
}

let refreshing = null;
function token(force) {
  session = readSession() || session;               // another open window may have refreshed it
  if (!session) return Promise.reject(Object.assign(new Error('Please log in again.'), {status: 401}));
  if (!force && session.exp - Date.now() > 60000) return Promise.resolve(session.access);
  refreshing ||= http('/auth/v1/token?grant_type=refresh_token', {method: 'POST', body: {refresh_token: session.refresh}})
    .then(d => { keep(d); return session.access; })
    .catch(e => { if ([400, 401, 403].includes(e.status)) { signedOut(); e.message = 'Please log in again.'; } throw e; })
    .finally(() => { refreshing = null; });
  return refreshing;
}
async function db(path, opts = {}) {
  try { return await http('/rest/v1/' + path, {...opts, token: await token()}); }
  catch (e) {
    if (e.status !== 401 || !session) throw e;
    return http('/rest/v1/' + path, {...opts, token: await token(true)});
  }
}
const rpc = (fn, body) => db('rpc/' + fn, {method: 'POST', body});
/* update/delete that fails loudly if the database rules let nothing through */
async function change(method, path, body) {
  const rows = await db(path, {method, body, headers: {Prefer: 'return=representation'}});
  if (!rows?.length) throw new Error('That was not allowed, or it has already changed. Refresh and try again.');
  return rows;
}

/* ---------- ui state ---------- */
const blank = () => ({me: null, admin: false, matches: [], mine: {}, players: {}, secrets: {}, tickets: [], board: {}, loaded: false});
let D = blank();
let screen = 'land', route = 'home', stack = [];
let cat = 'SOLO BR', esportsMode = false, etab = 'upcoming', mtab = 'upcoming', period = 'week';
let authMode = 'login', toastTimer = null, privateMatch = null, privateCode = '';

function show(id) {
  screen = id;
  ['land','login','main'].forEach(x => $(x).classList.toggle('hide', x !== id));
  window.scrollTo(0, 0);
}
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.remove('hide');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hide'), 3500);
}
function sheet(html) { $('sbody').innerHTML = html; $('sheet').classList.remove('hide'); }
const closeSheet = () => $('sheet').classList.add('hide');

/* ---------- data ---------- */
async function load() {
  await token();
  const uid = session.uid;
  const [me, adm, matches, mine, secrets, tickets] = await Promise.all([
    db(`profiles?id=eq.${uid}&select=*`),
    db(`admins?user_id=eq.${uid}&select=user_id`),
    db('matches?select=*&order=starts_at.desc&limit=200'),
    db(`entries?user_id=eq.${uid}&select=*&limit=1000`),
    db('match_secrets?select=match_id,code,room_id,room_pass&order=match_id.desc&limit=300'),
    db('tickets?select=*,profiles(name,ign)&order=created_at.desc&limit=100')
  ]);
  const admin = adm.length > 0, players = {};
  const loadedIds = new Set(matches.map(m => m.id));
  const missingIds = mine.map(e => e.match_id).filter(id => !loadedIds.has(id));
  let allMatches = matches;
  if (missingIds.length) {
    const extra = await db(`matches?id=in.(${missingIds.join(',')})&select=*&order=starts_at.desc`);
    allMatches = matches.concat(extra).sort((a, b) => new Date(b.starts_at) - new Date(a.starts_at));
  }
  if (admin) {
    const open = allMatches.filter(m => m.status === 'upcoming' || m.status === 'live').map(m => m.id);
    if (open.length) (await db(`entries?match_id=in.(${open.join(',')})&select=*&order=created_at.asc&limit=1000`))
      .forEach(e => (players[e.match_id] ||= []).push(e));
  }
  if (!session || session.uid !== uid) return;      // logged out while loading
  D = {
    me: me[0] || {id: uid, name: 'Player', ign: '', game_uid: '', team_name: '', team_members: ''},
    admin, players, tickets, board: D.board, loaded: true,
    matches: allMatches.slice().reverse(),
    mine: Object.fromEntries(mine.map(e => [e.match_id, e])),
    secrets: Object.fromEntries(secrets.map(s => [s.match_id, s]))
  };
}
const loadBoard = async p => { D.board[p] = await rpc('leaderboard', {p_days: {week: 7, month: 30, all: null}[p]}); };

/* reload from the server, then redraw; forms are left alone unless an action asks for it */
const LIVE = ['home', 'matches', 'board', 'profile', 'tokens'];
function saveAdminDrafts(skip = []) {
  const drafts = {ids: {}, res: {}};
  document.querySelectorAll('#view input[id], #view select[id], #view textarea[id]').forEach(el => {
    if (!skip.includes(el.id) && el.value !== el.defaultValue) drafts.ids[el.id] = el.value;
  });
  document.querySelectorAll('#view .res[data-entry]').forEach(row => {
    const id = row.dataset.entry;
    if (skip.includes('res-' + id)) return;
    const k = row.querySelector('.k')?.value || '', p = row.querySelector('.p')?.value || '';
    if (k || p) drafts.res[id] = {k, p};
  });
  return drafts;
}
function restoreAdminDrafts(drafts) {
  Object.entries(drafts.ids).forEach(([id, v]) => { const el = $(id); if (el) el.value = v; });
  Object.entries(drafts.res).forEach(([id, v]) => {
    const row = document.querySelector(`#view .res[data-entry="${id}"]`);
    if (!row) return;
    if (row.querySelector('.k')) row.querySelector('.k').value = v.k;
    if (row.querySelector('.p')) row.querySelector('.p').value = v.p;
  });
}
async function refresh(force, skipDrafts = []) {
  const keepDrafts = force && route === 'admin' ? saveAdminDrafts(skipDrafts) : null;
  try {
    await load();
    if (route === 'board') await loadBoard(period);
  } catch (e) { if (session) toast(e.message); }
  if (screen === 'main' && D.loaded && (force || LIVE.includes(route))) {
    render();
    if (keepDrafts && route === 'admin') restoreAdminDrafts(keepDrafts);
  }
}

/* ---------- helpers ---------- */
const find = id => D.matches.find(m => m.id === Number(id)) || (privateMatch?.id === Number(id) ? privateMatch : undefined);
const left = m => Math.max(0, m.slots - m.filled);
const av = (name, size = 40) => `<span class="av" style="width:${size}px;height:${size}px">${esc((Array.from(String(name).trim())[0] || 'P').toUpperCase())}</span>`;
function when(iso) {
  const d = new Date(iso), day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(d) - day(new Date())) / 864e5);
  const date = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : d.toLocaleDateString('en-IN', {day: 'numeric', month: 'short'});
  return `${date}, ${d.toLocaleTimeString('en-IN', {hour: 'numeric', minute: '2-digit'})}`;
}
const prizeText = m => [m.prize ? `₹${m.prize} pool` : '', m.per_kill ? `₹${m.per_kill}/kill` : ''].filter(Boolean).join(' · ') || 'Practice match';
const empty = (h, p) => `<div class="empty"><h4>${h}</h4><p>${p}</p></div>`;
const head = title => `<div class="subh"><button class="back" data-act="back" aria-label="Back">←</button>${title}</div>`;
const menuItem = (label, r) => `<button class="mit" data-act="nav" data-r="${r}"><span>${label}</span><span>›</span></button>`;
const coin = (n, lg) => `<span class="coin${lg ? ' lg' : ''}">C</span>${esc(n)}`;
const topbar = toggle => `<div class="top">
  <button class="ui" data-act="nav" data-r="profile">${av(D.me.name)}<span><small>Welcome back</small><strong>${esc(D.me.name)}</strong></span></button>
  <div class="tc">${toggle ? `<button class="esp ${esportsMode ? 'on' : ''}" data-act="toggleEsports" aria-pressed="${esportsMode}">Esports<span class="sw ${esportsMode ? 'on' : ''}"></span></button>` : ''}
  <button class="wb" data-act="nav" data-r="tokens" aria-label="Tokens" title="Tokens">🪙</button></div></div>`;

function card(m) {
  const j = D.mine[m.id], l = left(m);
  let label, cls = 'jb';
  if (m.status === 'cancelled') { label = 'CANCELLED'; cls = 'jb off'; }
  else if (m.status === 'done') { label = j ? (j.prize ? `WON ${j.prize}` : 'PLAYED') : 'ENDED'; cls = j ? 'jb done' : 'jb off'; }
  else if (j) { label = '✓ JOINED'; cls = 'jb done'; }
  else if (m.status === 'live') { label = 'LIVE'; cls = 'jb off'; }
  else if (!l) { label = 'FULL'; cls = 'jb off'; }
  else label = 'FREE JOIN';
  const mode = m.category.startsWith('DUO') ? 'DUO' : m.category === 'LONE WOLF' ? '1V1' : m.category === 'CLASH SQUAD' ? (m.slots % 2 === 0 ? `${m.slots / 2}V${m.slots / 2}` : 'CS') : 'SOLO';
  const pool = m.prize ? `<span class="pa" style="display:inline-flex;align-items:center;gap:5px">${coin(m.prize)}</span>${m.per_kill ? `<span>· ${m.per_kill}/kill</span>` : ''}` : m.per_kill ? `<span class="pa">${m.per_kill}/kill</span>` : `<span class="pa">Practice</span>`;
  return `<div class="mc">
    <div class="mt"><span>${mode}</span><span>${esc(m.map)}</span><span>${m.slots} SLOTS</span></div>
    <button class="mb" data-act="details" data-id="${m.id}">
      <span class="mi">
        <span class="mtitle">FREE FIRE MAX - ${esc(m.title)}</span>
        <span class="pr"><span>PRIZE POOL</span>${pool}</span>
        <span class="pb"><span class="pf" style="width:${Math.min(100, Math.round(m.filled / m.slots * 100))}%"></span></span>
        <span class="mf"><span>📋 #IGX${m.id}</span><span class="red">${l ? `${l} ${l === 1 ? 'spot' : 'spots'} left` : 'Full'}</span></span>
      </span>
      <span class="mw"><span class="mthumb">${m.category === 'LONE WOLF' ? '🐺' : '🎮'}</span><span class="mtime">📅 ${when(m.starts_at)}</span></span>
    </button>
    <button class="${cls}" data-act="join" data-id="${m.id}">${label}</button>
  </div>`;
}

function scrimCard(m) {
  const j = D.mine[m.id], l = left(m);
  const label = m.status === 'cancelled' ? 'Cancelled' : j ? '✓ Joined' : m.status === 'live' ? 'Live' : !l ? 'Full' : 'Register';
  const cls = j ? 'pill-btn done' : (m.status !== 'upcoming' || !l) ? 'pill-btn off' : 'pill-btn';
  const mode = m.category === 'CLASH SQUAD' ? 'SQUAD' : m.category.startsWith('DUO') ? 'DUO' : 'SOLO';
  return `<div class="scrim">
    <div class="scrim-art" data-act="details" data-id="${m.id}" role="button" tabindex="0"><span>${esc(m.map)} · #IGX${m.id}</span><strong>${esc(m.title)}</strong></div>
    <div class="scrim-body">
      <div class="scrim-top"><div class="mt" style="margin:0"><span>${mode}</span><span>1 MATCH</span></div><span class="muted">📅 ${when(m.starts_at)}</span></div>
      <div class="mtitle" style="margin-bottom:0">FREE FIRE - ${esc(m.title)}</div>
      <div class="scrim-stats">
        <div class="scrim-nums">
          <div><small>ENTRY</small><strong>FREE</strong></div>
          <div><small>PRIZE POOL</small><strong style="color:var(--p)">${m.prize ? coin(m.prize) : 'Practice'}</strong></div>
        </div>
        <button class="${cls}" data-act="join" data-id="${m.id}">${label}</button>
      </div>
      <span class="pb"><span class="pf" style="width:${Math.min(100, Math.round(m.filled / m.slots * 100))}%"></span></span>
      <div class="mf"><span>${m.filled}/${m.slots} joined</span><span class="red">${l ? `${l} ${l === 1 ? 'slot' : 'slots'} left` : 'Full'}</span></div>
    </div>
  </div>`;
}

/* ---------- views ---------- */
const V = {
  home() {
    if (esportsMode) {
      const list = D.matches.filter(m => !m.is_private && m.status === etab && ['CLASH SQUAD', 'DUO PER KILL'].includes(m.category));
      return topbar(true) +
        `<div class="lh2">${[['upcoming','Upcoming'],['live','Live']].map(([k, n]) => `<button class="tab ${k === etab ? 'act' : ''}" data-act="etab" data-v="${k}">${n}</button>`).join('')}</div>
        <button class="team-banner" data-act="nav" data-r="team"><span class="tb-ico">👥</span><span style="flex:1"><strong>Create your team</strong><small>Team name and up to 4 players to register for scrims</small></span><span style="color:var(--g);font-size:20px">›</span></button>
        <div class="list">${list.map(scrimCard).join('') || empty('No esports scrims here yet', D.admin ? 'Create a Clash Squad or Duo match from Profile → Admin panel.' : 'New squad scrims appear here as soon as the organiser adds them.')}</div>`;
    }
    const list = D.matches.filter(m => m.category === cat && !m.is_private && (m.status === 'upcoming' || m.status === 'live'));
    return topbar(true) + `<div class="tabs">${CATS.map(c => `<button class="tab ${c === cat ? 'act' : ''}" data-act="cat" data-v="${c}">${c}</button>`).join('')}</div>
      <div class="list">${list.map(card).join('') || empty('No matches here yet', D.admin ? 'Create one from Profile → Admin panel.' : 'New tournaments appear here as soon as the organiser adds them.')}</div>`;
  },
  matches() {
    const states = {upcoming: ['upcoming'], live: ['live'], played: ['done','cancelled']}[mtab];
    const list = D.matches.filter(m => D.mine[m.id] && states.includes(m.status));
    return topbar(false) + `<div class="tabs">${[['upcoming','Upcoming'],['live','Live'],['played','Played']].map(([k, n]) => `<button class="tab ${k === mtab ? 'act' : ''}" data-act="mtab" data-v="${k}">${n}</button>`).join('')}</div>
      ${list.length ? `<div class="list">${list.map(card).join('')}</div>` : empty('No matches here yet', 'Join a tournament from Home and it will show up here.')}`;
  },
  board() {
    const rows = D.board[period];
    const tabs = `<div class="lh2">${[['week','Weekly'],['month','Monthly'],['all','All time']].map(([k, n]) => `<button class="tab ${k === period ? 'act' : ''}" data-act="period" data-v="${k}">${n}</button>`).join('')}</div>`;
    if (!rows) return topbar(false) + tabs + empty('Loading…', '');
    if (!rows.length) return topbar(false) + tabs + empty('No results yet', 'Rankings appear after a match result is published.');
    const score = r => `${r.prize ? `${r.prize} tokens · ` : ''}${r.kills} kills`;
    const pod = i => rows[i] ? `<div class="pu">${i === 0 ? '<span>👑</span>' : `<span>#${i + 1}</span>`}${av(rows[i].name, i === 0 ? 72 : 58)}<strong>${esc(rows[i].name)}${rows[i].is_you ? ' (You)' : ''}</strong><span style="color:var(--grn)">${score(rows[i])}</span></div>` : '<div class="pu"></div>';
    return topbar(false) + tabs + `<div class="pod"><b>Top players</b><div class="muted">By tokens earned, then kills</div>
      <div class="pr2">${pod(1)}${pod(0)}${pod(2)}</div>
      ${rows.slice(3).map((r, i) => `<div class="rk"><b>${i + 4}</b>${av(r.name, 34)}<div>${esc(r.name)}${r.is_you ? ' (You)' : ''}<small>${score(r)}</small></div></div>`).join('')}</div>`;
  },
  tokens() {
    const joined = Object.values(D.mine);
    const total = joined.reduce((a, e) => a + e.prize, 0);
    const kills = joined.reduce((a, e) => a + e.kills, 0);
    const history = joined.slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).map(e => {
      const m = find(e.match_id);
      const title = m ? `#IGX${m.id} · ${esc(m.title)}` : `Match #IGX${e.match_id}`;
      const status = m ? m.status : 'played';
      return `<div class="tk-row"><div><strong>${title}</strong><small>${status} · ${e.kills} kills · ${when(e.created_at)}</small></div><span class="tk-amt ${e.prize ? '' : 'zero'}">${e.prize ? `+${e.prize}` : '0'}</span></div>`;
    }).join('');
    return head('Tokens') +
      `<div class="wc"><div class="muted" style="font-weight:700;letter-spacing:.04em">TOTAL TOKENS</div>
        <div class="tk-big">${coin(total, true)}</div>
        <div class="tk-grid">
          <div>Earned<strong>${coin(total)}</strong></div>
          <div>Kills<strong>${kills}</strong></div>
          <div>Matches<strong>${joined.length}</strong></div>
        </div></div>
      <div class="wc"><div class="note" style="margin:0">Every tournament is <b>free to enter</b>. Ignix Esports does not accept UPI deposits, entry fees, or cash withdrawals. Tokens shown here are non-cash rewards tracked from match results.</div></div>
      <div class="ml">${menuItem('📊 Leaderboard','board')}${menuItem('❓ Customer Support','support')}</div>
      <div class="wc"><b>Activity history</b>${history || `<div class="muted" style="margin-top:8px">No matches played yet. Join a free tournament to start earning tokens.</div>`}</div>`;
  },
  profile() {
    const u = D.me, joined = Object.values(D.mine);
    const tokens = joined.reduce((a, e) => a + e.prize, 0);
    return head('Profile') + `<div class="prof">${av(u.name, 78)}<div class="pn">${esc(u.name)}</div><div class="pt">${u.ign ? esc(u.ign) : 'No in-game name yet'}</div><div class="pp">✉️ ${esc(session?.email)}</div></div>
      <div class="bg">
        <button class="bb" data-act="nav" data-r="tokens"><small>Total tokens</small><span class="v">${coin(tokens)}</span></button>
        <button class="bb" data-act="nav" data-r="matches"><small>Matches joined</small><span class="v">${joined.length}</span></button>
      </div>
      <div class="ml">${menuItem('👤 Account Settings','settings')}${menuItem('👥 My Esports Team','team')}${menuItem('🏆 Join Private Tournament','private')}${menuItem('🪙 Tokens & History','tokens')}${menuItem('❓ Customer Support','support')}</div>
      <div class="ml">${D.admin ? menuItem('🛠 Admin panel','admin') : ''}<button class="mit" data-act="logout"><span>🚪 Log out</span><span>›</span></button></div>
      <p class="muted" style="text-align:center">Version 2.1.0</p>`;
  },
  settings() {
    const u = D.me;
    return head('Account Settings') + `<div class="wc">
        <label for="sname">Display name</label><input class="ain" id="sname" maxlength="24" value="${esc(u.name)}">
        <label for="sign">Free Fire MAX in-game name</label><input class="ain" id="sign" maxlength="24" value="${esc(u.ign)}">
        <label for="suid">Free Fire MAX UID</label><input class="ain" id="suid" inputmode="numeric" maxlength="12" value="${esc(u.game_uid)}">
        <button class="btn" data-act="saveProfile">Save</button></div>
      <div class="wc"><label for="npw">New password (at least 8 characters)</label><input class="ain" id="npw" type="password" autocomplete="new-password">
        <button class="btn alt" data-act="password">Change password</button></div>`;
  },
  team() {
    return head('My Esports Team') + `<div class="wc">
      <label for="tname">Team name</label><input class="ain" id="tname" maxlength="30" value="${esc(D.me.team_name)}">
      <label for="tmem">Members (one per line, up to 4)</label><textarea class="ain" id="tmem" maxlength="200">${esc(D.me.team_members)}</textarea>
      <button class="btn" data-act="saveTeam">Save team</button></div>`;
  },
  private() {
    return head('Join Private Tournament') + `<div class="wc"><label for="pcode">Tournament code</label><input class="ain" id="pcode" maxlength="12" autocapitalize="characters" placeholder="Enter code">
      <button class="btn" data-act="findPrivate">Find tournament</button></div>`;
  },
  support() {
    const own = D.tickets.filter(t => t.user_id === D.me.id);
    return head('Customer Support') + `<div class="wc">
        <label for="tsub">Subject</label><input class="ain" id="tsub" maxlength="60">
        <label for="tmsg">Message</label><textarea class="ain" id="tmsg" maxlength="500"></textarea>
        <button class="btn" data-act="ticket">Send to organiser</button></div>
      ${own.map(t => `<div class="wc"><b>${esc(t.subject)}</b><div class="muted">${t.reply ? 'Answered' : 'Open'}</div><div>${esc(t.message)}</div>${t.reply ? `<div class="note">Reply: ${esc(t.reply)}</div>` : ''}</div>`).join('')}`;
  },
  admin() {
    if (!D.admin) return head('Admin') + empty('Admins only', '');
    const field = (id, label, value = '', type = 'text') => `<label for="${id}">${label}</label><input class="ain" id="${id}" type="${type}" value="${value}">`;
    const small = (act, label, id, main) => `<button class="btn sm ${main ? '' : 'alt'}" data-act="${act}" data-id="${id}">${label}</button>`;
    const soon = new Date(Date.now() + 2 * 36e5); soon.setMinutes(0, 0, 0);
    const local = new Date(soon - soon.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
    const tickets = D.tickets.filter(t => !t.reply).map(t => `<div class="wc"><b>Ticket: ${esc(t.subject)}</b><div class="muted">From ${esc(t.profiles?.name)}${t.profiles?.ign ? ' · ' + esc(t.profiles.ign) : ''}</div><div>${esc(t.message)}</div><input class="ain" id="rep-${t.id}" placeholder="Your reply" aria-label="Reply" maxlength="500">${small('reply', 'Send reply', t.id, true)}</div>`).join('');
    const matches = D.matches.slice().sort((a, b) => b.id - a.id).map(m => {
      const s = D.secrets[m.id] || {}, list = D.players[m.id] || [];
      const names = list.map((e, i) => `<div class="muted">${i + 1}. ${esc(e.ign)} · UID ${esc(e.game_uid)}</div>`).join('') || '<div class="muted">No players yet</div>';
      let body = '';
      if (m.status === 'upcoming') body = `${names}<div class="row" style="margin-top:8px"><input class="ain" id="room-${m.id}" placeholder="Room ID" aria-label="Room ID" maxlength="40" value="${esc(s.room_id)}"><input class="ain" id="pass-${m.id}" placeholder="Password" aria-label="Room password" maxlength="40" value="${esc(s.room_pass)}"></div>
        <div class="row">${small('room', 'Save room', m.id)}${small('live', 'Start match', m.id, true)}${small('cancel', 'Cancel', m.id)}</div>${m.filled ? '' : `<div class="row" style="margin-top:8px">${small('remove', 'Delete', m.id)}</div>`}`;
      else if (m.status === 'live') body = `${list.map(e => `<div class="muted" style="margin-top:6px">${esc(e.ign)} · UID ${esc(e.game_uid)}</div><div class="row res" data-entry="${e.id}"><input class="ain k" type="number" inputmode="numeric" min="0" placeholder="Kills" aria-label="Kills by ${esc(e.ign)}"><input class="ain p" type="number" inputmode="numeric" min="0" placeholder="Prize ₹" aria-label="Prize for ${esc(e.ign)}"></div>`).join('') || names}
        <div class="row">${small('result', 'Publish result', m.id, true)}${small('cancel', 'Cancel', m.id)}</div>`;
      return `<div class="wc" data-match="${m.id}"><b>#IGX${m.id} · ${esc(m.title)}</b><div class="muted">${m.category} · ${m.status} · ${when(m.starts_at)} · ${m.filled}/${m.slots}${s.code ? ' · code ' + esc(s.code) : ''}</div><div style="margin-top:8px">${body}</div></div>`;
    }).join('');
    return head('Admin panel') + `<div class="wc"><b>Create match</b>
        ${field('a-title', 'Title')}
        <label for="a-cat">Category</label><select class="ain" id="a-cat">${CATS.map(c => `<option>${c}</option>`).join('')}</select>
        <div class="row"><div>${field('a-prize', 'Prize pool ₹', '0', 'number')}</div><div>${field('a-kill', 'Per kill ₹', '0', 'number')}</div></div>
        ${field('a-slots', 'Slots', '48', 'number')}
        ${field('a-time', 'Date and time', local, 'datetime-local')}
        ${field('a-code', 'Private code (leave blank for public)')}
        <div class="note">Entry is always free. Offer a prize only if you or a sponsor will pay it.</div>
        <button class="btn" data-act="create">Create match</button></div>
      ${tickets}${matches}`;
  }
};

function render() {
  if (!D.me) return;
  const x = document.querySelector('#view .tabs')?.scrollLeft || 0;
  $('view').innerHTML = V[route]();
  const tabs = document.querySelector('#view .tabs'); if (tabs) tabs.scrollLeft = x;
  document.querySelectorAll('.ni').forEach(b => b.classList.toggle('act', b.dataset.r === route));
}
function go(r) {
  if (['home','matches','board','profile'].includes(r)) stack = [];
  else if (r !== route) stack.push(route);
  if (r !== route && standalone()) history.pushState({}, '');   // lets the phone's back button work
  route = r; closeSheet(); render(); window.scrollTo(0, 0);
  refresh();
}

/* ---------- login ---------- */
function setAuth(mode) {
  authMode = mode;
  const up = mode === 'signup';
  $('authTitle').textContent = up ? 'Create your account' : 'Log in';
  $('authSub').textContent = up ? 'Free to join. No payment needed.' : 'Use your email and password.';
  $('nameRow').classList.toggle('hide', !up);
  $('pw').setAttribute('autocomplete', up ? 'new-password' : 'current-password');
  $('authBtn').textContent = up ? 'Create account' : 'Log in';
  $('swapText').textContent = up ? 'Already have an account?' : 'New here?';
  $('swapBtn').textContent = up ? 'Log in' : 'Create account';
  $('autherr').textContent = '';
}
const NOT_READY = 'Sign-up is not available right now. Please try again later.';
const TAKEN = 'That email already has an account. Tap Log in instead.';
async function submitAuth() {
  const email = val('em').toLowerCase(), password = $('pw').value, name = val('rname'), up = authMode === 'signup';
  const err = m => { $('autherr').textContent = m; };
  if (up && !name) return err('Enter your name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return err('Enter a valid email address.');
  if (password.length < (up ? 8 : 1)) return err(up ? 'Use at least 8 characters for the password.' : 'Enter your password.');
  err(''); $('authBtn').disabled = true;
  try {
    const d = up
      ? await http('/auth/v1/signup', {method: 'POST', body: {email, password, data: {name: name.slice(0, 24)}}})
      : await http('/auth/v1/token?grant_type=password', {method: 'POST', body: {email, password}});
    if (!d?.access_token) return err(TAKEN);   // the server hides whether an address is registered
    keep(d); $('pw').value = '';
    await enter();
  } catch (e) {
    err({
      invalid_credentials: 'Wrong email or password.',
      user_already_exists: TAKEN, over_request_rate_limit: 'Too many tries. Wait a minute and try again.',
      email_address_not_authorized: NOT_READY, over_email_send_rate_limit: NOT_READY, email_not_confirmed: NOT_READY
    }[e.code] || e.message);
  } finally { $('authBtn').disabled = false; }
}
async function enter() {
  D = blank(); route = 'home'; stack = [];
  show('main'); $('view').innerHTML = empty('Loading…', '');
  try { await load(); render(); }
  catch (e) {
    if (session) $('view').innerHTML = empty('Could not load', esc(e.message)) + '<div class="list"><button class="btn" data-act="retry">Try again</button><button class="btn alt" data-act="logout">Log out</button></div>';
    else toast(e.message);
  }
}
function signedOut() {
  setSession(null); D = blank(); privateMatch = null; privateCode = ''; closeSheet(); $('toast').classList.add('hide');
  setAuth('login'); show('login');
}

/* ---------- match actions ---------- */
function details(id) {
  const m = find(id); if (!m) return;
  const j = D.mine[m.id], s = D.secrets[m.id];
  sheet(`<h3>${esc(m.title)} · #IGX${m.id}</h3>
    <p>${m.category} · ${esc(m.map)}<br>📅 ${when(m.starts_at)}<br>Entry: Free · ${prizeText(m)}<br>Spots: ${m.filled} of ${m.slots} filled · Status: ${m.status}</p>
    ${j ? `<div class="note">You joined as <b>${esc(j.ign)}</b> (UID ${esc(j.game_uid)}).<br>${m.status === 'done' ? `Result: ${j.kills} kills${j.prize ? `, ₹${j.prize} won. The organiser pays prizes outside the app.` : '.'}` : m.status === 'cancelled' ? 'This match was cancelled.' : s?.room_id ? `Room ID: <b>${esc(s.room_id)}</b> · Password: <b>${esc(s.room_pass)}</b>` : 'The room ID and password appear here once the organiser adds them.'}</div>` : ''}
    <p class="muted">Rules: join with your own account, be in the room before the start time, and no hacks or teaming in solo matches.</p>
    ${!j && m.status === 'upcoming' && left(m) ? `<button class="btn" data-act="join" data-id="${m.id}">Join match</button>` : ''}`);
}
function join(id) {
  const m = find(id); if (!m) return;
  if (D.mine[m.id] || m.status !== 'upcoming' || !left(m)) return details(id);
  sheet(`<h3>Join ${esc(m.title)}</h3><p>Entry is free.</p>
    <label for="jign">Free Fire MAX in-game name</label><input class="ain" id="jign" maxlength="24" value="${esc(D.me.ign)}">
    <label for="juid">Free Fire MAX UID</label><input class="ain" id="juid" inputmode="numeric" maxlength="12" value="${esc(D.me.game_uid)}">
    <button class="btn" data-act="confirmJoin" data-id="${m.id}">Join free</button>`);
}

const POLICY = {
  privacy: ['Privacy Policy', 'We store your email, display name, in-game name, game UID, team, match entries, results and support messages in our database (run by Supabase, in Mumbai). The login service stores your password only in scrambled (hashed) form. Other players can see your display name, kills and prizes on the leaderboard. The organiser can see your match entries and support messages. To delete your account, send a support message.'],
  terms: ['Terms & Conditions', 'Every tournament is free to enter. No entry fee, deposit or bet is accepted. Prizes, when offered, come from the organiser or a sponsor and are paid outside the app. One account per player. No hacks, and no teaming in solo matches. The organiser’s result is final. Ignix Esports is not connected with Garena.'],
  refund: ['Refund Policy', 'Entry is free and the app takes no money, so there is nothing to refund.'],
  contact: ['Contact Us', 'Email: support@ignixesports.com']
};

/* ---------- actions ---------- */
const A = {
  download: () => { download(); },   // not awaited, so an unanswered install prompt cannot lock the button
  openLogin: () => { closeSheet(); if (session) enter(); else { setAuth('login'); show('login'); } },
  land: () => show('land'),
  top: () => window.scrollTo({top: 0, behavior: 'smooth'}),
  menu: () => sheet(`<h3>Menu</h3><button class="mit" data-act="openLogin"><span>${session ? 'Open App' : 'Log in / Sign up'}</span><span>›</span></button><button class="mit" data-act="download"><span>Download App</span><span>›</span></button>${Object.entries(POLICY).map(([k, [t]]) => `<button class="mit" data-act="policy" data-v="${k}"><span>${esc(t)}</span><span>›</span></button>`).join('')}`),
  policy: d => sheet(`<h3>${esc(POLICY[d.v][0])}</h3><p>${POLICY[d.v][1]}</p>`),
  close: closeSheet,
  swapAuth: () => setAuth(authMode === 'login' ? 'signup' : 'login'),
  retry: () => enter(),
  logout: async () => {
    const t = session?.access;
    signedOut(); if (!standalone()) show('land');
    if (t) await http('/auth/v1/logout?scope=local', {method: 'POST', token: t}).catch(() => {});
  },
  nav: d => go(d.r),
  back: () => { route = stack.pop() || 'home'; render(); window.scrollTo(0, 0); refresh(); },
  reload: async () => { await refresh(); toast('Updated'); },
  cat: d => { cat = d.v; render(); },
  toggleEsports: () => { esportsMode = !esportsMode; render(); },
  etab: d => { etab = d.v; render(); },
  mtab: d => { mtab = d.v; render(); },
  period: async d => { period = d.v; render(); await refresh(); },
  details: d => details(d.id),
  join: d => join(d.id),
  confirmJoin: async d => {
    const m = find(d.id); if (!m) return;
    const ign = val('jign'), uid = val('juid');
    if (ign.length < 2) return toast('Enter your in-game name');
    if (!/^\d{6,12}$/.test(uid)) return toast('UID should be 6 to 12 digits');
    try { await rpc('join_match', {p_match_id: m.id, p_ign: ign, p_uid: uid, p_code: m.is_private ? privateCode : null}); }
    catch (e) { await refresh(); throw e; }
    closeSheet(); await refresh(true); toast('You are in. See My Matches.');
  },
  saveProfile: async () => {
    const name = val('sname'), uid = val('suid');
    if (!name) return toast('Enter a display name');
    if (uid && !/^\d{6,12}$/.test(uid)) return toast('UID should be 6 to 12 digits');
    await change('PATCH', `profiles?id=eq.${D.me.id}`, {name, ign: val('sign'), game_uid: uid});
    await refresh(true); toast('Saved');
  },
  password: async () => {
    const password = $('npw').value;
    if (password.length < 8) return toast('Use at least 8 characters');
    await http('/auth/v1/user', {method: 'PUT', body: {password}, token: await token()});
    $('npw').value = ''; toast('Password changed');
  },
  saveTeam: async () => {
    const name = val('tname'), members = val('tmem');
    if (!name) return toast('Enter a team name');
    if (members.split('\n').filter(x => x.trim()).length > 4) return toast('A team can have up to 4 members');
    await change('PATCH', `profiles?id=eq.${D.me.id}`, {team_name: name, team_members: members});
    await refresh(true); toast('Team saved');
  },
  findPrivate: async () => {
    const code = val('pcode').toUpperCase();
    const rows = code ? await rpc('find_private', {p_code: code}) : [];
    if (!rows.length) return toast('No open tournament has that code');
    privateMatch = rows[0]; privateCode = code;
    join(privateMatch.id);
  },
  ticket: async () => {
    const subject = val('tsub'), message = val('tmsg');
    if (!subject || !message) return toast('Add a subject and a message');
    await db('tickets', {method: 'POST', body: {subject, message}});
    await refresh(true); toast('Sent to the organiser');
  },
  create: async () => {
    const title = val('a-title'), time = val('a-time'), code = val('a-code').toUpperCase(), cat = val('a-cat');
    const prize = whole(val('a-prize') || '0'), kill = whole(val('a-kill') || '0'), slots = whole(val('a-slots'));
    if (!title || !time) return toast('Add a title, date and time');
    if (Number.isNaN(prize) || Number.isNaN(kill) || !(slots >= 2 && slots <= 100)) return toast('Use whole numbers; slots from 2 to 100');
    if (cat === 'CLASH SQUAD' && slots % 2 !== 0) return toast('Clash Squad needs an even number of slots');
    if (code && !/^[A-Z0-9]{6,12}$/.test(code)) return toast('Private code: 6 to 12 letters or digits');
    await rpc('create_match', {p_category: cat, p_title: title.slice(0, 30), p_prize: prize, p_per_kill: kill, p_slots: slots, p_starts_at: new Date(time).toISOString(), p_code: code});
    await refresh(true, ['a-title', 'a-cat', 'a-prize', 'a-kill', 'a-slots', 'a-time', 'a-code']); toast('Match created');
  },
  room: async d => { await saveRoom(d.id); await refresh(true, ['room-' + d.id, 'pass-' + d.id]); toast('Room details saved'); },
  live: async d => {
    await saveRoom(d.id);
    await change('PATCH', `matches?id=eq.${d.id}&status=eq.upcoming`, {status: 'live'});
    await refresh(true, ['room-' + d.id, 'pass-' + d.id]); toast('Match is live');
  },
  result: async d => {
    const rows = [...document.querySelectorAll(`[data-match="${d.id}"] .res`)].map(r => ({
      entry_id: Number(r.dataset.entry), kills: whole(r.querySelector('.k').value || '0'), prize: whole(r.querySelector('.p').value || '0')
    }));
    if (rows.some(r => Number.isNaN(r.kills) || Number.isNaN(r.prize))) return toast('Use whole numbers for kills and prizes');
    await rpc('publish_result', {p_match_id: Number(d.id), p_results: rows});
    await refresh(true, rows.map(r => 'res-' + r.entry_id)); toast('Result published');
  },
  cancel: async (d, el) => {
    if (!el.dataset.sure) { el.dataset.sure = '1'; el.textContent = 'Tap again'; return; }
    await change('PATCH', `matches?id=eq.${d.id}&status=in.(upcoming,live)`, {status: 'cancelled'});
    await refresh(true); toast('Match cancelled');
  },
  remove: async (d, el) => {
    if (!el.dataset.sure) { el.dataset.sure = '1'; el.textContent = 'Tap again to delete'; return; }
    await change('DELETE', `matches?id=eq.${d.id}`);
    await refresh(true); toast('Match deleted');
  },
  reply: async d => {
    const reply = val('rep-' + d.id);
    if (!reply) return toast('Write a reply first');
    await change('PATCH', `tickets?id=eq.${d.id}`, {reply});
    await refresh(true, ['rep-' + d.id]); toast('Reply sent');
  }
};
const saveRoom = id => change('PATCH', `match_secrets?match_id=eq.${id}`, {room_id: val('room-' + id), room_pass: val('pass-' + id)});

/* ---------- events ---------- */
const busy = new Set();
async function run(el) {
  const name = el.dataset.act, lock = name + (el.dataset.id || '');
  if (!A[name] || busy.has(lock)) return;
  busy.add(lock);
  try { await A[name](el.dataset, el); }
  catch (e) { toast(e.message); }
  finally { busy.delete(lock); }
}
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (el) return run(el);
  if (e.target.id === 'sheet') closeSheet();
});
$('authForm').addEventListener('submit', e => { e.preventDefault(); if (!$('authBtn').disabled) submitAuth(); });
// Clash Squad is 4 against 4, so a match holds 8 players.
document.addEventListener('change', e => { if (e.target.id === 'a-cat') $('a-slots').value = e.target.value === 'CLASH SQUAD' ? '8' : '48'; });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });

/* keep match lists fresh while the app is open */
const auto = () => { if (screen === 'main' && session && !document.hidden && LIVE.includes(route) && D.loaded) refresh(); };
setInterval(auto, 30000);
document.addEventListener('visibilitychange', auto);

/* ---------- install ---------- */
const standalone = () => ['standalone','fullscreen'].some(m => matchMedia(`(display-mode: ${m})`).matches) || navigator.standalone === true;
let installEvent = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; });
window.addEventListener('appinstalled', () => { installEvent = null; closeSheet(); toast('Installed. Open Ignix Esports from your home screen.'); });

async function download() {
  closeSheet();
  if (installEvent) {
    const e = installEvent; installEvent = null;
    await e.prompt();
    const {outcome} = await e.userChoice;
    if (outcome === 'accepted') toast('Downloading. It will appear on your home screen.');
    return;
  }
  const steps = /iPhone|iPad|iPod/i.test(navigator.userAgent)
    ? '1. Open this page in Safari.<br>2. Tap the Share button.<br>3. Tap <b>Add to Home Screen</b>.'
    : '1. Open this page in Chrome.<br>2. Tap the ⋮ menu.<br>3. Tap <b>Install app</b> or <b>Add to Home screen</b>.';
  sheet(`<h3>Download Ignix Esports</h3><p>${steps}</p><p class="muted">Already installed? Open Ignix Esports from your home screen.</p>`);
}
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
window.addEventListener('popstate', () => {
  if (!standalone() || screen !== 'main') return;
  if (!$('sheet').classList.contains('hide')) closeSheet();
  else if (route !== 'home') run({dataset: {act: 'back'}});
});

/* ---------- start ---------- */
setAuth('login');
if (standalone()) {                     // opened from the home screen: go straight into the app
  $('loginBack').classList.add('hide');
  if (session) enter(); else show('login');
} else show('land');
})();
