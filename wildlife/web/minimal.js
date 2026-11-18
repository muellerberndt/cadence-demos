// The page as a visitor sees it: the world full window, a slim bar of what it is (its name,
// Browser or AWS, its time, the animals alive), play, speed and (an AWS world) its timeline at the
// bottom, the Director and the Story's captions as two toggles, export and import. A new world is
// two choices: a scenario, then where it lives: in this browser (the tab's own engine, alive only
// while it plays here) or on AWS (always on, several at once, checked in on from the list).
// The developer page (?dev=1) keeps every panel and tool.

const SCENARIOS = [
  ['default', 'Foragers', 'One family learns where the berries grow and how to get past the rocks.'],
  ['feast_fear', 'Feast and fear', 'Food comes in bursts at the huts; watch who learns the timing and who runs indoors when the ground rumbles.'],
  ['predprey', 'Grazers and hunters', 'Two lines that cannot interbreed; watch the two populations rise and fall in turn.'],
  ['predators', 'A hunter among them', 'One hunter bites whoever it sees; watch whether the animals learn to keep their distance.'],
  ['tornado', 'Tornadoes', 'Funnels sweep the ground from time to time; watch who makes it into a cave in time.'],
  ['herd', 'The herd', 'Big beasts pass on one route; watch whether animals gather to bring one down together.'],
  ['signs', 'Signs', 'A word set on a post stays there; watch whether warnings by the poison bushes reach those who come later.'],
  ['care', 'Young that need care', 'Newborns starve unless someone feeds them; watch who feeds whose young.'],
  ['seasons', 'Seasons', 'In winter the red berries turn poisonous; watch the animals change what they eat.'],
  ['seasons_storing', 'Storing for winter', 'Nothing fruits in winter but picked berries keep; watch for animals carrying food away to keep.'],
  ['winter_shelter', 'Winter shelter', 'Cold nights cost energy outside a ring of stones; watch for animals resting in shelters or building them.'],
  ['darkness', 'Long nights', 'At night the eyes reach a sixth as far; watch how the animals use their ears and calls in the dark.'],
  ['hazards', 'Hazards', 'Patches of ground hurt, and one of them wanders; watch the animals learn to keep out of them.'],
  ['two_to_open', 'Two to open', 'Some plants open only to two biting at once; watch for pairs that work together.'],
  ['obligate_mating', 'Courtship', 'Young come only from two animals that court; watch the pairs form.'],
  ['v2', 'Evolution v2', 'A large world of grazers and hunters with real extinction; watch lines split into species.'],
  ['v2_large', 'Evolution v2, large', 'The same at 120 by 120 metres, room for many species at once.'],
];

const G = '#f2c14e', T = '#3fc1a5', R = '#e5484d', I = '#7db7ff', D = '#8b94a7';
const s = (body) => `<svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const ICONS = {
  default: s(`<circle cx="16" cy="20" r="5" stroke="${R}"/><circle cx="25" cy="15" r="5" stroke="${I}"/><circle cx="24" cy="26" r="5" stroke="${R}"/><path d="M8 40h32" stroke="${D}"/><circle cx="36" cy="34" r="4" stroke="${G}"/>`),
  feast_fear: s(`<path d="M6 38V26l9-7 9 7v12z" stroke="${D}"/><path d="M12 38v-6h6v6" stroke="${D}"/><path d="M28 18l4 6 4-6 4 6" stroke="${R}"/><circle cx="34" cy="34" r="5" stroke="${T}"/>`),
  predprey: s(`<circle cx="15" cy="28" r="6" stroke="${T}"/><circle cx="34" cy="20" r="6" stroke="${R}"/><path d="M22 25l6-3" stroke="${D}"/><path d="M8 40h32" stroke="${D}"/>`),
  predators: s(`<circle cx="32" cy="24" r="7" stroke="${R}"/><path d="M26 22l-6-2M26 26l-6 2" stroke="${R}"/><circle cx="11" cy="16" r="3" stroke="${G}"/><circle cx="10" cy="32" r="3" stroke="${G}"/>`),
  tornado: s(`<path d="M8 10h32M12 17h24M16 24h16M19 31h10M22 38h4" stroke="${D}"/><path d="M38 38a5 5 0 1 0-6 0" stroke="${G}"/>`),
  herd: s(`<ellipse cx="12" cy="26" rx="7" ry="5" stroke="${D}"/><ellipse cx="26" cy="22" rx="7" ry="5" stroke="${D}"/><ellipse cx="38" cy="27" rx="6" ry="4" stroke="${D}"/><path d="M6 38h36" stroke="${G}" stroke-dasharray="3 4"/>`),
  signs: s(`<path d="M16 40V14" stroke="${D}"/><rect x="10" y="8" width="12" height="8" rx="2" stroke="${G}"/><path d="M28 18c3 2 3 6 0 8M33 15c5 4 5 12 0 16" stroke="${G}"/><circle cx="36" cy="38" r="3" stroke="${R}"/>`),
  care: s(`<circle cx="18" cy="24" r="8" stroke="${T}"/><circle cx="34" cy="30" r="4" stroke="${T}"/><circle cx="27" cy="25" r="2" stroke="${R}"/><path d="M8 40h32" stroke="${D}"/>`),
  seasons: s(`<path d="M24 8v32" stroke="${D}"/><circle cx="14" cy="22" r="6" stroke="${G}"/><path d="M34 14v16M27 18l14 8M27 26l14-8" stroke="${I}"/>`),
  seasons_storing: s(`<path d="M10 36h28l-4-10H14z" stroke="${D}"/><circle cx="20" cy="22" r="3" stroke="${R}"/><circle cx="28" cy="21" r="3" stroke="${I}"/><circle cx="24" cy="15" r="3" stroke="${R}"/>`),
  winter_shelter: s(`<circle cx="12" cy="32" r="3" stroke="${D}"/><circle cx="19" cy="26" r="3" stroke="${D}"/><circle cx="27" cy="26" r="3" stroke="${D}"/><circle cx="34" cy="32" r="3" stroke="${D}"/><circle cx="23" cy="34" r="3" stroke="${T}"/><path d="M36 8v10M31 11l10 4M31 15l10-4" stroke="${I}"/>`),
  darkness: s(`<path d="M30 10a14 14 0 1 0 8 22 11 11 0 0 1-8-22z" stroke="${I}"/><path d="M12 38c2-2 4-2 6 0" stroke="${G}"/>`),
  hazards: s(`<path d="M24 8l16 28H8z" stroke="${R}"/><path d="M24 18v9M24 31v1" stroke="${R}"/>`),
  two_to_open: s(`<circle cx="24" cy="16" r="6" stroke="${R}"/><circle cx="12" cy="32" r="5" stroke="${T}"/><circle cx="36" cy="32" r="5" stroke="${T}"/><path d="M16 28l4-6M32 28l-4-6" stroke="${D}"/>`),
  obligate_mating: s(`<circle cx="15" cy="20" r="6" stroke="${T}"/><circle cx="33" cy="20" r="6" stroke="${G}"/><circle cx="24" cy="35" r="4" stroke="${I}"/><path d="M19 26l3 5M29 26l-3 5" stroke="${D}"/>`),
  v2: s(`<path d="M24 42V28M24 28l-10-10M24 28l10-8M14 18l-4-8M14 18l4-8M34 20l6-6" stroke="${D}"/><circle cx="10" cy="10" r="2.5" stroke="${T}"/><circle cx="18" cy="10" r="2.5" stroke="${G}"/><circle cx="40" cy="14" r="2.5" stroke="${R}"/>`),
  v2_large: s(`<rect x="6" y="6" width="36" height="36" rx="4" stroke="${D}"/><path d="M24 38V26M24 26l-8-8M24 26l8-6" stroke="${D}"/><circle cx="16" cy="16" r="2.5" stroke="${T}"/><circle cx="33" cy="18" r="2.5" stroke="${R}"/><circle cx="24" cy="12" r="2.5" stroke="${G}"/>`),
};

const SPEEDS = [[1, '1x'], [2, '2x'], [5, '5x'], [10, '10x'], [20, '20x'], [1000, 'Max']];
const clock = (sec) => { sec = Math.max(0, Math.floor(sec || 0)); const h = Math.floor(sec / 3600); const m = Math.floor(sec / 60) % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}` : `${m}:${String(sec % 60).padStart(2, '0')}`; };
const money = (v) => `$${(v || 0).toFixed(2)}`;
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* a private window */ } } };

// Where a world runs besides this tab: AWS (the page server's /cloud/worlds, the developer's own
// setup) or a world server of one's own (wildlife/server: a URL and a token, kept in this browser).
// Both answer the same requests; a remote gives their addresses and headers.
function awsRemote() {
  return { kind: 'aws', label: 'AWS', url: (path) => `/cloud/worlds${path ? `/${path}` : ''}`, headers: {} };
}
function serverRemote(conf) {
  const base = conf.url.replace(/\/+$/, '');
  return {
    kind: 'server', label: 'Server', conf, headers: { Authorization: `Bearer ${conf.token}` },
    // a file the player fetches carries the token in its address (a fetch of the player's has no headers)
    url: (path, file) => `${base}/worlds${path ? `/${path}` : ''}${file ? `${path.includes('?') ? '&' : '?'}token=${encodeURIComponent(conf.token)}` : ''}`,
  };
}

export function mountMinimal(hooks) {
  const { state, $ } = hooks;
  const PUBLIC = !!hooks.public;  // the public demo: a server of one's own, no AWS
  const names = new Map(SCENARIOS.map(([k, n]) => [k, n]));
  const presets = new Set((state.manifest.presets || []).map((p) => p.name));
  const shown = SCENARIOS.filter(([k]) => presets.has(k));
  let current = null;  // {where: 'browser'|'aws'|'server', preset, name, world}
  const remotes = { aws: PUBLIC ? null : awsRemote(), server: null };
  const lists = { aws: null, server: null };  // each remote's answer to GET /worlds, or null
  let chosen = null;
  const kept = store.get('wild.server'); if (kept && kept.url && kept.token) remotes.server = serverRemote(kept);

  document.body.classList.add('minimal');
  const root = document.createElement('div'); root.id = 'minimal';
  const X = (text) => `data-explain="${text}" data-explain-mark="none"`;
  root.innerHTML = `
  <header class="m-top">
    <span class="m-brand" data-standalone><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M3 17h5l4-10 7 20 4-13h6"/></svg>wild</span>
    <b id="m-name" ${X('The world on screen: its scenario, or the name of the file it came from.')}>no world yet</b><span id="m-where" class="m-tag" ${X('Where this world runs: in this browser tab, or on a server (or AWS box) that keeps it running while nobody watches.')}></span>
    <span id="m-sky" class="m-sky" hidden></span><span id="m-time" class="m-num" ${X('The world’s own time. One moment is a fifth of a second: every animal senses, its brain settles on an action, and it acts.')}></span><span id="m-alive" class="m-num" ${X('The animals alive. Each was born with genes from its parent and a brain that keeps learning while it lives.')}></span>
    <span class="spacer"></span>
    <button id="m-story-toggle" type="button" aria-pressed="true" ${X('Shows or hides the Story: what happens in this world, newest first. Click a line to send the camera there.')}>Story</button>
    <button id="m-list" type="button" ${X(PUBLIC ? 'Connect a world server of your own and see the worlds it runs: each keeps living while nobody watches.' : 'The worlds that run on AWS or on a server of yours, with their time, speed and cost: watch, stop or delete each.')}>${PUBLIC ? 'Server' : 'Worlds'} <span id="m-count"></span></button>
    <button id="m-new" type="button" ${X('Starts a new world: choose a scenario, then where it lives.')}>New world</button>
    <a class="m-help" data-help href="help.html" target="_blank" rel="noopener" ${X('Everything this page shows, in full: the animals, their brains, evolution, the scenarios, servers, the numbers and the limits.')}>help</a>
  </header>
  <div class="m-caption" id="m-caption" aria-live="polite"></div>
  <aside class="m-story" id="m-story" aria-label="Story">
    <div class="m-story-head"><b>Story</b><span class="m-dim">newest first · click a line to go there</span><button type="button" class="m-x" id="m-story-close" aria-label="Hide the Story">×</button></div>
    <ol id="m-story-lines"></ol>
    <p class="m-dim" id="m-story-empty">What happens in this world is written here as it happens.</p>
  </aside>
  <footer class="m-bottom">
    <span id="m-play-slot"></span>
    <div class="segmented" role="group" aria-label="Speed" id="m-speeds" ${X('How fast the world runs, in times its own clock. Max: as fast as the machine it runs on goes. On a server the speed is set on the server, and the page plays the world at it.')}>${SPEEDS.map(([v, l]) => `<button type="button" data-speed="${v}" aria-pressed="${v === 1}">${l}</button>`).join('')}</div>
    <span id="m-rate" class="m-num"></span>
    <div id="m-timeline" class="m-timeline" ${X('A server world’s frames: the bar is what has arrived, the mark where you are. Click to go back in time; Live follows the newest frames again.')}></div>
    <span class="spacer"></span>
    <span id="m-director-slot"></span><span id="m-sound-slot"></span>
    <button id="m-captions" type="button" aria-pressed="true" ${X('Shows each new line of the Story over the world for a few seconds (where the Story sidebar is hidden).')}>Captions</button>
    <button id="m-export" type="button" disabled ${X('Saves this world as a population file (.wild): the ground, every animal’s genes and its brain with what it has learned.')}>Export</button>
    <label class="file" ${X('Opens a population file (.wild): in this browser, or on a server, where it lives on from the moment it was saved.')}>Import<input id="m-file" type="file" accept=".wild" hidden></label>
  </footer>
  <div class="m-sheet" id="m-picker" hidden>
    <div class="m-card-box">
      <div class="m-head"><h2 id="m-step">Wild</h2><button type="button" class="m-x" id="m-picker-close" aria-label="Close">×</button></div>
      <div class="m-where m-start" id="m-start">
        <button type="button" class="m-place" id="m-run-here"><b>Run it here</b><span>Choose a scenario and watch it live in this tab: every animal’s brain runs in your browser.</span></button>
        <button type="button" class="m-place" id="m-replay"><b>Watch a replay</b><span>Cuts of things that happened in worlds like these, played like a video with chapters.</span></button>
      </div>
      <div class="m-grid" id="m-cards" hidden></div>
      <div class="m-grid m-replays" id="m-replays" hidden></div>
      <button type="button" class="m-back" id="m-start-back" hidden>Back</button>
      <p class="m-dim m-power" id="m-power">Worlds that keep running while nobody watches: <a href="#" id="m-power-link">connect a world server of your own</a>.</p>
      <div class="m-where" id="m-where-step" hidden>
        <button type="button" class="m-place" id="m-browser"><b>Browser</b><span>Runs in this tab while you watch it; one at a time.</span></button>
        <button type="button" class="m-place" id="m-aws" disabled hidden><b>AWS</b><span id="m-aws-note">Checking AWS…</span></button>
        <button type="button" class="m-place" id="m-server"><b>Server</b><span id="m-server-note">Connect a server of your own first.</span></button>
        <button type="button" class="m-back" id="m-back">Back</button>
      </div>
    </div>
  </div>
  <div class="m-sheet" id="m-worlds" hidden>
    <div class="m-card-box">
      <div class="m-head"><h2>${PUBLIC ? 'Your world server' : 'Your worlds'}</h2><span id="m-total" class="m-dim"></span><button type="button" class="m-x" id="m-worlds-close" aria-label="Close">×</button></div>
      <div class="m-connect" id="m-connect">
        <label>Server <input id="m-server-url" type="url" placeholder="https://wild.example.org" spellcheck="false"></label>
        <label>Token <input id="m-server-token" type="password" placeholder="printed by the server at its start" spellcheck="false"></label>
        <button type="button" id="m-server-connect">Connect</button><button type="button" id="m-server-forget">Disconnect</button>
        <span id="m-server-state" class="m-dim"></span>
      </div>
      <div id="m-rows-server" class="m-rows"></div>
      <div id="m-rows-aws" class="m-rows"></div>
      <p class="m-dim" id="m-worlds-note">${PUBLIC ? 'A world server (wildlife/server, a Docker image) runs worlds that keep living while nobody watches, several at once. Its address and token stay in this browser.' : 'A world on AWS or on your server runs until you stop it, also with this page closed.'}</p>
    </div>
  </div>
  <div class="m-sheet" id="m-import" hidden>
    <div class="m-card-box m-small">
      <div class="m-head"><h2>Open <span id="m-import-name"></span></h2><button type="button" class="m-x" id="m-import-close" aria-label="Close">×</button></div>
      <div class="m-where">
        <button type="button" class="m-place" id="m-import-browser"><b>In the browser</b><span>It lives on in this tab while you watch.</span></button>
        <button type="button" class="m-place" id="m-import-server" disabled><b>On your server</b><span>It lives on there, also while nobody watches.</span></button>
        <button type="button" class="m-place" id="m-import-aws" disabled hidden><b>On AWS</b><span>It lives on, always on, on an AWS box.</span></button>
      </div>
    </div>
  </div>`;
  document.body.appendChild(root);
  $('m-play-slot').appendChild($('play')); $('m-director-slot').appendChild($('director')); $('m-sound-slot').appendChild($('sound'));
  $('sound').setAttribute('data-explain', 'Lets you hear the animals talk: the calls of the animal the camera follows and what it hears, each word in the voice its body gives it. Sound starts with your first click on the page; the choice is kept in this browser.');
  $('play').disabled = true;

  // -- the scenario cards -------------------------------------------------------------------------
  for (const [key, name, about] of shown) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'm-card'; b.dataset.preset = key;
    b.innerHTML = `${ICONS[key] || ''}<b></b><span></span>`; b.querySelector('b').textContent = name; b.querySelector('span').textContent = about;
    b.onclick = () => {
      chosen = key;
      if (PUBLIC && !lists.server && !lists.aws) { picker(false); openBrowser(key); return; }  // only here: no second question
      view('where'); $('m-step').textContent = `${name}: where should it live?`;
    };
    $('m-cards').appendChild(b);
  }
  // the sheet's views: the start (run it here, or a replay), the scenarios, where it lives, the replays
  function view(name) {
    for (const [id, v] of [['m-start', 'start'], ['m-cards', 'cards'], ['m-where-step', 'where'], ['m-replays', 'replays']]) $(id).hidden = v !== name;
    $('m-start-back').hidden = name === 'start' || name === 'where';
    $('m-power').hidden = !PUBLIC || !(name === 'start' || name === 'cards');  // a server of one's own: for those who want it
    $('m-step').textContent = { start: 'Wild', cards: 'Choose a scenario', replays: 'Watch a replay' }[name] || $('m-step').textContent;
  }
  const picker = (open) => {
    $('m-picker').hidden = !open; view(catalogue.length ? 'start' : 'cards');
    $('m-picker-close').hidden = !current;
    if (open) refresh();
  };
  $('m-new').onclick = () => picker(true);
  $('m-picker-close').onclick = () => picker(false);
  $('m-back').onclick = () => view('cards');
  $('m-start-back').onclick = () => view('start');
  $('m-run-here').onclick = () => view('cards');
  $('m-replay').onclick = () => view('replays');
  $('m-power-link').onclick = (e) => { e.preventDefault(); picker(false); openWorlds(); };
  $('m-browser').onclick = async () => { const p = chosen; picker(false); await openBrowser(p); };
  async function startOn(kind, button, note) {
    const p = chosen; button.disabled = true; const was = note.textContent; note.textContent = 'Starting…';
    try {
      const w = await post(kind, '', { preset: p });
      picker(false); await watch(w.world, w.name && w.name !== p ? w.name : names.get(p) || p, true, 1, kind);
    } catch (error) { note.textContent = `Could not start: ${error.message}`; return; } finally { button.disabled = false; }
    note.textContent = was;
  }
  $('m-aws').onclick = () => startOn('aws', $('m-aws'), $('m-aws-note'));
  $('m-server').onclick = () => {
    if (!remotes.server || !lists.server) { picker(false); openWorlds(); return; }  // connect one first
    startOn('server', $('m-server'), $('m-server-note'));
  };

  // -- the remotes' worlds --------------------------------------------------------------------------
  async function get(kind, path) {
    const r = remotes[kind]; const res = await fetch(r.url(path), { cache: 'no-store', headers: r.headers });
    const out = await res.json(); if (!res.ok || out.error) throw new Error(out.error || res.status); return out;
  }
  async function post(kind, path, body, raw) {
    const r = remotes[kind];
    const res = await fetch(r.url(path), { method: 'POST', body: raw || JSON.stringify(body || {}), headers: { ...r.headers, 'Content-Type': raw ? 'application/octet-stream' : 'application/json' } });
    const out = await res.json(); if (!res.ok || out.error) throw new Error(out.error || res.status); return out;
  }
  async function refresh() {
    for (const kind of ['aws', 'server']) {
      if (!remotes[kind]) { lists[kind] = null; continue; }
      try { lists[kind] = await get(kind, ''); } catch (error) { lists[kind] = null; if (kind === 'server') $('m-server-state').textContent = `Not reached: ${error.message}`; }
    }
    const aws = lists.aws; const awsOk = !!(aws && aws.image); const server = lists.server;
    $('m-aws').hidden = $('m-import-aws').hidden = !aws;
    $('m-aws').disabled = !awsOk; $('m-import-aws').disabled = !awsOk; $('m-import-server').disabled = !server;
    $('m-aws-note').textContent = awsOk ? `Always on, on an AWS box; about ${money(aws.per_world_hour)} an hour per world (spot price, ${aws.slots} worlds a box).` : 'AWS needs the page server with AWS set up.';
    $('m-server').hidden = !remotes.server;  // the second question offers a server only where one is connected
    $('m-list').hidden = PUBLIC && !remotes.server;  // the public page: the server's list once one is connected
    $('m-server-note').textContent = server ? `Keeps running on your server while nobody watches (${server.slots} worlds at once, ${server.threads} threads each).`
      : 'Keeps running while nobody watches, on a world server of your own (a Docker image). Connect one first.';
    if (server) $('m-server-state').textContent = `Connected: ${server.worlds.length} world${server.worlds.length === 1 ? '' : 's'} on it.`;
    else if (!remotes.server) $('m-server-state').textContent = 'Not connected.';
    $('m-server-url').value = remotes.server ? remotes.server.conf.url : $('m-server-url').value;
    const all = [...(aws ? aws.worlds : []), ...(server ? server.worlds : [])];
    const live = all.filter((w) => !['stopped', 'done', 'failed'].includes(w.state));
    $('m-count').textContent = live.length ? `(${live.length} running)` : '';
    $('m-total').textContent = aws ? `${money(aws.total_cost)} on AWS so far in all` : '';
    rows('server', server, $('m-rows-server')); rows('aws', aws, $('m-rows-aws'));
  }
  function rows(kind, list, box) {
    box.textContent = '';
    if (!list) return;
    if (kind === 'aws' || remotes.aws) { const h = document.createElement('h3'); h.textContent = kind === 'aws' ? 'On AWS' : 'On your server'; box.appendChild(h); }
    if (!list.worlds.length) { const p = document.createElement('p'); p.className = 'm-dim'; p.textContent = 'No worlds yet. Start one with New world.'; box.appendChild(p); }
    for (const w of list.worlds) {
      const row = document.createElement('div'); row.className = 'm-row' + (current && current.world === w.world ? ' m-on' : '');
      const speed = w.speed === 0 ? 'Max' : `${w.speed}x`;
      const info = [w.state, w.seconds ? `${clock(w.seconds)} world time` : '', w.alive !== null && w.alive !== undefined ? `${w.alive} alive` : '',
        w.state === 'running' ? `${speed}${w.runs_at ? ` (runs at ${w.runs_at.toFixed(1)}x)` : ''}` : '', kind === 'aws' ? `${money(w.cost)} so far` : ''].filter(Boolean).join(' · ');
      row.innerHTML = '<div><b></b><span class="m-dim"></span></div><div class="m-acts"></div>';
      const label = w.name && w.name !== w.preset ? w.name : names.get(w.preset) || w.preset;  // an imported file by its name
      row.querySelector('b').textContent = `${label} `;
      row.querySelector('span').textContent = `${new Date(w.created * 1000).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })} · ${info}`;
      const acts = row.querySelector('.m-acts');
      const add = (text, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.onclick = fn; acts.appendChild(b); };
      add('Watch', () => { $('m-worlds').hidden = true; watch(w.world, label, !['stopped', 'done', 'failed'].includes(w.state), w.speed, kind); });
      if (!['stopped', 'done', 'failed', 'stopping'].includes(w.state)) add('Stop', async () => { await post(kind, `${w.world}/stop`, {}).catch((e) => alert(e.message)); refresh(); });
      add('Delete', async () => {
        if (!confirm('Delete this world and its saved frames and checkpoints?')) return;
        await post(kind, `${w.world}/delete`, {}).catch((e) => alert(e.message));
        if (current && current.world === w.world) { hooks.leave(); current = null; remember(); show(); picker(true); }
        refresh();
      });
      box.appendChild(row);
    }
  }
  function openWorlds() { $('m-worlds').hidden = false; refresh(); }
  $('m-list').onclick = openWorlds;
  $('m-worlds-close').onclick = () => { $('m-worlds').hidden = true; };
  $('m-server-connect').onclick = async () => {
    const url = $('m-server-url').value.trim(); const token = $('m-server-token').value.trim();
    if (!/^https?:\/\//.test(url) || !token) { $('m-server-state').textContent = 'Give the server\'s address (http:// or https://) and its token.'; return; }
    remotes.server = serverRemote({ url, token }); $('m-server-state').textContent = 'Connecting…';
    await refresh();
    if (lists.server) { store.set('wild.server', { url, token }); $('m-server-token').value = ''; }
    else remotes.server = null;
  };
  $('m-server-forget').onclick = () => { remotes.server = null; store.set('wild.server', null); lists.server = null; refresh(); };
  setInterval(() => { if (!$('m-worlds').hidden || !$('m-picker').hidden) refresh(); }, 5000);
  setInterval(refresh, 30000);

  // -- replays: cuts of worlds, played like a video (tools/make_cut.py writes them; the page reads them
  // from a base address: ?replays=, else <meta name="wild-replays">, else replays/ beside the page) --
  const REPLAYS = (() => {
    const b = new URLSearchParams(location.search).get('replays') || document.querySelector('meta[name="wild-replays"]')?.content || 'replays/';
    return b.endsWith('/') ? b : `${b}/`;
  })();
  let catalogue = [];
  async function loadCatalogue() {
    try {
      const r = await fetch(`${REPLAYS}catalogue.json`, { cache: 'no-store' });
      catalogue = r.ok ? ((await r.json()).replays || []) : [];
    } catch { catalogue = []; }
    const grid = $('m-replays'); grid.textContent = '';
    for (const c of catalogue) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'm-card m-replay-card'; b.dataset.replay = c.slug;
      b.innerHTML = '<img alt="" loading="lazy"><b></b><span class="m-len"></span><span></span>';
      b.querySelector('img').src = `${REPLAYS}${c.slug}/${c.poster || 'poster.jpg'}`;
      b.querySelector('b').textContent = c.title; b.querySelector('.m-len').textContent = `${clock(c.seconds)} of world time${c.speed > 1 ? `, played at ${c.speed}x` : ''}`;
      b.querySelector('span:last-child').textContent = c.blurb || '';
      b.onclick = () => { picker(false); openReplay(c.slug); };
      grid.appendChild(b);
    }
    $('m-replay').disabled = !catalogue.length;
  }
  async function openReplay(slug) {
    const manifest = await (await fetch(`${REPLAYS}${slug}/manifest.json`, { cache: 'no-store' })).json();
    current = { where: 'replay', slug, name: manifest.title };
    remember(); show(); setSpeed(manifest.speed || 1, true);
    await hooks.watchReplay(REPLAYS, slug, manifest, $('m-timeline'));
    $('play').disabled = false; $('m-export').disabled = true;
  }
  function chapter(c) {  // a chapter gone to: its title over the world for a moment
    const el = $('m-caption'); el.textContent = c.title; el.classList.add('shown');
    clearTimeout(chapter.t); chapter.t = setTimeout(() => el.classList.remove('shown'), 4000);
  }

  // -- opening a world ------------------------------------------------------------------------------
  function remember() { store.set('wild.current', current && current.where !== 'browser' && current.where !== 'replay' ? current : null); }
  async function openBrowser(preset, bytes, label) {
    current = { where: 'browser', preset, name: label || names.get(preset) || preset };
    remember(); show(); setSpeed(1, true);
    await hooks.openBrowser(preset, bytes);
    $('play').disabled = false; $('m-export').disabled = false;
  }
  async function watch(world, name, atLive, speed, kind = remotes.aws ? 'aws' : 'server') {
    current = { where: kind, world, name: name || world };
    remember(); show();
    const v = speed === undefined ? 1 : speed === 0 ? 1000 : speed; setSpeed(v, true);
    await hooks.watchAws(world, current.name, atLive, $('m-timeline'), remotes[kind]);
    $('play').disabled = false; $('m-export').disabled = false;
  }
  function show() {
    $('m-name').textContent = current ? current.name : 'no world yet';
    $('m-where').textContent = current ? { aws: 'AWS', server: 'Server', browser: 'Browser', replay: 'Replay' }[current.where] : '';
    $('m-where').className = `m-tag ${current ? current.where : ''}`;
    $('m-timeline').hidden = !current || current.where === 'browser';
  }

  // -- speed -------------------------------------------------------------------------------------------
  function setSpeed(v, quiet) {
    state.speed = v;
    for (const b of document.querySelectorAll('#m-speeds button')) b.setAttribute('aria-pressed', String(Number(b.dataset.speed) === v));
    if (quiet) return;
    if (current && current.where === 'replay') return;  // a replay: the page plays it at that speed
    if (current && current.where !== 'browser') post(current.where, `${current.world}/speed`, { speed: v >= 1000 ? 0 : v }).catch((e) => hooks.say(`Could not set the speed: ${e.message}`));
    else hooks.engine().control({ speed: v >= 1000 ? 0 : v });
  }
  for (const b of document.querySelectorAll('#m-speeds button')) b.addEventListener('click', () => setSpeed(Number(b.dataset.speed)));

  // -- the top bar's numbers, and the speed reached ------------------------------------------------
  setInterval(() => {
    const snap = state.snapshot;
    $('m-time').textContent = snap && current ? clock(snap.seconds) : '';
    $('m-alive').textContent = snap && current ? `${snap.animals.filter((a) => !a.beast).length} alive` : '';
    sky(snap);
    const p = hooks.player();
    const reached = current && current.where !== 'browser' ? (p && p.index ? p.index.speed : null) : state.rate && state.rate.times;
    $('m-rate').textContent = reached ? `runs at ${reached.toFixed(1)}x` : '';
  }, 300);

  // -- the Story: a slim sidebar of its lines, newest first (a click sends the camera there); on a
  // narrow screen it is hidden and the caption over the world says each line ----------------------
  const wide = window.matchMedia('(min-width: 900px)');
  let storyOpen = store.get('wild.story') !== false;
  function placeStory() {
    const on = storyOpen && wide.matches;
    document.body.classList.toggle('m-story-on', on);
    $('m-story-toggle').setAttribute('aria-pressed', String(storyOpen)); $('m-story-toggle').hidden = !wide.matches;
    window.dispatchEvent(new Event('resize'));  // the world's canvas takes the room left
  }
  $('m-story-toggle').onclick = () => { storyOpen = !storyOpen; store.set('wild.story', storyOpen); placeStory(); };
  $('m-story-close').onclick = () => { storyOpen = false; store.set('wild.story', false); placeStory(); };
  wide.addEventListener('change', placeStory);
  placeStory();
  function storyLine(line) {
    if (!line || !line.text) return;
    const li = document.createElement('li'); const b = document.createElement('button'); b.type = 'button';
    const t = Math.max(0, Math.floor(line.seconds || 0));
    const time = document.createElement('time'); time.textContent = clock(t);
    const text = document.createElement('span'); text.textContent = line.text;
    b.append(time, text);
    if (line.x === undefined && (line.uid === null || line.uid === undefined)) b.disabled = true; else b.title = 'Go there';
    b.onclick = () => hooks.jump(line);
    li.appendChild(b); li.className = 'fresh'; setTimeout(() => li.classList.remove('fresh'), 2500);
    const list = $('m-story-lines'); list.prepend(li);
    while (list.children.length > 150) list.lastChild.remove();
    $('m-story-empty').hidden = true;
  }
  function storyReset() { $('m-story-lines').textContent = ''; $('m-story-empty').hidden = false; }

  // -- the time of day: a small sun or moon in the top bar (a world with nights; on screen a night
  // is only a light cool tint, the animals' sight is what it lowers) -----------------------------
  const SUN = `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3.2" fill="${G}"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4" stroke="${G}" stroke-width="1.3" stroke-linecap="round"/></svg>`;
  const MOON = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10.5 2.2a6 6 0 1 0 3.3 9.6 4.8 4.8 0 0 1-3.3-9.6z" fill="${I}"/></svg>`;
  let skyShown = '';
  function sky(snap) {
    const el = $('m-sky'); const nights = snap && current && ((state.rules && state.rules.night) || (snap.light ?? 1) < 1);
    el.hidden = !nights; if (!nights) return;
    const cal = snap.calendar || {}; const day = (snap.light ?? 1) >= 0.5;
    const want = day ? 'sun' : 'moon'; if (want !== skyShown) { el.innerHTML = day ? SUN : MOON; skyShown = want; }
    el.title = `${day ? 'Day' : 'Night'}${cal.hour !== undefined ? `, hour ${cal.hour} of 24` : ''}${cal.day ? ` of day ${cal.day}` : ''}: at night the animals see less far`;
  }

  // -- captions: the Story's lines, one at a time (over the world where the sidebar is not shown) ---
  let captions = store.get('wild.captions') !== false; let showing = 0; let timer = 0;
  $('m-captions').setAttribute('aria-pressed', String(captions));
  $('m-captions').onclick = () => { captions = !captions; store.set('wild.captions', captions); $('m-captions').setAttribute('aria-pressed', String(captions)); if (!captions) $('m-caption').classList.remove('shown'); };
  function caption(line) {
    storyLine(line);
    if (!captions || !line || !line.text) return;
    if (document.body.classList.contains('m-story-on')) return;  // the sidebar says it
    const now = performance.now(); if (now - showing < 2500) return;  // one at a time: a line stays a few seconds
    showing = now; const el = $('m-caption'); el.textContent = line.text; el.classList.add('shown');
    clearTimeout(timer); timer = setTimeout(() => el.classList.remove('shown'), 5500);
  }

  // -- export and import ---------------------------------------------------------------------------
  $('m-export').onclick = async () => {
    $('m-export').disabled = true;
    try {
      const bytes = await hooks.exportBytes();
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
      const t = state.snapshot ? Math.floor(state.snapshot.seconds) : 0;
      a.download = `wild-${(current && current.preset) || 'world'}-${t}s.wild`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      state.exported = bytes.length;
    } catch (error) { hooks.say(`Export failed: ${error.message}`); } finally { $('m-export').disabled = false; }
  };
  let importing = null;
  $('m-file').addEventListener('change', async (e) => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    importing = { name: file.name.replace(/\.wild$/, ''), bytes: new Uint8Array(await file.arrayBuffer()) };
    $('m-import-name').textContent = file.name; $('m-import').hidden = false; refresh();
  });
  $('m-import-close').onclick = () => { $('m-import').hidden = true; importing = null; };
  $('m-import-browser').onclick = async () => { const f = importing; $('m-import').hidden = true; if (f) await openBrowser(null, f.bytes, f.name); };
  for (const kind of ['aws', 'server']) {
    const button = $(`m-import-${kind}`);
    button.onclick = async () => {
      const f = importing; if (!f) return; button.disabled = true;
      try { const w = await post(kind, `import?name=${encodeURIComponent(f.name)}`, null, f.bytes); $('m-import').hidden = true; await watch(w.world, f.name, true, 1, kind); }
      catch (error) { hooks.say(`Could not start it there: ${error.message}`); } finally { button.disabled = false; }
    };
  }

  // -- the start: the world watched last (a world on AWS or a server goes on while the page is closed), else the cards
  async function begin() {
    await Promise.all([refresh(), loadCatalogue()]);
    const asked = new URLSearchParams(location.search).get('replay');  // a replay by its address
    if (asked && catalogue.some((c) => c.slug === asked)) { await openReplay(asked); return; }
    const last = store.get('wild.current');
    const list = last && lists[last.where]; const w = list && list.worlds.find((v) => v.world === last.world);
    if (w) await watch(last.world, last.name, !['stopped', 'done', 'failed'].includes(w.state), w.speed, last.where);
    else picker(true);
  }
  window.wildMinimal = { open: openBrowser, watch, openReplay, catalogue: () => catalogue, refresh, setSpeed, caption, current: () => current, aws: () => lists.aws, server: () => lists.server, lists };  // for the page's own checks
  return { begin, caption, refresh, storyReset, chapter };
}
