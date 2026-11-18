// A short plain tooltip on every control of the visitor's page: the ones written in the page's own
// markup keep theirs (title, or data-explain's card); the rest get theirs here, by what they are,
// also when they appear later (a card, a run's row, a species). A tooltip shows on hover, on
// keyboard focus and on a long press (touch), as a small note that never blocks the page.

export const INTERACTIVE = 'button, a[href], input:not([type=hidden]), select, textarea, label.file, [role=button]';

const TIPS = [
  ['#m-run-here', 'Pick a scenario and start its world'],
  ['#m-replay', 'Watch cuts of worlds like a video, with chapters'],
  ['#m-runs-open', 'Your worlds kept here and on your server'],
  ['#m-arena', 'Put two to four of your species against each other'],
  ['#m-start-back, #m-back, #m-lib-back', 'Back'],
  ['.m-x', 'Close'],
  ['.m-cardw .m-card', 'Start this world'],
  ['.m-import-card', 'Open a scenario file (.json) saved with Export'],
  ['#m-custom-toggle', 'Show or hide this scenario’s settings'],
  ['#m-c-size', 'How far the ground reaches on each side, in metres'],
  ['#m-c-founders', 'How many animals the world starts with'],
  ['#m-c-pace', 'How fast lives go by: growing up, breeding, ageing'],
  ['#m-c-hunters', 'A second line of animals that eat the others'],
  ['#m-c-seasons', 'A year with a winter in which no plant bears fruit'],
  ['#m-c-night', 'Days and nights; at night the eyes reach a short way'],
  ['#m-c-poison', 'One kind of berry makes the animal that eats it sick'],
  ['#m-c-beasts', 'Big beasts that pass through, and raiders'],
  ['#m-c-tornado', 'Funnels that sweep the ground and fling what they catch'],
  ['#m-c-name', 'A name for your scenario'],
  ['#m-c-save', 'Keep these settings as a card of your own'],
  ['#m-c-export', 'Save this scenario as a small .json file'],
  ['#m-c-reset', 'Back to the scenario’s own settings'],
  ['.m-slot-kind', 'A new species, or a fork of one from your library'],
  ['.m-slot-name', 'The name of this species in the world'],
  ['#m-slot-add', 'Add another species to this world (up to four)'],
  ['#m-species-files', 'Add .species files from your computer'],
  ['label.m-add', 'Add .species files from your computer'],
  ['#m-arena-map', 'The ground the match is played on'],
  ['#m-arena-minutes', 'How long the match lasts, in world minutes'],
  ['#m-arena-seed', 'The same species, map and seed give the same match'],
  ['#m-arena-start', 'Start the match in this tab'],
  ['.m-species', 'Add this species to the match'],
  ['.m-chip button', 'Take this species out of the match'],
  ['#m-export-world', 'Save this world as a population file (.wild)'],
  ['#m-export-species', 'Save a species of this world to your library'],
  ['#m-species-which', 'The whole population, or one group of close relatives'],
  ['#m-species-name', 'The species’ name'],
  ['#m-species-n', 'How many animals the species file holds'],
  ['#m-species-save', 'Keep this species in your library'],
  ['#m-species-download', 'Also download the .species file'],
  ['#m-match-save', 'Save this match as a .match file'],
  ['#m-match-link', 'Copy a link to this match'],
  ['#m-match-again', 'Play the same match again'],
  ['#m-import-browser', 'Open the file in this tab'],
  ['#m-import-server', 'Open the file on your server'],
  ['#m-server-url', 'The address the server printed when it started'],
  ['#m-server-token', 'The access key the server printed when it started'],
  ['#m-server-test', 'Check that the server answers and takes the key'],
  ['#m-server-forget', 'Forget this server in this browser'],
  ['#m-set-sound', 'Hear the animals’ calls'],
  ['#m-set-captions', 'Show the Story’s lines over the world'],
  ['#m-set-director', 'A camera that cuts to the action by itself'],
  ['#m-runs-new', 'Start a new world'],
  ['#m-runs-settings', 'Connect a compute server in Settings'],
  ['#m-power-link', 'Connect a compute server in Settings'],
  ['#m-lib-file', 'Add .species files to your library'],
  ['label.file:has(#m-lib-file)', 'Add .species files to your library'],
  ['#m-lib-name', 'This species’ name'],
  ['#m-lib-rename', 'Give this species the new name everywhere'],
  ['#m-lib-dup', 'Keep a backup copy of this species'],
  ['#m-lib-export', 'Save this species as a .species file'],
  ['#m-lib-delete', 'Remove this species from your library'],
  ['#m-lib-use', 'Start a new world with a fork of this species'],
  ['.m-sp-card', 'Open this species'],
  ['#m-full-export', 'Save the world as a file'],
  ['.m-rename', 'Click to rename this species'],
  ['.m-rename-in', 'The new name'],
  ['.m-ok', 'Rename'],
  ['.m-replay-card', 'Watch this replay'],
  ['#m-story-lines button', 'Go there'],
  ['.m-acts button[data-act=watch]', 'Show this run'],
  ['.m-acts button[data-act=pause]', 'Pause this run; it keeps its state'],
  ['.m-acts button[data-act=resume]', 'Let this run go on'],
  ['.m-acts button[data-act=stop]', 'Stop this run'],
  ['.m-acts button[data-act=export]', 'Save this run as a .wild file'],
  ['.m-acts button[data-act=delete]', 'Delete this run'],
  ['.m-acts button[data-act=species]', 'Save a species of this run to your library'],
  ['label.file:has(#m-file)', 'Open a population file (.wild)'],
  ['.player-bar button', 'Move through the run'],
  ['#m-rate', 'How fast the world runs now, in times its own clock'],
  ['.m-score-row', 'A species and its animals alive'],
  ['#m-score-time', 'The world time'],
  ['#m-score-stream', 'Each species’ animals alive over time'],
  ['#m-champs li button', 'Follow this animal'],
];
// what the gate walks besides the controls: the readouts of the top bar and the scoreboard
export const READOUTS = '#m-name, #m-where, #m-time, #m-alive, #m-rate, .m-score-row, #m-score-stream';
const SPEED = (b) => (b.dataset.speed === '1000' ? 'Run the world as fast as this computer goes' : `Run the world at ${b.dataset.speed}x its own clock`);

export function needsTip(el) { return !el.getAttribute('title') && !el.getAttribute('data-explain'); }

export function mountTips(root) {
  function apply(scope) {
    for (const [sel, text] of TIPS) {
      let found; try { found = scope.querySelectorAll(sel); } catch { continue; }
      for (const el of found) if (needsTip(el)) el.title = text;
    }
    for (const el of scope.querySelectorAll(READOUTS)) if (needsTip(el)) { const t = TIPS.find(([sel]) => { try { return el.matches(sel); } catch { return false; } }); if (t) el.title = t[1]; }
    for (const b of scope.querySelectorAll('#m-speeds button[data-speed]')) if (needsTip(b)) b.title = SPEED(b);
    for (const el of scope.querySelectorAll(INTERACTIVE)) {  // a control with a label of its own says it
      if (!needsTip(el)) continue;
      const said = el.getAttribute('aria-label') || (el.textContent || '').trim();
      if (said && said.length <= 40) el.title = said;
    }
  }
  apply(root);
  let queued = false;
  new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; apply(root); }); } })
    .observe(root, { childList: true, subtree: true });

  // the note for touch (a long press) and keyboard focus: small, beside the control, never in the way
  const note = document.createElement('div'); note.className = 'm-tipnote'; note.hidden = true; note.setAttribute('role', 'tooltip'); document.body.appendChild(note);
  let timer = 0;
  const show = (el) => {
    const text = el.getAttribute('title'); if (!text) return;
    note.textContent = text; note.hidden = false;
    const r = el.getBoundingClientRect(); const w = Math.min(280, innerWidth - 16);
    note.style.maxWidth = `${w}px`; note.style.left = `${Math.max(8, Math.min(r.left, innerWidth - w - 8))}px`;
    note.style.top = `${r.bottom + 6 + 40 > innerHeight ? r.top - 34 : r.bottom + 6}px`;
    clearTimeout(timer); timer = setTimeout(() => { note.hidden = true; }, 2500);
  };
  let press = 0;
  root.addEventListener('touchstart', (e) => { const el = e.target.closest('[title]'); if (el) press = setTimeout(() => show(el), 500); }, { passive: true });
  root.addEventListener('touchend', () => clearTimeout(press), { passive: true });
  root.addEventListener('touchmove', () => clearTimeout(press), { passive: true });
  root.addEventListener('focusin', (e) => { const el = e.target.closest('[title]'); if (el && el.matches(':focus-visible')) show(el); });
  root.addEventListener('focusout', () => { note.hidden = true; });
}
