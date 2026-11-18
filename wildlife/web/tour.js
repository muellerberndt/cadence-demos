// The first visit's tour: a few steps over the page, each a short card beside the part it names (a
// ring around it), with Next, Back and Skip. It shows once (the browser keeps that it was seen;
// every access wrapped, so a private window sees it each time) and again with ?tour=1 (the help
// page links it). A step whose part is not on the page stands in the middle of the screen.

const STEPS = [
  { at: '#m-picker .m-card-box', title: 'Pick a world',
    text: 'Choose a scenario, then where it runs: This browser (every animal’s brain runs in your tab) or a Remote server. Watch a replay plays a cut of something that happened, like a video. Each card says what to watch for.' },
  { at: '.m-card-acts .m-tweak', alt: '#m-new', title: 'Customize, and name your species',
    text: 'Customize on a card changes the map’s size, the animals at the start, hunters, seasons, night and more; Save as my scenario keeps it as a card of its own. Before a world starts you name its species (the dice suggests a name) or bring one from your library.' },
  { at: '#m-story', alt: '#director', title: 'Watch',
    text: 'The Story on the right writes down what happens: a hunt, a word that spreads, the first young. Click a line to go there. The Director is a camera that cuts to the action by itself.' },
  { at: '#world-wrap', title: 'Click an animal',
    text: 'Click an animal to follow it. Its speech bubbles show its calls; once the world’s calls make a word clear, the bubble says what it means (food, a beast, a name). Turn on Sound to hear what it hears.' },
  { at: '#mic', title: 'Teach them a word',
    text: 'Turn on the microphone and say a short word near an animal. It hears it as a call; an animal that keeps it says it back, and it may spread.' },
  { at: '#m-list', title: 'Your runs',
    text: 'Runs lists your worlds, here and on your server, with their time and animals. Pausing a world here, or opening another, keeps it in this browser to resume later.' },
  { at: '#m-lib', title: 'Your species',
    text: 'Save a species from a world (Export, A species) and it lands here: its looks, traits, words and line of forks. Rename it any time, export it for a friend, or start a new world with it.' },
  { at: '#m-arena', alt: '#m-new', title: 'Fight',
    text: 'The Arena puts two to four species against each other on one map. A match is the same on every computer: its files and its seed give the same world.' },
  { at: '#m-gear', title: 'Settings',
    text: 'Sound, captions and the Director, and a Wildlife compute server of your own (any cloud machine or a computer at home) for worlds that keep running while nobody watches.' },
];

const KEY = 'wild.toured';
function seen() { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } }
function mark() { try { localStorage.setItem(KEY, '1'); } catch { /* a private window */ } }

export function mountTour({ busy = () => false } = {}) {  // busy: a world runs (the tour never comes over one by itself)
  const root = document.createElement('div'); root.className = 'tour'; root.hidden = true;
  root.innerHTML = '<div class="tour-ring"></div><div class="tour-card" role="dialog" aria-live="polite"><div class="tour-step"></div>'
    + '<b class="tour-title"></b><p class="tour-text"></p><div class="tour-acts"><button type="button" class="tour-skip">Skip</button>'
    + '<span class="spacer"></span><button type="button" class="tour-back">Back</button><button type="button" class="tour-next primary">Next</button></div></div>';
  document.body.appendChild(root);
  const ring = root.querySelector('.tour-ring'); const card = root.querySelector('.tour-card');
  let i = 0;

  function target(step) {
    for (const sel of [step.at, step.alt]) {
      const el = sel && document.querySelector(sel);
      if (el && el.getClientRects().length) return el;
    }
    return null;
  }
  function place() {
    if (root.hidden) return;
    const step = STEPS[i]; const el = target(step);
    root.querySelector('.tour-step').textContent = `${i + 1} of ${STEPS.length}`;
    root.querySelector('.tour-title').textContent = step.title;
    root.querySelector('.tour-text').textContent = step.text;
    root.querySelector('.tour-back').disabled = i === 0;
    root.querySelector('.tour-next').textContent = i === STEPS.length - 1 ? 'Done' : 'Next';
    const W = innerWidth, H = innerHeight; const cw = Math.min(340, W - 32);
    card.style.width = `${cw}px`;
    if (!el) { ring.hidden = true; card.style.left = `${(W - cw) / 2}px`; card.style.top = `${H * 0.3}px`; return; }
    const r = el.getBoundingClientRect();
    ring.hidden = false;
    Object.assign(ring.style, { left: `${r.left - 4}px`, top: `${r.top - 4}px`, width: `${r.width + 8}px`, height: `${r.height + 8}px` });
    const ch = card.offsetHeight || 180;
    // beside the part: below it where there is room, else above, else over its middle
    let top = r.bottom + 12 <= H - ch - 8 ? r.bottom + 12 : r.top - ch - 12 >= 8 ? r.top - ch - 12 : Math.max(8, (H - ch) / 2);
    let left = Math.min(Math.max(16, r.left + r.width / 2 - cw / 2), W - cw - 16);
    if (r.height > H * 0.6) { top = Math.max(60, H * 0.25); left = Math.min(Math.max(16, r.left + 24), W - cw - 16); }
    card.style.left = `${left}px`; card.style.top = `${top}px`;
  }
  function show(at = 0) { i = at; root.hidden = false; place(); }
  function close() { root.hidden = true; mark(); }
  root.querySelector('.tour-skip').onclick = close;
  root.querySelector('.tour-back').onclick = () => { if (i > 0) { i -= 1; place(); } };
  root.querySelector('.tour-next').onclick = () => { if (i < STEPS.length - 1) { i += 1; place(); } else close(); };
  addEventListener('resize', place);
  addEventListener('keydown', (e) => { if (!root.hidden && e.key === 'Escape') close(); });
  setInterval(place, 500);  // the parts move as the page opens
  const asked = new URLSearchParams(location.search).get('tour') === '1';
  // the first visit: at once, on the start screen, before anything is chosen; never over a running world
  return { maybeShow: () => { if ((asked || !seen()) && !busy()) show(0); }, show, close, open: () => !root.hidden, step: () => i, steps: STEPS.length,
    quiet: () => { if (!root.hidden) { root.hidden = true; mark(); } } };
}
