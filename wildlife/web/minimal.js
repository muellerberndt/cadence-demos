import { mountTour } from './tour.js';
import { mountTips } from './tips.js';
import { mountArena } from './arena.js';
import { cladesOf, cladeHue } from './shapes.js';
import { shelf } from './keep.js';
import { mountLibrary } from './library-ui.js';
import { library } from './library.js';
import { suggestName, numbered } from './names.js';
import { loadDefaults, defaultsNow, baseOf, LARGE, settingsOf, rulesOf, clampSettings, tooLarge, describe, same, SWITCHES, PACES, LIMITS, scenarioFile, readScenario } from './customize.js';
// The page as a visitor sees it: the world full window, a slim bar of what it is (its name,
// in this browser or on a remote server, its time, the animals alive), play, speed and (a remote world) its timeline at the
// bottom, the Director and the Story's captions as two toggles, export and import. A new world is
// two choices: a scenario, then where it lives: in this browser (the tab's own engine, alive only
// while it plays here) or on a remote server (always on, several at once, checked in on from the list).
// The developer page (?dev=1) keeps every panel and tool.

const SCENARIOS = [
  ['default', 'Foragers', 'One family learns where the berries grow and how to get past the rocks.'],
  ['feast_fear', 'Feast and fear', 'Food comes in bursts at the huts; watch who learns the timing and who runs indoors when the ground rumbles.'],
  ['tides', 'Tides and islands', 'Land bridges rise at low tide and flood at high tide; watch who learns when to cross, who is caught by the sea, and which island fills up.'],
  ['labyrinth', 'The labyrinth', 'A maze of stone walls with a garden at its centre; watch who finds the way, and whether the young learn it from their parents.'],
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
  ['conversations', 'Conversations', 'Young ask "where?" and parents answer, names are called across the dark, and "beast!" spreads.'],
  ['obligate_mating', 'Courtship', 'Young come only from two animals that court; watch the pairs form.'],
  ['v2', 'Evolution v2', 'A large world of grazers and hunters with real extinction; watch lines split into species.'],
  ['v2_large', 'Evolution v2, large', 'The same at 120 by 120 metres, room for many species at once.'],
];

const G = '#f2c14e', T = '#3fc1a5', R = '#e5484d', I = '#7db7ff', D = '#8b94a7';
const s = (body) => `<svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const ICONS = {
  default: s(`<circle cx="16" cy="20" r="5" stroke="${R}"/><circle cx="25" cy="15" r="5" stroke="${I}"/><circle cx="24" cy="26" r="5" stroke="${R}"/><path d="M8 40h32" stroke="${D}"/><circle cx="36" cy="34" r="4" stroke="${G}"/>`),
  conversations: s(`<path d="M8 12h18a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4H16l-6 5v-5H8a4 4 0 0 1-4-4v-6a4 4 0 0 1 4-4z" stroke="${T}"/><path d="M24 30h12a4 4 0 0 0 4-4v-4a4 4 0 0 0-4-4h-2" stroke="${G}"/><path d="M36 30v5l-5-5" stroke="${G}"/>`),
  feast_fear: s(`<path d="M6 38V26l9-7 9 7v12z" stroke="${D}"/><path d="M12 38v-6h6v6" stroke="${D}"/><path d="M28 18l4 6 4-6 4 6" stroke="${R}"/><circle cx="34" cy="34" r="5" stroke="${T}"/>`),
  tides: s(`<circle cx="13" cy="18" r="6" stroke="${G}"/><circle cx="35" cy="18" r="6" stroke="${G}"/><path d="M19 18h10" stroke="${D}"/><path d="M6 34c4-3 8 3 12 0s8 3 12 0 8 3 12 0" stroke="${I}"/>`),
  labyrinth: s(`<rect x="6" y="6" width="36" height="36" rx="2" stroke="${D}"/><path d="M6 16h20M16 26h20M6 36h12M26 6v10M16 26v10" stroke="${D}"/><circle cx="30" cy="31" r="4" stroke="${T}"/>`),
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

const GEAR = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';
const EXPLAIN = {
  size: 'How far the ground reaches, in metres, on each side. The plants grow with it, so a larger map feeds more animals. In the browser a map is at most 80 m across; a server runs larger ones.',
  founders: 'The animals the world starts with, each with its own genes and a newborn brain. In the browser about 300 animals at most run smoothly; a server holds more.',
  pace: 'How fast lives go by: growing up, breeding, ageing, plants regrowing, days and years. Fast shows more generations in the same time; the animals still move as fast as ever.',
};
const SPEEDS = [[1, '1x'], [2, '2x'], [5, '5x'], [10, '10x'], [20, '20x'], [1000, 'Max']];
const clock = (sec) => { sec = Math.max(0, Math.floor(sec || 0)); const h = Math.floor(sec / 3600); const m = Math.floor(sec / 60) % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}` : `${m}:${String(sec % 60).padStart(2, '0')}`; };
const money = (v) => `$${(v || 0).toFixed(2)}`;
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* a private window */ } } };

// Where a world runs besides this tab: a remote server of one's own (wildlife/server: a URL and an
// access key, kept in this browser). A remote gives its requests' addresses and headers.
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
  // the world fills the visitor's screen: a card over it would never close (the tour explains it)
  for (const a of ['data-explain', 'data-explain-title']) document.getElementById('world')?.removeAttribute(a);
  const PUBLIC = !!hooks.public;  // the public demo
  const names = new Map(SCENARIOS.map(([k, n]) => [k, n]));
  const presets = new Set((state.manifest.presets || []).map((p) => p.name));
  const shown = SCENARIOS.filter(([k]) => presets.has(k));
  let current = null;  // {where: 'browser'|'server', preset, name, world}
  const remotes = { aws: null, server: null };
  const lists = { aws: null, server: null };  // each remote's answer to GET /worlds, or null
  let chosen = null;
  const kept = store.get('wild.server'); if (kept && kept.url && kept.token) remotes.server = serverRemote(kept);

  document.body.classList.add('minimal');
  const root = document.createElement('div'); root.id = 'minimal';
  const X = (text) => `data-explain="${text}" data-explain-mark="none"`;
  root.innerHTML = `
  <header class="m-top">
    <span class="m-brand" data-standalone><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M3 17h5l4-10 7 20 4-13h6"/></svg>wildlife</span>
    <b id="m-name" ${X('The world on screen: its scenario, or the name of the file it came from.')}>no world yet</b><span id="m-where" class="m-tag" ${X('Where this world runs: in this browser tab, or on a remote server that keeps it running while nobody watches.')}></span>
    <span id="m-sky" class="m-sky" hidden></span><span id="m-time" class="m-num" ${X('The world’s own time. One moment is a fifth of a second: every animal senses, its brain settles on an action, and it acts.')}></span><span id="m-alive" class="m-num" ${X('The animals alive. Each was born with genes from its parent and a brain that keeps learning while it lives.')}></span>
    <span class="spacer"></span>
    <button id="m-story-toggle" type="button" aria-pressed="true" ${X('Shows or hides the Story: what happens in this world, newest first. Click a line to send the camera there.')}>Story</button>
    <button id="m-list" type="button" ${X('Your runs: the worlds in this browser and on your server, with their world time and the animals alive. Watch, pause, resume, export or delete each.')}>Runs <span id="m-count"></span></button>
    <button id="m-new" type="button" ${X('Starts a new world: choose a scenario, then where it lives.')}>New world</button>
    <button id="m-lib" type="button" ${X('Your species: every species you saved from a world, imported or forked, with its looks, traits, words and line. Rename, duplicate, export, delete, or start a world with it.')}>Species</button>
    <button id="m-gear" type="button" class="m-gear" aria-label="Settings" title="Settings">${GEAR}<i class="m-dot" id="m-gear-dot" hidden></i></button>
    <button id="m-tour" type="button" class="m-tourb" aria-label="Tour" title="A short tour of the page, step by step">?</button>
    <a class="m-help" data-help href="help.html" target="_blank" rel="noopener" ${X('Everything this page shows, in full: the animals, their brains, evolution, the scenarios, servers, the numbers and the limits.')}>help</a>
  </header>
  <div class="m-caption" id="m-caption" aria-live="polite"></div>
  <aside class="m-story" id="m-story" aria-label="Story">
    <div class="m-about" id="m-about" hidden><b>About this species</b><p id="m-about-text"></p></div>
    <div class="m-brain" id="m-brain" hidden>
      <div class="m-brain-head"><b id="m-brain-title"></b><button type="button" class="m-x" id="m-brain-close" aria-label="Hide the brain">×</button></div>
      <p class="m-dim" id="m-brain-line"></p><div id="m-brain-regions"></div><p class="m-dim" id="m-brain-words"></p></div>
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
        <button type="button" class="m-place" id="m-run-here"><b>Choose a scenario</b><span>Pick a world, change it if you like, and watch it live: every animal’s brain runs in your browser (or on your server).</span></button>
        <button type="button" class="m-place" id="m-replay"><b>Watch a replay</b><span>Cuts of things that happened in worlds like these, played like a video with chapters.</span></button>
        <button type="button" class="m-place" id="m-runs-open" hidden><b>Your runs</b><span>The worlds kept in this browser and the ones on your server: go back to one, or pause, export or delete it.</span></button>
        <button type="button" class="m-place" id="m-arena" hidden><b>Arena</b><span>Put two to four species against each other: ones you bred and exported, a friend’s, or the gallery’s.</span></button>
      </div>
      <div class="m-arena-pick" id="m-arena-step" hidden>
        <div class="m-arena-col"><h3>Pick 2 to 4 species</h3>
          <label class="file m-add">Add .species files<input id="m-species-files" type="file" accept=".species" multiple hidden></label>
          <div id="m-species-list" class="m-species-list"></div></div>
        <div class="m-arena-col"><h3>The match</h3>
          <div id="m-chosen" class="m-chosen"></div>
          <label>Map <select id="m-arena-map"></select></label>
          <label>Length <select id="m-arena-minutes"><option value="5">5 world minutes</option><option value="10" selected>10 world minutes</option><option value="20">20 world minutes</option></select></label>
          <label>Seed <input id="m-arena-seed" type="number" min="1" step="1"></label>
          <p class="m-dim" id="m-arena-note">The same species, map and seed give the same match on every computer.</p>
          <button type="button" class="primary" id="m-arena-start" disabled>Start the match</button></div>
      </div>
      <div class="m-grid" id="m-cards" hidden></div>
      <p class="m-dim m-pick-note" id="m-pick-note" hidden aria-live="polite"></p>
      <div class="m-grid m-replays" id="m-replays" hidden></div>
      <button type="button" class="m-back" id="m-start-back" hidden>Back</button>
      <p class="m-dim m-power" id="m-power">Worlds that keep running while nobody watches, larger ones too: <a href="#" id="m-power-link">connect a Wildlife compute server in Settings</a>.</p>
      <div class="m-where-box" id="m-where-step" hidden>
        <div class="m-slots" id="m-slots">
          <div class="m-slots-head"><b data-explain="Who lives in this world. A new species is the scenario's own founders under a name of its own. A species from your library starts as a fork: a new species with its own name that remembers what it was forked from; the one in your library stays as it is. With two or more, each starts on its own part of the ground.">Species</b><span class="m-dim">who lives in this world</span></div>
          <div id="m-slot-rows"></div>
          <button type="button" id="m-slot-add">Add a species</button>
        </div>
        <div class="m-custom" id="m-custom" hidden>
          <div class="m-custom-grid">
            <label class="m-field"><span data-explain="${EXPLAIN.size}">Map size</span><span class="m-inline"><input id="m-c-size" type="number" min="12" step="4" inputmode="numeric"> m across</span></label>
            <label class="m-field"><span data-explain="${EXPLAIN.founders}">Animals at the start</span><input id="m-c-founders" type="number" min="2" step="1" inputmode="numeric"></label>
            <label class="m-field"><span data-explain="${EXPLAIN.pace}">Speed of life</span><select id="m-c-pace">${PACES.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>
          </div>
          <div class="m-switches">${SWITCHES.map(([k, l, t]) => `<label class="m-switch"><input type="checkbox" id="m-c-${k}"><span data-explain="${t}">${l}</span></label>`).join('')}</div>
          <p class="m-dim" id="m-c-note"></p>
          <div class="m-custom-acts"><input id="m-c-name" maxlength="40" spellcheck="false" aria-label="Name of your scenario"><button type="button" id="m-c-save">Save as my scenario</button><button type="button" id="m-c-export">Export (.json)</button><button type="button" id="m-c-reset">Back to the scenario’s own</button><span class="m-dim" id="m-c-state" aria-live="polite"></span></div>
        </div>
        <div class="m-where">
          <button type="button" class="m-place" id="m-browser"><b>This browser</b><span id="m-browser-note">In this tab while you watch it, one world at a time.</span></button>
          <div class="m-place-wrap"><button type="button" class="m-place" id="m-server" disabled><b>Remote server</b><span id="m-server-note">No server configured.</span></button>
            <a href="#" class="m-setup" id="m-server-setup">Set up a remote server in Settings</a></div>
        </div>
        <div class="m-where-foot"><button type="button" class="m-back" id="m-back">Back</button><button type="button" id="m-custom-toggle" aria-expanded="false">Customize</button></div>
      </div>
    </div>
  </div>
  <div class="m-sheet" id="m-worlds" hidden>
    <div class="m-card-box">
      <div class="m-head"><h2>Runs</h2><span id="m-total" class="m-dim"></span><button type="button" id="m-runs-new">New world</button><button type="button" class="m-x" id="m-worlds-close" aria-label="Close">×</button></div>
      <div id="m-rows-local" class="m-rows"></div>
      <div id="m-rows-server" class="m-rows"></div>
      <p class="m-dim" id="m-worlds-note">A world in this browser runs while you watch it, one at a time; pausing it or opening another keeps it here. A server runs several at once, also with this page closed: <a href="#" id="m-runs-settings">set one up in Settings</a>. Watch a replay stays on New world.</p>
    </div>
  </div>
  <div class="m-sheet" id="m-library" hidden>
    <div class="m-card-box">
      <div class="m-head"><h2>Species</h2><label class="file">Import (.species)<input id="m-lib-file" type="file" accept=".species" multiple hidden></label><button type="button" class="m-x" id="m-lib-close" aria-label="Close">×</button></div>
      <div class="m-grid m-lib-grid" id="m-lib-grid"></div>
      <div class="m-lib-inspect" id="m-lib-inspect" hidden></div>
      <p class="m-dim" id="m-lib-note" aria-live="polite"></p>
    </div>
  </div>
  <div class="m-sheet" id="m-settings" hidden>
    <div class="m-card-box m-small">
      <div class="m-head"><h2>Settings</h2><button type="button" class="m-x" id="m-settings-close" aria-label="Close">×</button></div>
      <h3 class="m-sub">Remote server <span class="m-dim">(any cloud, or a computer at home)</span></h3>
      <p class="m-dim">A Wildlife compute server runs worlds that keep living while nobody watches, several at once and larger than a browser holds. It is a Docker container (wildlife/server) for any cloud or a computer at home; its DEPLOY.md says how to start one. Its address and access key stay in this browser.</p>
      <div class="m-connect" id="m-connect">
        <label>Server URL <input id="m-server-url" type="url" placeholder="https://wildlife.example.org" spellcheck="false" autocomplete="off"></label>
        <label>Access key <input id="m-server-token" type="password" placeholder="printed by the server when it starts" spellcheck="false" autocomplete="off"></label>
        <button type="button" class="primary" id="m-server-test">Test</button><button type="button" id="m-server-forget" hidden>Forget</button>
      </div>
      <p class="m-server-state" id="m-server-state" aria-live="polite"><i class="m-dot" id="m-server-dot"></i><span id="m-server-text">No server yet.</span></p>
      <h3 class="m-sub">This page</h3>
      <div class="m-switches">
        <label class="m-switch"><input type="checkbox" id="m-set-sound"><span>Sound: hear the animals’ calls</span></label>
        <label class="m-switch"><input type="checkbox" id="m-set-captions"><span>Captions: the Story’s lines over the world</span></label>
        <label class="m-switch"><input type="checkbox" id="m-set-director"><span>Director: a camera that cuts to the action</span></label>
      </div>
    </div>
  </div>
  <div class="m-sheet" id="m-large" hidden>
    <div class="m-card-box m-small">
      <div class="m-head"><h2>A large world for a browser tab</h2><button type="button" class="m-x" id="m-large-close" aria-label="Close">×</button></div>
      <p id="m-large-text"></p>
      <ul class="m-large-list">
        <li>It runs slower than its own clock: every brain settles in this tab, and a large world has many.</li>
        <li>The tab must stay open; the world only moves while you watch it.</li>
        <li>Pausing it, or opening another world, keeps it in this browser (Runs).</li>
      </ul>
      <div class="m-acts"><button type="button" class="primary" id="m-large-start">Start anyway</button><button type="button" id="m-large-server" hidden>Run on the remote server</button><a href="#" class="m-setup" id="m-large-setup">Set up a remote server in Settings</a></div>
    </div>
  </div>
  <div class="m-sheet" id="m-full" hidden>
    <div class="m-card-box m-small">
      <div class="m-head"><h2>Not kept</h2><button type="button" class="m-x" id="m-full-close" aria-label="Close">×</button></div>
      <p id="m-full-text"></p>
      <div class="m-acts"><button type="button" class="primary" id="m-full-export">Export it</button></div>
    </div>
  </div>
  <div class="m-sheet" id="m-export-sheet" hidden>
    <div class="m-card-box m-small">
      <div class="m-head"><h2>Export</h2><button type="button" class="m-x" id="m-export-close" aria-label="Close">×</button></div>
      <div class="m-where">
        <button type="button" class="m-place" id="m-export-world"><b>This world</b><span>A population file (.wild): the ground, every animal’s genes and brain. Import opens it again.</span></button>
        <button type="button" class="m-place" id="m-export-species"><b>A species</b><span>A .species file: up to 24 animals of one species, genes and brains, to put in the Arena or send to a friend.</span></button>
      </div>
      <div class="m-species-form" id="m-species-form" hidden>
        <label>Which <select id="m-species-which"></select></label>
        <label>Name <input id="m-species-name" maxlength="24" spellcheck="false"><button type="button" class="m-dice" id="m-species-dice" title="Another name" aria-label="Another name">🎲</button></label>
        <label>Animals <select id="m-species-n"><option>12</option><option selected>20</option><option>24</option></select></label>
        <button type="button" class="primary" id="m-species-save">Save to my species</button><label class="m-switch"><input type="checkbox" id="m-species-download"><span>and download the .species file</span></label>
        <span class="m-dim" id="m-species-state"></span>
      </div>
    </div>
  </div>
  <div class="m-score" id="m-score" hidden aria-label="Scoreboard">
    <div class="m-score-head"><b id="m-score-title">Arena</b><span id="m-score-time" class="m-num"></span></div>
    <div id="m-score-rows"></div>
    <canvas id="m-score-stream" width="240" height="56"></canvas>
    <div class="m-dim" id="m-champs-head">Champions</div><ol id="m-champs"></ol>
  </div>
  <div class="m-sheet" id="m-results" hidden>
    <div class="m-card-box m-small">
      <div class="m-head"><h2 id="m-results-title">The match is over</h2><button type="button" class="m-x" id="m-results-close" aria-label="Close">×</button></div>
      <ol id="m-standings" class="m-standings"></ol>
      <div class="m-dim">Champions</div><ol id="m-results-champs" class="m-standings"></ol>
      <div class="m-acts"><button type="button" id="m-match-save">Save the match (.match)</button><button type="button" id="m-match-link">Copy a link</button><button type="button" id="m-match-again">Play it again</button></div>
      <p class="m-dim" id="m-match-note">The match file names each species by its file’s hash; with the same files and seed, the match is the same everywhere.</p>
    </div>
  </div>
  <div class="m-sheet" id="m-import" hidden>
    <div class="m-card-box m-small">
      <div class="m-head"><h2>Open <span id="m-import-name"></span></h2><button type="button" class="m-x" id="m-import-close" aria-label="Close">×</button></div>
      <div class="m-where">
        <button type="button" class="m-place" id="m-import-browser"><b>In the browser</b><span>It lives on in this tab while you watch.</span></button>
        <button type="button" class="m-place" id="m-import-server" disabled><b>On your server</b><span>It lives on there, also while nobody watches.</span></button>
      </div>
    </div>
  </div>`;
  document.body.appendChild(root);
  $('m-play-slot').appendChild($('play')); $('m-director-slot').appendChild($('director')); $('m-sound-slot').appendChild($('sound'));
  $('sound').setAttribute('data-explain', 'Lets you hear the animals talk: the calls of the animal the camera follows and what it hears, each word in the voice its body gives it. Sound starts with your first click on the page; the choice is kept in this browser.');
  $('play').disabled = true;

  // -- the scenario cards: a click runs one (here, or asks where when a server is ready); Customize
  // opens its settings over the preset's; the visitor's saved scenarios are cards of their own ------
  const scenarios = shelf('scenarios'); const runs = shelf('runs');
  const presetOf = (key) => (state.manifest.presets || []).find((p) => p.name === key) || null;
  let choice = null;  // {preset, name, settings, saved: a saved scenario's id}
  function cardOf(key, name, about, opts = {}) {
    const wrap = document.createElement('div'); wrap.className = `m-cardw${opts.mine ? ' m-mine' : ''}`;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'm-card'; b.dataset.preset = key;
    if (opts.id) b.dataset.scenario = opts.id;
    b.innerHTML = `${ICONS[key] || ''}<b></b><span></span>`; b.querySelector('b').textContent = name; b.querySelector('span').textContent = about;
    const pick = (customize) => choose({ preset: key, name, settings: opts.settings || null, saved: opts.id || null }, customize);
    b.onclick = () => pick(false);
    const acts = document.createElement('div'); acts.className = 'm-card-acts';
    const add = (text, fn, tip) => { const x = document.createElement('button'); x.type = 'button'; x.className = 'm-tweak'; x.textContent = text; if (tip) x.title = tip; x.onclick = (e) => { e.stopPropagation(); fn(); }; acts.appendChild(x); };
    add('Customize', () => pick(true), 'Change the map size, the animals at the start, hunters, seasons and more, then run it.');
    if (opts.mine) {
      add('Export', () => exportScenario(opts.entry), 'Saves this scenario as a small .json file, to keep or to send to a friend.');
      add('Delete', async () => { if (confirm(`Delete your scenario “${name}”?`)) { await scenarios.remove(opts.id); drawCards(); } });
    }
    wrap.append(b, acts); return wrap;
  }
  async function drawCards() {
    const grid = $('m-cards'); grid.textContent = '';
    const mine = (await scenarios.list()).filter((e) => presets.has(e.preset)).sort((a, b) => b.created - a.created);
    for (const e of mine) grid.appendChild(cardOf(e.preset, e.name, `Yours, from ${names.get(e.preset) || e.preset}: ${describe(e.settings)}.`, { mine: true, id: e.id, settings: e.settings, entry: e }));
    for (const [key, name, about] of shown) grid.appendChild(cardOf(key, name, about));
    const imp = document.createElement('label'); imp.className = 'file m-import-card';
    imp.innerHTML = '<b>Import a scenario</b><span>A .json file saved with Export, yours or a friend’s.</span><input id="m-scenario-file" type="file" accept=".json,application/json" hidden>';
    imp.querySelector('input').addEventListener('change', importScenario);
    grid.appendChild(imp);
  }
  function choose(c, customize) {
    choice = { ...c, settings: { ...(c.settings || settingsOf(presetOf(c.preset))) }, slots: c.slots || [newSlot()] };
    chosen = c.preset;
    view('where'); $('m-step').textContent = `${choice.name}: where should it run?`;
    fillCustom(); openCustom(customize); drawSlots();
  }
  // -- species slots: each a new species (the scenario's founders under a name of their own) or a
  // fork of one from the library; names suggested from the voice's syllables, a dice for another --
  const hueOf = () => Math.round(Math.random() * 1000) / 1000;
  function newSlot() { return { kind: 'new', name: suggestName(undefined, []), hue: hueOf() }; }
  let libEntries = [];
  async function drawSlots(fresh = true) {
    if (fresh) {  // drawn at once from the library as last read, again when the read shows a change
      const known = libEntries.map((e) => `${e.sid}:${e.name}`).join();
      drawSlots(false);
      libEntries = await library.list();
      if (libEntries.map((e) => `${e.sid}:${e.name}`).join() === known) return;
    }
    const box = $('m-slot-rows'); box.textContent = '';
    const taken = () => choice.slots.map((x) => x.name);
    choice.slots.forEach((sl, j) => {
      const row = document.createElement('div'); row.className = 'm-slot'; row.dataset.slot = String(j);
      const pick = document.createElement('select'); pick.className = 'm-slot-kind'; pick.setAttribute('aria-label', 'Which species');
      pick.innerHTML = '<option value="">New species</option>' + libEntries.map((e) => `<option value="${e.sid}">${e.name.replace(/</g, '&lt;')} (a fork)</option>`).join('');
      pick.value = sl.kind === 'lib' ? sl.sid : '';
      const name = document.createElement('input'); name.className = 'm-slot-name'; name.maxLength = 24; name.spellcheck = false; name.value = sl.name; name.setAttribute('aria-label', 'Its name');
      const dice = document.createElement('button'); dice.type = 'button'; dice.className = 'm-dice'; dice.textContent = '🎲'; dice.title = 'Another name'; dice.setAttribute('aria-label', 'Another name');
      const sw = document.createElement('i'); sw.className = 'm-swatch'; sw.style.background = `hsl(${Math.round(sl.hue * 360)} 62% 55%)`;
      row.append(sw, pick, name, dice);
      if (sl.kind === 'lib') {
        const num = document.createElement('button'); num.type = 'button'; num.className = 'm-tweak'; num.textContent = numbered(sl.from, [...libEntries.map((e) => e.name), ...taken()]);
        num.title = 'Name it after the species it is forked from'; num.onclick = () => { sl.name = num.textContent; name.value = sl.name; };
        const note = document.createElement('span'); note.className = 'm-dim'; note.textContent = `forked from ${sl.from}`;
        row.append(num, note);
      }
      if (choice.slots.length > 1) { const x = document.createElement('button'); x.type = 'button'; x.className = 'm-x'; x.textContent = '×'; x.setAttribute('aria-label', 'Remove this species'); x.onclick = () => { choice.slots.splice(j, 1); drawSlots(false); }; row.append(x); }
      pick.onchange = () => {
        const e = libEntries.find((v) => v.sid === pick.value);
        choice.slots[j] = e ? { kind: 'lib', sid: e.sid, from: e.name, name: suggestName(undefined, taken()), hue: e.hue ?? hueOf() } : newSlot();
        drawSlots(false);
      };
      name.oninput = () => { sl.name = name.value.slice(0, 24); };
      dice.onclick = () => { sl.name = suggestName(undefined, taken()); name.value = sl.name; };
      box.appendChild(row);
    });
    $('m-slot-add').hidden = choice.slots.length >= 4;
  }
  $('m-slot-add').onclick = () => { if (choice.slots.length < 4) { choice.slots.push(newSlot()); drawSlots(false); } };
  // the slots as the engine takes them: a new species, or a fork's file (the library's bytes)
  async function slotsOf(c) {
    const out = [];
    for (const sl of c.slots || []) {
      const name = (sl.name || '').trim() || suggestName();
      if (sl.kind === 'lib') { const e = await library.get(sl.sid); if (!e) throw new Error(`${sl.from} is no longer in your library`); out.push({ kind: 'file', bytes: e.bytes, name, hue: sl.hue, from: { sid: e.sid, name: e.name } }); }
      else out.push({ kind: 'new', name, hue: sl.hue });
    }
    return out;
  }
  function openCustom(open) { $('m-custom').hidden = !open; $('m-custom-toggle').setAttribute('aria-expanded', String(open)); $('m-custom-toggle').textContent = open ? 'Hide the settings' : 'Customize'; }
  $('m-custom-toggle').onclick = () => openCustom($('m-custom').hidden);
  const changedRules = (c, where) => { const r = rulesOf(presetOf(c.preset), c.settings, where); return Object.keys(r).length ? r : null; };
  const labelOf = (c) => (c.saved || !changedRules(c, 'server') ? c.name : `${c.name} (customized)`);
  async function runHere(anyway) {
    const c = choice; let slots;
    const big = largeFor(c);
    if (big && !anyway) { warnLarge(big); return; }
    try { slots = await slotsOf(c); } catch (error) { $('m-browser-note').textContent = error.message; return; }
    picker(false); await openBrowser(c.preset, null, labelOf(c), changedRules(c, 'browser'), null, slots);
  }
  // the settings form: the choice's settings in, the visitor's changes out
  function fillCustom() {
    const s = choice.settings; const most = LIMITS.server;
    $('m-c-size').value = String(s.size); $('m-c-size').max = String(most.size);
    $('m-c-founders').value = String(s.founders); $('m-c-founders').max = String(most.founders);
    $('m-c-pace').value = String(s.pace);
    for (const [k] of SWITCHES) $(`m-c-${k}`).checked = !!s[k];
    $('m-c-name').value = choice.saved ? choice.name : '';
    $('m-c-name').placeholder = `${names.get(choice.preset) || choice.name}, my way`;
    $('m-c-state').textContent = '';
    placeChoices();
  }
  function readCustom() {
    const s = { size: Number($('m-c-size').value), founders: Number($('m-c-founders').value), pace: Number($('m-c-pace').value) };
    for (const [k] of SWITCHES) s[k] = $(`m-c-${k}`).checked;
    choice.settings = clampSettings(s, 'server'); $('m-c-state').textContent = '';
    placeChoices();
  }
  for (const id of ['m-c-size', 'm-c-founders', 'm-c-pace', ...SWITCHES.map(([k]) => `m-c-${k}`)]) $(id).addEventListener('change', readCustom);
  $('m-c-size').addEventListener('input', readCustom); $('m-c-founders').addEventListener('input', readCustom);
  $('m-c-reset').onclick = () => { choice.settings = settingsOf(presetOf(choice.preset)); fillCustom(); };
  $('m-c-save').onclick = async () => {
    const name = ($('m-c-name').value.trim() || $('m-c-name').placeholder).slice(0, 40);
    const entry = { id: choice.saved || `s-${Date.now().toString(36)}`, name, preset: choice.preset, settings: { ...choice.settings }, created: Date.now() };
    const out = await scenarios.put(entry);
    if (!out.ok) { $('m-c-state').textContent = out.full ? 'This browser’s storage is full: Export the scenario to keep it as a file.' : `Not kept in this browser (${out.error}). Export keeps it as a file.`; return; }
    choice.saved = entry.id; choice.name = name; $('m-step').textContent = `${name}: where should it run?`;
    $('m-c-state').textContent = 'Saved: it is a card of its own now.'; drawCards();
  };
  $('m-c-export').onclick = () => exportScenario({ name: ($('m-c-name').value.trim() || $('m-c-name').placeholder).slice(0, 40), preset: choice.preset, settings: choice.settings });
  function exportScenario(entry) {
    const file = scenarioFile(entry, presetOf(entry.preset));
    download(new TextEncoder().encode(JSON.stringify(file, null, 1)), `${entry.name.replace(/[^\w.-]+/g, '-').toLowerCase() || 'scenario'}.json`);
  }
  async function importScenario(e) {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const got = readScenario(await f.text(), presets);
      const out = await scenarios.put({ ...got, id: `s-${Date.now().toString(36)}`, created: Date.now() });
      $('m-pick-note').textContent = out.ok ? `“${got.name}” is one of your scenarios now.` : `Not kept in this browser (${out.full ? 'its storage is full' : out.error}).`;
      drawCards();
    } catch (error) { $('m-pick-note').textContent = `${f.name}: ${error.message}`; }
  }
  // the two choices, as the settings and the server allow
  function placeChoices() {
    if (!choice) return;
    const s = choice.settings;
    const plain = (choice.slots || []).length <= 1 && (choice.slots || []).every((x) => x.kind === 'new');
    const there = tooLarge(s, 'server') || (!plain && !feature('slots') ? 'This server cannot start several species or one from your library yet; run it in this browser.' : '');
    const base = settingsOf(presetOf(choice.preset)); const big = largeFor(choice);
    $('m-browser').disabled = false;
    $('m-browser').title = 'Runs in this tab while you watch it';
    $('m-browser-note').textContent = big ? `A large world for a tab (${big.animals} animals, ${Math.round(big.size)} m): it runs slowly, and only while you watch.` : 'In this tab while you watch it, one world at a time. Pausing keeps it in this browser.';
    const configured = !!remotes.server;
    $('m-server').disabled = !serverState.ok || !!there;
    $('m-server').title = serverState.ok ? (there || 'Your remote server runs it, also while nobody watches') : configured ? (serverState.reason || 'Testing your server') : 'No server configured: set one up in Settings';
    $('m-server-note').textContent = serverState.ok ? (there || `It keeps running while nobody watches (${hwText(serverState.hw)}).`) : !configured ? 'No server configured.' : serverState.tested ? serverState.reason : 'Testing your server…';
    $('m-server-setup').hidden = serverState.ok;
    $('m-c-note').textContent = same(s, base) ? `As the scenario comes. A browser tab runs about ${LARGE.animals} animals on ${LARGE.size} m at their own speed or faster; a remote server runs larger worlds at speed.`
      : `Changed: ${describe(s)}.`;
  }
  // the sheet's views: the start (run it here, or a replay), the scenarios, where it lives, the replays
  function view(name) {
    for (const [id, v] of [['m-start', 'start'], ['m-cards', 'cards'], ['m-where-step', 'where'], ['m-replays', 'replays'], ['m-arena-step', 'arena']]) $(id).hidden = v !== name;
    $('m-start-back').hidden = name === 'start' || name === 'where';
    $('m-pick-note').hidden = name !== 'cards';
    $('m-power').hidden = !PUBLIC || !!remotes.server || !(name === 'start' || name === 'cards');  // a server of one's own: for those who want it
    $('m-step').textContent = { start: 'Wildlife', cards: 'Choose a scenario', replays: 'Watch a replay', arena: 'Arena' }[name] || $('m-step').textContent;
    if (name === 'arena') arenaPick();
  }
  const picker = (open) => {
    $('m-picker').hidden = !open; view(catalogue.length || !$('m-runs-open').hidden || !$('m-arena').hidden ? 'start' : 'cards');
    $('m-picker-close').hidden = !current;
    if (open) refresh();
  };
  $('m-new').onclick = () => picker(true);
  $('m-picker-close').onclick = () => picker(false);
  $('m-back').onclick = () => view('cards');
  $('m-start-back').onclick = () => view('start');
  $('m-run-here').onclick = () => view('cards');
  $('m-replay').onclick = () => view('replays');
  $('m-runs-open').onclick = () => { picker(false); openWorlds(); };
  $('m-power-link').onclick = (e) => { e.preventDefault(); picker(false); openSettings(); };
  $('m-browser').onclick = () => runHere(false);
  // a large world started in the tab: what to expect first (LARGE in customize.js says where large begins)
  function largeFor(c) {
    const r = { ...baseOf(presetOf(c.preset)), ...(changedRules(c, 'browser') || {}) };
    const animals = (c.slots || []).length > 1 ? Number(r.founders || 0) * c.slots.length : Number(r.founders || 0);
    const size = Math.max(Number(r.width || 0), Number(r.height || 0));
    return animals > LARGE.animals || size > LARGE.size ? { animals, size } : null;
  }
  function warnLarge(big) {
    $('m-large-text').textContent = `This world starts with ${big.animals} animals on ${Math.round(big.size)} by ${Math.round(big.size)} m. A browser tab runs worlds of up to about ${LARGE.animals} animals and ${LARGE.size} m at their own speed or faster.`;
    $('m-large-server').hidden = !serverState.ok; $('m-large-setup').hidden = serverState.ok;
    $('m-large').hidden = false;
  }
  $('m-large-close').onclick = () => { $('m-large').hidden = true; };
  $('m-large-start').onclick = () => { $('m-large').hidden = true; runHere(true); };
  $('m-large-server').onclick = () => { $('m-large').hidden = true; startOn('server', $('m-server'), $('m-server-note')); };
  $('m-large-setup').onclick = (e) => { e.preventDefault(); $('m-large').hidden = true; picker(false); openSettings(); };
  $('m-server-setup').onclick = (e) => { e.preventDefault(); picker(false); openSettings(); };
  // a file's bytes as base64 for a JSON body (a species file can be megabytes: a stretch at a time)
  const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  async function startOn(kind, button, note) {
    const c = choice; button.disabled = true; const was = note.textContent; note.textContent = 'Starting…';
    try {
      const slots = (await slotsOf(c)).map((x) => (x.kind === 'file' ? { species: b64(x.bytes), name: x.name, hue: x.hue, forked_from: x.from } : { generated: true, name: x.name, hue: x.hue }));
      const w = await post(kind, '', { preset: c.preset, rules: changedRules(c, 'server'), name: labelOf(c), slots });
      picker(false); await watch(w.world, labelOf(c), true, 1, kind);
    } catch (error) { note.textContent = `Could not start: ${error.message}`; return; } finally { button.disabled = false; }
    note.textContent = was;
  }
  $('m-server').onclick = () => startOn('server', $('m-server'), $('m-server-note'));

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

  // -- the server: a test (its health, then a call with the access key, each with a short timeout),
  // its answer kept for the choices; a quiet test again at every page load --------------------------
  let serverState = { ok: false, reason: '', hw: null, tested: false };
  const feature = (name) => !!(serverState.ok && serverState.hw && serverState.hw.features && serverState.hw.features[name]);
  const hwText = (h) => (h ? [h.cores ? `${h.cores} cores` : '', h.memory_gb ? `${h.memory_gb} GB memory` : '', h.worlds_at_once || h.slots ? `${h.worlds_at_once || h.slots} worlds at once` : ''].filter(Boolean).join(', ') : '');
  async function timed(url, opts = {}, ms = 6000) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
    try { return await fetch(url, { ...opts, signal: ctl.signal, cache: 'no-store' }); } finally { clearTimeout(t); }
  }
  async function testServer(conf) {
    if (!conf || !/^https?:\/\/[^\s/]+/.test(conf.url || '')) return { ok: false, reason: 'Give the server’s address: it starts with https:// (or http:// for a computer at home).' };
    if (!conf.token) return { ok: false, reason: 'Give the access key the server printed when it started.' };
    const base = conf.url.replace(/\/+$/, '');
    const local = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(base);
    if (location.protocol === 'https:' && base.startsWith('http:') && !local) return { ok: false, reason: 'Blocked: this page is served over HTTPS, and a browser does not let it call an HTTP server. Give the server an HTTPS address (DEPLOY.md shows how).' };
    let health;
    try { health = await (await timed(`${base}/health`)).json(); }
    catch (error) { return { ok: false, reason: error && error.name === 'AbortError' ? 'Unreachable: the server did not answer in time. It may be off, still starting, or behind a firewall.' : 'Unreachable: nothing answers at this address, or the server does not let this page call it (its --origins).' }; }
    if (!health || !health.wild) return { ok: false, reason: 'Something answers at this address, but it is not a Wildlife compute server.' };
    try {
      const r = await timed(`${base}/worlds`, { headers: { Authorization: `Bearer ${conf.token}` } });
      if (r.status === 401) return { ok: false, reason: 'Wrong access key: the server turned it down. The key is printed when the server starts, and kept in its data folder.' };
      if (!r.ok) return { ok: false, reason: `The server answered with an error (${r.status}).` };
      const list = await r.json();
      return { ok: true, reason: '', hw: { worlds_at_once: list.slots, threads: list.threads, ...health }, list };
    } catch { return { ok: false, reason: 'The server answered its health check, but not the call with the access key.' }; }
  }
  function showServer() {
    const s = serverState; const has = !!remotes.server;
    const tone = !has ? '' : !s.tested ? 'wait' : s.ok ? 'ok' : 'bad';
    $('m-server-dot').className = `m-dot ${tone}`; $('m-gear-dot').className = `m-dot ${tone}`; $('m-gear-dot').hidden = !has;
    $('m-server-text').textContent = !has ? 'No server yet.' : !s.tested ? 'Testing…' : s.ok ? `Ready: ${hwText(s.hw)}.` : s.reason;
    $('m-server-forget').hidden = !has;
    $('m-import-server').disabled = !s.ok;
    $('m-gear').title = !has ? 'Settings' : s.ok ? `Settings · server ready (${hwText(s.hw)})` : `Settings · server: ${s.reason}`;
    placeChoices();
  }
  async function retest(quiet) {
    if (!remotes.server) { serverState = { ok: false, reason: '', hw: null, tested: false }; lists.server = null; showServer(); return serverState; }
    if (!quiet) { serverState = { ...serverState, tested: false }; showServer(); }
    const out = await testServer(remotes.server.conf);
    serverState = { ...out, tested: true }; lists.server = out.ok ? out.list : null;
    showServer(); return serverState;
  }

  // -- settings: the server's address and key, and the page's toggles ---------------------------------
  const TOGGLES = [['m-set-sound', 'sound'], ['m-set-captions', 'm-captions'], ['m-set-director', 'director']];
  function openSettings() {
    for (const [box, button] of TOGGLES) $(box).checked = $(button).getAttribute('aria-pressed') === 'true';
    if (remotes.server) { $('m-server-url').value = remotes.server.conf.url; $('m-server-token').value = remotes.server.conf.token; }
    $('m-settings').hidden = false; showServer();
  }
  for (const [box, button] of TOGGLES) $(box).addEventListener('change', () => { if ($(box).checked !== ($(button).getAttribute('aria-pressed') === 'true')) $(button).click(); });
  $('m-gear').onclick = openSettings;
  $('m-settings-close').onclick = () => { $('m-settings').hidden = true; };
  $('m-server-test').onclick = async () => {
    const conf = { url: $('m-server-url').value.trim().replace(/\/+$/, ''), token: $('m-server-token').value.trim() };
    store.set('wild.server', conf); remotes.server = serverRemote(conf);
    $('m-server-test').disabled = true;
    try { await retest(false); } finally { $('m-server-test').disabled = false; }
    refresh();
  };
  $('m-server-forget').onclick = () => {
    remotes.server = null; store.set('wild.server', null); lists.server = null;
    $('m-server-url').value = ''; $('m-server-token').value = ''; retest(true); refresh();
  };

  // -- the runs: this browser's (one plays at a time; pausing or opening another keeps it here) and
  // the server's (several at once; a paused one holds its checkpoint and uses no CPU) ----------------
  let localRun = null;  // the browser world on screen as a run: {id, name, scenario, preset, created, spark}
  const sparks = store.get('wild.sparks') || {};  // a remote run's animals alive, a point a refresh
  function newRun(preset, label) { return { id: `r-${Date.now().toString(36)}`, name: label, scenario: names.get(preset) || (preset ? preset : 'a file'), preset, created: Date.now(), spark: [] }; }
  const liveLocal = () => !!(localRun && current && current.where === 'browser');
  setInterval(() => {  // the on-screen browser run's numbers, and a point of its sparkline every 10 world s
    if (!liveLocal() || !state.snapshot) return;
    localRun.seconds = state.snapshot.seconds; localRun.alive = state.snapshot.animals.filter((a) => !a.beast).length;
    const at = Math.floor(localRun.seconds / 10);
    if (localRun.sparkAt !== at) { localRun.sparkAt = at; localRun.spark = [...(localRun.spark || []), localRun.alive].slice(-120); }
  }, 1000);
  let saving = null;
  async function saveLocal() {  // the browser run kept in this browser (its population file, compact)
    if (!liveLocal()) return { ok: true };
    const run = localRun; let bytes;
    try { if (!state.playing) await hooks.engine().control({ playing: false }); bytes = await hooks.exportBytes(); } catch (error) { return { ok: false, error: error.message }; }
    const species = ((state.snapshot && state.snapshot.lineages) || []).map((l) => l.name);
    const entry = { ...run, bytes, saved: Date.now(), seconds: state.snapshot ? state.snapshot.seconds : run.seconds || 0, alive: run.alive, ...(species.length ? { species } : {}) };
    const out = await runs.put(entry);
    if (!out.ok) full(entry, out);
    return out;
  }
  function full(entry, out) {
    $('m-full-text').textContent = out.full ? `This browser’s storage is full, so “${entry.name}” is not kept here. Export it to keep it as a file.`
      : `“${entry.name}” could not be kept in this browser (${out.error}). Export it to keep it as a file.`;
    $('m-full-export').onclick = () => { download(entry.bytes, runFile(entry)); $('m-full').hidden = true; };
    $('m-full').hidden = false;
  }
  $('m-full-close').onclick = () => { $('m-full').hidden = true; };
  const runFile = (r) => `${(r.name || 'world').replace(/[^\w.-]+/g, '-').toLowerCase()}-${Math.floor(r.seconds || 0)}s.wild`;
  async function leaveLocal() { if (liveLocal()) { if (saving) await saving; await saveLocal(); } localRun = null; }
  let quiet = false;  // a run opened to watch, paused without keeping it again
  $('play').addEventListener('click', () => {  // pausing a browser run keeps it
    if (liveLocal() && !state.playing && !quiet) saving = saveLocal().then((out) => { saving = null; drawRuns(); return out; });
  });
  async function pauseLocal() {
    if (state.playing) $('play').click(); else saving = saveLocal();
    const out = await saving; saving = null; drawRuns(); return out;
  }
  async function resumeLocal(entry, play = true) {  // Watch opens it paused, Resume opens it and plays
    if (!(liveLocal() && localRun.id === entry.id)) {
      const run = { ...entry }; delete run.bytes;
      $('m-worlds').hidden = true; picker(false);
      await leaveLocal();  // the run on screen kept first, then this one opens paused or playing as asked
      state.playing = play; $('play').textContent = play ? 'Pause' : 'Play';
      await openBrowser(entry.preset, entry.bytes, entry.name, null, run);
    }
    if (state.playing !== play) { quiet = !play; $('play').click(); quiet = false; }
    drawRuns();
  }

  async function refresh() {
    for (const kind of ['server']) {
      if (!remotes[kind] || !serverState.ok) { if (!remotes.server) lists[kind] = null; continue; }
      try { lists[kind] = await get(kind, ''); } catch (error) {
        lists[kind] = null;
        if (kind === 'server') { serverState = { ok: false, tested: true, reason: `The server stopped answering: ${error.message}`, hw: null }; showServer(); }
      }
    }
    const aws = null; const server = lists.server;
    for (const [kind, list] of [['server', server]]) for (const w of (list ? list.worlds : [])) {
      if (w.alive === null || w.alive === undefined) continue;
      const key = `${kind}:${w.world}`; const sp = sparks[key] || (sparks[key] = { at: -1, v: [] });
      const at = Math.floor((w.seconds || 0) / 10); if (sp.at !== at) { sp.at = at; sp.v = [...sp.v, w.alive].slice(-120); }
    }
    store.set('wild.sparks', sparks);
    const all = server ? server.worlds : [];
    const live = all.filter((w) => ['running', 'waiting'].includes(w.state)).length + (liveLocal() && state.playing ? 1 : 0);
    $('m-count').textContent = live ? `(${live} running)` : '';
    await drawRuns();
  }
  function spark(values) {
    const c = document.createElement('canvas'); c.className = 'm-spark'; c.width = 96; c.height = 24;
    const v = (values || []).filter((x) => Number.isFinite(x)); if (v.length < 2) return c;
    const g = c.getContext('2d'); const hi = Math.max(...v, 1); const lo = Math.min(...v, 0);
    g.strokeStyle = T; g.lineWidth = 1.5; g.beginPath();
    v.forEach((x, i) => { const px = (i / (v.length - 1)) * (c.width - 2) + 1; const py = c.height - 2 - ((x - lo) / Math.max(1, hi - lo)) * (c.height - 4); if (i) g.lineTo(px, py); else g.moveTo(px, py); });
    g.stroke(); return c;
  }
  function runRow(box, r) {  // r: {name, info, spark, on, acts: [[label, fn], ...]}
    const row = document.createElement('div'); row.className = 'm-row' + (r.on ? ' m-on' : ''); row.dataset.run = r.id;
    row.innerHTML = '<div><b></b><span class="m-dim"></span></div><div class="m-acts"></div>';
    row.querySelector('b').textContent = `${r.name} `; row.querySelector('span').textContent = r.info;
    row.insertBefore(spark(r.spark), row.querySelector('.m-acts'));
    const acts = row.querySelector('.m-acts');
    for (const [text, fn] of r.acts) { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.dataset.act = text.toLowerCase(); b.onclick = fn; acts.appendChild(b); }
    box.appendChild(row);
  }
  const when = (t) => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const head = (box, text) => { const h = document.createElement('h3'); h.textContent = text; box.appendChild(h); };
  let drawing = null;
  async function drawRuns() {
    if (drawing) return drawing;
    drawing = (async () => {
      const kept = await runs.list(); const byId = new Map(kept.map((r) => [r.id, r]));
      if (liveLocal()) byId.set(localRun.id, { ...(byId.get(localRun.id) || {}), ...localRun, live: true });
      const box = $('m-rows-local'); box.textContent = ''; head(box, 'In this browser');
      const local = [...byId.values()].sort((a, b) => (b.live ? 1 : 0) - (a.live ? 1 : 0) || b.created - a.created);
      if (!local.length) { const p = document.createElement('p'); p.className = 'm-dim'; p.textContent = 'No runs here yet. A world you run in this tab is kept here when you pause it or open another.'; box.appendChild(p); }
      for (const r of local) {
        const running = r.live && state.playing;
        const sp = r.live ? ((state.snapshot && state.snapshot.lineages) || []).map((l) => l.name) : r.species || [];
        const info = [r.scenario, sp.length ? sp.join(', ') : '', 'in this browser', running ? 'running' : 'paused', `${clock(r.seconds)} world time`, r.alive !== undefined ? `${r.alive} alive` : '', r.live ? 'on screen' : `kept ${when(r.saved || r.created)}`].filter(Boolean).join(' · ');
        const acts = [];
        if (!r.live) acts.push(['Watch', () => resumeLocal(r, false)]);
        if (running) acts.push(['Pause', () => pauseLocal()]); else acts.push(['Resume', () => resumeLocal(byId.get(r.id))]);
        if (r.live) acts.push(['Species', () => { $('m-worlds').hidden = true; $('m-export-sheet').hidden = false; $('m-export-species').click(); }]);
        acts.push(['Export', async () => { if (r.live) exportWorld(); else download(r.bytes, runFile(r)); }]);
        acts.push(['Delete', async () => {
          if (!confirm(`Delete “${r.name}” from this browser?`)) return;
          await runs.remove(r.id);
          if (r.live) { localRun = null; hooks.close(); current = null; remember(); show(); $('m-worlds').hidden = true; picker(true); }  // its workers ended
          drawRuns();
        }]);
        runRow(box, { id: r.id, name: r.name, info, spark: r.spark, on: r.live, acts });
      }
      for (const [kind, list, el] of [['server', lists.server, $('m-rows-server')]]) {
        el.textContent = '';
        if (kind === 'server' && !remotes.server) continue;
        if (!list) {
          if (kind === 'server') { head(el, 'On your server'); const p = document.createElement('p'); p.className = 'm-dim'; p.textContent = serverState.tested ? `Not reached: ${serverState.reason}` : 'Testing the server…'; el.appendChild(p); }
          continue;
        }
        head(el, 'On your remote server');
        if (!list.worlds.length) { const p = document.createElement('p'); p.className = 'm-dim'; p.textContent = 'No runs there yet. Start one from New world.'; el.appendChild(p); }
        for (const w of list.worlds) {
          const label = w.name && w.name !== w.preset ? w.name : names.get(w.preset) || w.preset;
          const speed = w.speed === 0 ? 'Max' : `${w.speed}x`;
          const info = [names.get(w.preset) || w.preset, 'on the remote server', w.state, w.seconds ? `${clock(w.seconds)} world time` : '', w.alive !== null && w.alive !== undefined ? `${w.alive} alive` : '',
            w.state === 'running' ? `${speed}${w.runs_at ? ` (runs at ${w.runs_at.toFixed(1)}x)` : ''}` : '', when(w.created * 1000)].filter(Boolean).join(' · ');
          const acts = [['Watch', () => { $('m-worlds').hidden = true; watch(w.world, label, !['stopped', 'done', 'failed', 'paused'].includes(w.state), w.speed, kind); }]];
          const act = (what) => async () => { await post(kind, `${w.world}/${what}`, {}).catch((e) => alert(e.message)); refresh(); };
          if (kind === 'server') {
            if (['running', 'waiting'].includes(w.state)) acts.push(['Pause', act('pause')]);
            if (['paused', 'stopped'].includes(w.state)) acts.push(['Resume', act('resume')]);
          }
          if (kind === 'server' && feature('species_export')) acts.push(['Species', async () => {
            const name = prompt('A name for the species saved from this run', suggestName()); if (!name) return;
            try {
              const got = await post(kind, `${w.world}/species`, { n: 20, clade: null, name: name.slice(0, 24), hue: Math.random(), seed: Math.floor(Math.random() * 1e9) });
              alert(`${got.name || name} is in the server's species${got.id ? '' : ''}; open Species to see it.`);
            } catch (error) { alert(`Could not save a species: ${error.message}`); }
          }]);
          acts.push(['Export', async () => {
            try {
              const r = remotes[kind]; const res = await fetch(r.url(`${w.world}/export`), { cache: 'no-store', headers: r.headers });
              if (!res.ok) throw new Error((await res.json()).error || res.status);
              download(new Uint8Array(await res.arrayBuffer()), runFile({ name: label, seconds: w.seconds }));
            } catch (error) { alert(`Could not export: ${error.message}`); }
          }]);
          acts.push(['Delete', async () => {
            if (!confirm('Delete this run and its saved frames and checkpoints?')) return;
            await post(kind, `${w.world}/delete`, {}).catch((e) => alert(e.message));
            if (current && current.world === w.world) { hooks.leave(); current = null; remember(); show(); picker(true); }
            refresh();
          }]);
          runRow(el, { id: w.world, name: label, info, spark: (sparks[`${kind}:${w.world}`] || {}).v, on: !!(current && current.world === w.world), acts });
        }
      }
      $('m-runs-open').hidden = !(local.length || lists.server);
    })();
    try { await drawing; } finally { drawing = null; }
  }
  function openWorlds() { $('m-worlds').hidden = false; refresh(); }
  $('m-list').onclick = openWorlds;
  $('m-worlds-close').onclick = () => { $('m-worlds').hidden = true; };
  $('m-runs-new').onclick = () => { $('m-worlds').hidden = true; picker(true); };
  $('m-runs-settings').onclick = (e) => { e.preventDefault(); $('m-worlds').hidden = true; openSettings(); };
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
    tour.quiet();  // a world starts: no tour over it
    picker(false);  // the start sheet closed, also for a replay opened by its address (?replay=)
    await leaveLocal();
    arena.stop(); $('m-score').hidden = true; $('m-results').hidden = true;
    const manifest = await (await fetch(`${REPLAYS}${slug}/manifest.json`, { cache: 'no-store' })).json();
    current = { where: 'replay', slug, name: manifest.title };
    remember(); show(); setSpeed(manifest.speed || 1, true);
    $('m-about-text').textContent = manifest.blurb || ''; $('m-about').hidden = !manifest.blurb;  // what makes this species worth watching
    await hooks.watchReplay(REPLAYS, slug, manifest, $('m-timeline'));
    $('play').disabled = false; $('m-export').disabled = true;
  }
  // -- the brain of the animal followed: the readings the page polls for it (state.read: a world in
  // this tab, or a replay's readings recorded beside its frames, evolve --brain-reads), a strip a region
  const CONS = ['', 'b', 'd', 'g', 'p', 't', 'k', 'm', 'n', 's', 'sh', 'f', 'l', 'w', 'y', '!', 'rr'], VOWS = ['a', 'e', 'i', 'o', 'u'];
  const spellNotes = (notes) => notes.map((i) => CONS[Math.floor(i / 5)] + VOWS[i % 5]).join('');  // wild.voice.spell
  const REGION_LABEL = { sensory: 'senses', module_0: 'region 1', module_1: 'region 2', module_2: 'region 3', association: 'association',
    observer: 'observer', prefrontal: 'working trace', history: 'recent moments', recall: 'recall 1', recall_1: 'recall 2',
    next: 'what comes next', next_1: 'what comes next 2', motor: 'motor: its actions' };
  const ORDER = (n) => { const i = Object.keys(REGION_LABEL).indexOf(n); return i < 0 ? 50 : i; };
  let brainShut = null;  // the animal whose brain was closed (another click opens the next one's)
  $('m-brain-close').onclick = () => { brainShut = state.selected; $('m-brain').hidden = true; };
  function strip(c, values, colour) {
    const k = c.getContext('2d'); const w = c.width, h = c.height; k.fillStyle = '#0d1119'; k.fillRect(0, 0, w, h);
    const cw = w / Math.max(1, values.length);
    values.forEach((x, i) => { const v = Math.max(0, Math.min(1, Math.abs(x))); k.fillStyle = `rgba(${colour},${0.08 + 0.92 * v})`; k.fillRect(i * cw, 0, Math.max(1, cw - 0.6), h); });
  }
  function drawBrain() {
    const r = state.read; const uid = state.selected;
    const on = uid !== null && uid !== undefined && uid !== brainShut && !!(r && r.uid === uid && r.regions);
    $('m-brain').hidden = !on; if (!on) return;
    const a = ((state.snapshot && state.snapshot.animals) || []).find((v) => v.uid === uid);
    const line = a && state.snapshot.lineages && state.snapshot.lineages.length > 1 && state.snapshot.lineages[a.sp] ? ` · ${state.snapshot.lineages[a.sp].name}` : '';
    $('m-brain-title').textContent = `Animal ${uid}${line}${a ? ` · generation ${a.generation}` : ''}`;
    const motor = r.regions.motor || []; const top = motor.length ? motor.indexOf(Math.max(...motor)) : -1;
    $('m-brain-line').textContent = [top >= 0 && state.actions && state.actions[top] ? `choosing: ${state.actions[top]}` : '', r.mode ? `mode: ${r.mode}` : '',
      Number.isFinite(Number(r.lessons)) ? `${r.lessons} lessons learned` : ''].filter(Boolean).join(' · ');
    const box = $('m-brain-regions'); const names = Object.keys(r.regions).sort((p, q) => ORDER(p) - ORDER(q));
    if (box.dataset.names !== names.join()) {
      box.dataset.names = names.join(); box.textContent = '';
      for (const n of names) {
        const row = document.createElement('div'); row.className = 'm-region';
        row.innerHTML = `<span></span><canvas data-region="${n}" width="360" height="14"></canvas>`;
        const modules = names.filter((m) => m.startsWith('module_')).length;  // the top cortical region numbered after them
        row.querySelector('span').textContent = n === 'association' ? `region ${modules + 1}` : n.startsWith('module_') ? `region ${Number(n.slice(7)) + 1}`
          : REGION_LABEL[n] || n.replace(/_/g, ' ');
        box.appendChild(row);
      }
    }
    for (const c of box.querySelectorAll('canvas')) {
      const n = c.dataset.region; strip(c, r.regions[n] || [], n.startsWith('recall') ? '125,183,255' : n === 'motor' ? '120,220,140' : '242,193,78');
    }
    const words = (r.calls || []).slice(0, 6).map((c) => `“${spellNotes(c.notes || [])}”`);
    $('m-brain-words').textContent = words.length ? `Words it keeps: ${words.join(', ')}` : 'It keeps no words yet.';
  }
  setInterval(drawBrain, 400);

  function chapter(c) {  // a chapter gone to: its title over the world for a moment
    const el = $('m-caption'); el.textContent = c.title; el.classList.add('shown');
    clearTimeout(chapter.t); chapter.t = setTimeout(() => el.classList.remove('shown'), 4000);
  }

  // -- opening a world ------------------------------------------------------------------------------
  function remember() { store.set('wild.current', current && ['aws', 'server'].includes(current.where) ? current : null); }
  async function openBrowser(preset, bytes, label, rules, run, slots) {
    tour.quiet();  // a world starts: no tour over it
    await leaveLocal();  // the browser run on screen kept first
    arena.stop(); $('m-score').hidden = true; $('m-results').hidden = true;
    current = { where: 'browser', preset, name: label || names.get(preset) || preset };
    localRun = run ? { ...run } : newRun(preset, current.name);
    remember(); show(); setSpeed(1, true);
    const opening = await hooks.openBrowser(preset, bytes, rules, slots && slots.length ? slots : null);
    if (slots && opening && opening.lineage_ids) {  // each fork kept in the library under its lineage's id: a rename reaches the world
      for (const [j, x] of slots.entries()) if (x.kind === 'file') {
        const e = await library.get(x.from.sid);
        if (e) await library.put({ ...e, sid: opening.lineage_ids[j], name: x.name, forked_from: x.from, ancestry: [...(e.ancestry || []), x.from], backup_of: null, record: [], created: Date.now() });
      }
      localRun.species = slots.map((x) => x.name);
    }
    $('play').disabled = false; $('m-export').disabled = false;
  }
  async function watch(world, name, atLive, speed, kind = 'server') {
    tour.quiet();  // a world starts: no tour over it
    await leaveLocal();
    arena.stop(); $('m-score').hidden = true; $('m-results').hidden = true;
    current = { where: kind, world, name: name || world };
    remember(); show();
    const v = speed === undefined ? 1 : speed === 0 ? 1000 : speed; setSpeed(v, true);
    await hooks.watchAws(world, current.name, atLive, $('m-timeline'), remotes[kind]);
    $('play').disabled = false; $('m-export').disabled = false;
  }
  function show() {
    $('m-name').textContent = current ? current.name : 'no world yet';
    $('m-where').textContent = current ? { server: 'Remote server', browser: 'This browser', replay: 'Replay', arena: 'Arena' }[current.where] : '';
    $('m-where').className = `m-tag ${current ? current.where : ''}`;
    $('m-timeline').hidden = !current || current.where === 'browser';
    $('m-about').hidden = !current || current.where !== 'replay' || !$('m-about-text').textContent;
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
  $('m-export').onclick = () => {
    const tabWorld = current && current.where === 'browser' && hooks.engine().exportSpecies;
    if (!tabWorld) { exportWorld(); return; }
    $('m-species-form').hidden = true; $('m-export-sheet').hidden = false;
  };
  $('m-export-close').onclick = () => { $('m-export-sheet').hidden = true; };
  $('m-export-world').onclick = () => { $('m-export-sheet').hidden = true; exportWorld(); };
  $('m-export-species').onclick = () => {
    const snap = state.snapshot; const clades = cladesOf(snap).filter((c) => c.count > 0).sort((a, b) => b.count - a.count);
    const which = $('m-species-which'); which.textContent = '';
    const all = document.createElement('option'); all.value = ''; all.textContent = `the whole population (${snap ? snap.animals.filter((a) => !a.beast).length : 0} alive)`; which.appendChild(all);
    for (const c of clades) { const o = document.createElement('option'); o.value = String(c.id); o.textContent = `the ${c.name} (${c.count} alive)`; which.appendChild(o); }
    $('m-species-name').value = suggestName();  // a new species: a name from the voice's syllables
    which.onchange = () => {};
    $('m-species-state').textContent = ''; $('m-species-form').hidden = false;
  };
  $('m-species-save').onclick = async () => {
    const which = $('m-species-which').value; const clades = cladesOf(state.snapshot); const c = clades.find((x) => String(x.id) === which);
    const name = ($('m-species-name').value || 'My species').trim().slice(0, 24);
    const hue = c ? (c.hue ?? cladeHue(c.id)) : (state.snapshot && state.snapshot.animals[0] ? state.snapshot.animals[0].hue % 1 : 0.5);
    $('m-species-save').disabled = true; $('m-species-state').textContent = 'Writing…';
    try {
      const more = { readings: readingsOf(c), vocabulary: vocabularyOf(c) };
      const bytes = new Uint8Array(await hooks.engine().exportSpecies({ n: Number($('m-species-n').value), clade: c ? c.id : null, name, hue, scenario: (current && current.preset) || '', seed: Math.floor(Math.random() * 1e9), more }));
      const out = await lib.save(bytes, { name });
      if ($('m-species-download').checked) download(out.ok ? await library.fileOf(out.entry) : bytes, `${name.replace(/[^\w.-]+/g, '-').toLowerCase() || 'species'}.species`);
      $('m-species-state').textContent = out.ok ? `Saved: ${name} is in your species.` : `Not kept in this browser (${out.full ? 'its storage is full' : out.error}); download it to keep it.`;
    } catch (error) { $('m-species-state').textContent = `Could not save: ${error.message}`; } finally { $('m-species-save').disabled = false; }
  };
  $('m-species-dice').onclick = () => { $('m-species-name').value = suggestName(); };
  // what the world shows of a species when it is saved: its young, kills and ages; its words
  function membersOf(c) {
    const snap = state.snapshot; if (!snap) return [];
    return snap.animals.filter((a) => !a.beast && (!c || cladesOf({ ...snap, animals: [a] }).some((x) => x.id === c.id)));
  }
  function readingsOf(c) {
    const m = membersOf(c); const snap = state.snapshot; if (!m.length || !snap) return {};
    const dt = (state.rules && state.rules.dt) || 0.2;
    const ages = m.filter((a) => a.born !== undefined).map((a) => snap.seconds - a.born * dt);
    return { animals_alive: m.length, young_per_animal: Math.round(m.reduce((t, a) => t + (a.raised || 0), 0) / m.length * 100) / 100,
      kills: m.reduce((t, a) => t + (a.kills || 0), 0), ...(ages.length ? { mean_age_seconds: Math.round(ages.reduce((t, v) => t + v, 0) / ages.length) } : {}) };
  }
  function vocabularyOf(c) {
    const m = membersOf(c); if (!state.glosses || !m.length) return [];
    const diet = m.filter((a) => (a.species || 0) === 1).length > m.length / 2 ? 1 : 0;
    return state.glosses.vocabulary(diet, 16).map((w) => ({ word: w.word, gloss: w.gloss, said: w.said }));
  }
  function download(bytes, file) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
    a.download = file; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  async function exportWorld() {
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
    $('m-import-name').textContent = file.name; $('m-import').hidden = false; $('m-import-server').hidden = !remotes.server; refresh();
  });
  $('m-import-close').onclick = () => { $('m-import').hidden = true; importing = null; };
  $('m-import-browser').onclick = async () => { const f = importing; $('m-import').hidden = true; if (f) await openBrowser(null, f.bytes, f.name); };
  for (const kind of ['server']) {
    const button = $(`m-import-${kind}`);
    button.onclick = async () => {
      const f = importing; if (!f) return; button.disabled = true;
      try { const w = await post(kind, `import?name=${encodeURIComponent(f.name)}`, null, f.bytes); $('m-import').hidden = true; await watch(w.world, f.name, true, 1, kind); }
      catch (error) { hooks.say(`Could not start it there: ${error.message}`); } finally { button.disabled = false; }
    };
  }

  // -- the arena: pick 2 to 4 species and a map, start; the scoreboard, the champions, the results --
  const arena = mountArena({ state, openArena: (m) => hooks.openArena(m) });
  const arenaMaps = (state.manifest.presets || []).filter((p) => p.name.startsWith('arena_'));
  $('m-arena').hidden = !arenaMaps.length;
  const MAPNAMES = { arena_neutral: 'Open ground: no one’s home', arena_rough: 'Rough ground: rocks and grass to hide in' };
  for (const m of arenaMaps) { const o = document.createElement('option'); o.value = m.name; o.textContent = MAPNAMES[m.name] || m.name.replace('arena_', ''); $('m-arena-map').appendChild(o); }
  let pool = []; let chosen2 = [];
  $('m-arena').onclick = () => view('arena');
  async function arenaPick() {
    $('m-arena-seed').value = $('m-arena-seed').value || String(1 + Math.floor(Math.random() * 1e6));
    pool = [...pool.filter((p) => p.from === 'a file'), ...(await arena.sources(SPECIES))];
    drawPool();
  }
  // the gallery's bred species: where the page names one (?species=, <meta name="wild-species">)
  const SPECIES = (() => { const b = new URLSearchParams(location.search).get('species') || document.querySelector('meta[name="wild-species"]')?.content || ''; return !b || b.endsWith('/') ? b : `${b}/`; })();
  function swatch(h) { return `<i class="m-swatch" style="background:hsl(${Math.round(((h % 1) + 1) % 1 * 360)} 62% 55%)"></i>`; }
  function drawPool() {
    const box = $('m-species-list'); box.textContent = '';
    if (!pool.length) box.innerHTML = '<p class="m-dim">No species yet. Breed one in a world here and Export it as a species, or add a friend’s .species files.</p>';
    for (const [k, item] of pool.entries()) {
      const h = item.header; const b = document.createElement('button'); b.type = 'button'; b.className = 'm-species';
      const o = h.origin || {};
      b.innerHTML = `${swatch(h.hue)}<b></b><span class="m-dim"></span>`;
      b.querySelector('b').textContent = h.name; b.querySelector('span').textContent = `${(h.sample || []).length} animals · ${o.scenario || 'a world'}${o.generation_max ? ` · generation ${o.generation_max}` : ''} · ${item.from}`;
      b.disabled = chosen2.length >= 4 || chosen2.some((c) => c.key === k);
      b.onclick = () => { chosen2.push({ key: k, item }); drawPool(); };
      box.appendChild(b);
    }
    const ch = $('m-chosen'); ch.textContent = '';
    for (const [j, c] of chosen2.entries()) {
      const row = document.createElement('div'); row.className = 'm-chip'; row.innerHTML = `${swatch(c.item.header.hue)}<span></span><button type="button" aria-label="Remove">×</button>`;
      row.querySelector('span').textContent = c.item.header.name;
      row.querySelector('button').onclick = () => { chosen2.splice(j, 1); drawPool(); };
      ch.appendChild(row);
    }
    $('m-arena-start').disabled = chosen2.length < 2 || !arenaMaps.length;
  }
  $('m-species-files').addEventListener('change', async (e) => {
    const files = [...e.target.files]; e.target.value = '';
    for (const f of files) {
      try { pool.unshift({ ...(await arena.fromFiles([f]))[0], from: 'a file' }); } catch (error) { hooks.say(`${f.name}: ${error.message}`); }
    }
    drawPool();
  });
  $('m-arena-start').onclick = async () => {
    const species = [];
    for (const c of chosen2) species.push(await arena.bytesOf(c.item));
    const map = $('m-arena-map').value; const preset = (state.manifest.presets || []).find((p) => p.name === map) || {};
    picker(false);
    await startMatch({ map, rules: preset.rules || {}, seed: Number($('m-arena-seed').value) || 1, minutes: Number($('m-arena-minutes').value), species });
  };
  let lastMatch = null;
  async function startMatch(m) {
    tour.quiet();  // a world starts: no tour over it
    await leaveLocal();
    lastMatch = m;
    current = { where: 'arena', name: `Arena: ${m.species.map((s) => s.header.name).join(' vs ')}` };
    remember(); show(); setSpeed(1, true);
    $('m-results').hidden = true; $('m-score').hidden = false;
    await arena.start(m);
    $('play').disabled = false; $('m-export').disabled = false;
  }
  function drawScore() {
    if (!arena.active()) { drawSpeciesBoard(); return; }
    $('m-score-title').textContent = 'Arena'; $('m-score-stream').hidden = false; $('m-champs-head').hidden = false;
    const snap = state.snapshot; arena.frame(snap);
    const rows = $('m-score-rows'); rows.textContent = '';
    for (const l of arena.lineages()) {
      const r = document.createElement('div'); r.className = 'm-score-row' + (l.alive ? '' : ' out');
      r.innerHTML = `${swatch(l.hue)}<span></span><b class="m-num"></b>`; r.querySelector('span').textContent = l.name; r.querySelector('b').textContent = l.alive ? String(l.alive) : 'out';
      rows.appendChild(r);
    }
    arena.stream($('m-score-stream'));
    $('m-score-time').textContent = snap ? clock(snap.seconds) : '';
    const ch = $('m-champs'); ch.textContent = '';
    for (const c of arena.champions(snap, 5)) {
      const li = document.createElement('li'); const b = document.createElement('button'); b.type = 'button';
      const l = arena.lineages()[c.sp] || {};
      b.innerHTML = `${swatch(l.hue ?? 0)}<span></span>`; b.querySelector('span').textContent = `${l.name || ''} ${c.uid}: ${c.raised} young, ${clock(c.age)} old${c.kills ? `, ${c.kills} kills` : ''}`;
      b.title = 'Follow it'; b.onclick = () => hooks.follow(c.uid);
      li.appendChild(b); ch.appendChild(li);
    }
    const end = arena.ended();
    if (end && $('m-results').hidden && !end.shown) { end.shown = true; results(end); }
  }
  setInterval(drawScore, 500);
  // a world started from species slots: its species, each with its animals alive; a click on a name
  // renames it (in the world from its next Story line, and in the library where it is kept)
  let editing = null;
  function drawSpeciesBoard() {
    const snap = state.snapshot; const ls = (snap && snap.lineages) || [];
    const show = !!current && ['browser', 'server'].includes(current.where) && ls.length > 0;
    $('m-score').hidden = !show; if (!show || editing !== null) return;
    $('m-score-title').textContent = 'Species';
    const counts = ls.map(() => 0); for (const a of snap.animals) if (!a.beast && a.sp !== undefined && counts[a.sp] !== undefined) counts[a.sp] += 1;
    const rows = $('m-score-rows'); rows.textContent = '';
    ls.forEach((l, k) => {
      const r = document.createElement('div'); r.className = 'm-score-row' + (counts[k] ? '' : ' out'); r.dataset.lineage = String(k);
      r.innerHTML = `${swatch(l.hue)}<button type="button" class="m-rename" title="Rename"></button><b class="m-num"></b>`;
      r.querySelector('button').textContent = l.name; r.querySelector('b').textContent = counts[k] ? String(counts[k]) : 'out';
      if (current.where === 'server' && !feature('rename')) { r.querySelector('button').disabled = true; r.querySelector('button').title = 'This server cannot rename a species yet'; }
      else r.querySelector('button').onclick = () => renameRow(r, k, l);
      rows.appendChild(r);
    });
    $('m-score-time').textContent = clock(snap.seconds);
    $('m-score-stream').hidden = true; $('m-champs').textContent = ''; $('m-champs-head').hidden = true;
  }
  function renameRow(row, k, l) {
    editing = k; row.innerHTML = `${swatch(l.hue)}<input class="m-rename-in" maxlength="24" spellcheck="false" aria-label="New name"><button type="button" class="m-dice" aria-label="Another name">🎲</button><button type="button" class="m-ok">OK</button>`;
    const input = row.querySelector('input'); input.value = l.name; input.focus(); input.select();
    row.querySelector('.m-dice').onclick = () => { input.value = suggestName(); input.focus(); };
    const done = async () => { const name = input.value.trim(); editing = null; if (name && name !== l.name) await renameLineage(k, l.id, name); drawSpeciesBoard(); };
    row.querySelector('.m-ok').onclick = done; input.onkeydown = (e) => { if (e.key === 'Enter') done(); if (e.key === 'Escape') { editing = null; drawSpeciesBoard(); } };
  }
  async function renameLineage(k, id, name) {
    try {
      if (current.where === 'browser') await hooks.engine().rename(k, name);
      else await post(current.where, `${current.world}/rename`, { lineage: k, name });
      if (await library.get(id)) await library.rename(id, name);
    } catch (error) { hooks.say(`Could not rename: ${error.message}`); }
  }
  // a rename in the library: the world on screen that carries that species says it from its next line
  async function renamedInLibrary(sid, name) {
    const ls = (state.snapshot && state.snapshot.lineages) || []; const k = ls.findIndex((l) => l.id === sid);
    if (k < 0 || !current) return;
    try { if (current.where === 'browser') await hooks.engine().rename(k, name); else if (current.where === 'server' && feature('rename')) await post('server', `${current.world}/rename`, { lineage: k, name }); } catch { /* the world keeps its name */ }
  }
  const lib = mountLibrary({ $, state, defaults: defaultsNow, scenarioName: (k) => names.get(k) || k, server: () => (serverState.ok ? remotes.server : null),
    download, renamed: renamedInLibrary, useInWorld: (e) => useInWorld(e) });
  function useInWorld(e) {  // a new world with this species (a fork of it) in its first slot
    picker(true); view('cards');
    const key = (e.header && e.header.origin && presets.has(e.header.origin.scenario)) ? e.header.origin.scenario : 'default';
    choose({ preset: key, name: names.get(key) || key, slots: [{ kind: 'lib', sid: e.sid, from: e.name, name: suggestName(undefined, [e.name]), hue: e.hue ?? 0.5 }] }, true);
  }
  function results(end) {
    const top = end.standings[0];
    $('m-results-title').textContent = end.standings.filter((s) => s.alive > 0).length === 1 ? `The ${top.name} hold the ground` : 'Time: the match is over';
    const box = $('m-standings'); box.textContent = '';
    for (const s of end.standings) {
      const li = document.createElement('li'); li.innerHTML = `${swatch(s.hue)}<b></b><span class="m-dim"></span>`;
      li.querySelector('b').textContent = s.name;
      li.querySelector('span').textContent = s.alive ? `${s.alive} alive, at most ${s.peak}, ${s.young} young, ${s.kills} kills` : `out at ${clock(s.last_seen)}, at most ${s.peak}, ${s.kills} kills`;
      box.appendChild(li);
    }
    const cb = $('m-results-champs'); cb.textContent = '';
    for (const c of end.champions) { const li = document.createElement('li'); li.textContent = `${(arena.lineages()[c.sp] || {}).name || ''} ${c.uid}: ${c.raised} young, ${clock(c.age)} old, ${c.kills} kills`; cb.appendChild(li); }
    $('m-results').hidden = false;
    const n = end.standings.length;
    end.standings.forEach((s, place) => {  // each species' arena record, where the library keeps it
      const sp = arena.species()[s.index]; if (!sp || !sp.sid) return;
      library.addRecord(sp.sid, { date: new Date().toISOString().slice(0, 10), place: place + 1, of: n, text: `${place + 1} of ${n} against ${end.standings.filter((o) => o !== s).map((o) => o.name).join(', ')}: ${s.alive ? `${s.alive} alive` : `out at ${clock(s.last_seen)}`}, ${s.kills} kills` });
    });
  }
  $('m-results-close').onclick = () => { $('m-results').hidden = true; };
  $('m-match-save').onclick = () => {
    const end = arena.ended(); const file = arena.matchFile(end ? { standings: end.standings, champions: end.champions, seconds: end.seconds } : null);
    download(new TextEncoder().encode(JSON.stringify(file, null, 1)), `match-${file.seed}.match`);
  };
  $('m-match-link').onclick = async () => {
    const file = arena.matchFile(null); const url = `${location.origin}${location.pathname}#match=${btoa(JSON.stringify(file))}`;
    try { await navigator.clipboard.writeText(url); $('m-match-note').textContent = 'A link to this match is copied. Whoever opens it needs the same species files.'; }
    catch { $('m-match-note').textContent = url; }
  };
  $('m-match-again').onclick = () => { if (lastMatch) { $('m-results').hidden = true; startMatch(lastMatch); } };

  // -- the start: the world watched last (a world on a remote server goes on while the page is closed), else the cards
  mountTips(root);  // a short plain tooltip on every control, also on touch and keyboard focus
  const tour = mountTour({ busy: () => !!current });
  $('m-tour').onclick = () => tour.show(0);
  async function begin() {
    const resuming = store.get('wild.current');
    if (!resuming) { picker(true); setTimeout(() => tour.maybeShow(), 150); }  // the first visit's tour: at once, on the start screen (again with ?tour=1)
    await Promise.all([retest(true), loadCatalogue(), drawCards(), loadDefaults(hooks.pack, state.manifest)]);
    await refresh();
    const asked = new URLSearchParams(location.search).get('replay');  // a replay by its address
    if (asked && catalogue.some((c) => c.slug === asked)) { await openReplay(asked); return; }
    const last = store.get('wild.current');
    const list = last && lists[last.where]; const w = list && list.worlds.find((v) => v.world === last.world);
    if (w) await watch(last.world, last.name, !['stopped', 'done', 'failed'].includes(w.state), w.speed, last.where);
    else if (!current) picker(true);
  }
  window.wildMinimal = { tour, open: openBrowser, watch, openReplay, catalogue: () => catalogue, refresh, setSpeed, caption, current: () => current, aws: () => lists.aws, server: () => lists.server, lists,
    serverState: () => serverState, retest, library: () => library.list().then((l) => l.map((e) => ({ ...e, bytes: undefined }))), localRun: () => localRun, runs, scenarios, digest: () => hooks.digest(), saving: () => saving };  // for the page's own checks
  return { begin, caption, refresh, storyReset, chapter, event: (e, tell) => arena.event(e, tell), leaveArena: () => { arena.stop(); $('m-score').hidden = true; } };
}
