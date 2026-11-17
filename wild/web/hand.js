// The visitor's hand beyond move, food, hazard, wall, call and hide: one button a tool the world
// accepts. The engine names its tools when a world opens (`opening.hand`: [{name, at, about}],
// `at` one of "ground" (a click on the ground), "animal" (a click on an animal) or "world" (the
// button alone; read from what the tool `takes` when not given); a button shows only for a tool
// the engine names, and its edit goes through the page's one edit path. Every edit changes the world an animal lives in, never how a brain decides.
const LOOK = {  // the button's face, its words, and what a click gives the edit beyond the place
  stones: ['◍', 'Drop stones: click the ground to drop five small stones there.', { count: 5 }],
  seed: ['✿', 'Plant a seed: click the ground; a berry of the colour beside takes root there and grows into a plant in a few seconds.', {}],
  hunter: ['⚔', 'Add a hunter: click the ground to place a hunter there. It lies in wait in tall grass and hunts the animals.', {}],
  animal: ['＋', 'Add an animal: click the ground to place a newborn there with the genes of an animal of this world.', {}],
  remove: ['－', 'Remove an animal: click an animal to take it out of the world.', {}],
  clone: ['⧉', 'Clone an animal: click an animal; a copy of it, its genes and its brain as they are, is born beside it.', {}],
  rain: ['☂', 'Rain for a minute: the plants waiting to bear fruit ripen sooner.', { seconds: 60 }],
  drought: ['☼', 'A drought for a minute: the ripe fruit withers, and no plant ripens until it ends.', { seconds: 60 }],
  quake: ['≋', 'An earthquake: click the ground; the loose stones within six metres of it are thrown a little.', { radius: 6 }],
  season: ['❄', 'Switch the season: summer to winter, or winter to summer. A world without seasons takes a year of ten minutes.', {}],
};
const BUILT_IN = new Set(['move', 'food', 'hazard', 'wall', 'call', 'hide']);

// `tools`: the engine's list; `page`: { edit(change), pick(name) (makes `name` the tool in hand,
// or none), hue() (the colour picked beside the tools) }
export function mountHand(box, tools, page) {
  for (const b of box.querySelectorAll('button[data-hand]')) b.remove();
  const known = new Map();
  for (const t of tools || []) {
    const tool = typeof t === 'string' ? { name: t } : t;
    if (!tool.name || BUILT_IN.has(tool.name)) continue;
    const [icon, words, given] = LOOK[tool.name] || ['•', tool.name, {}];
    const takes = tool.takes || [];  // what the edit takes says what a click gives it
    const at = tool.at || (takes.includes('uid') ? 'animal' : takes.includes('x') ? 'ground' : 'world');
    known.set(tool.name, { ...tool, at, given });
    const b = document.createElement('button'); b.type = 'button'; b.dataset.hand = tool.name; b.dataset.tool = at === 'world' ? '' : tool.name;
    b.setAttribute('aria-pressed', 'false'); b.textContent = icon; b.setAttribute('aria-label', tool.title || tool.name);
    b.setAttribute('data-explain', tool.about || words); b.setAttribute('data-explain-title', tool.title || tool.name); b.setAttribute('data-explain-mark', 'none');
    b.addEventListener('click', () => {
      if (at === 'world') { page.edit({ what: tool.name, ...given }); b.classList.add('done'); setTimeout(() => b.classList.remove('done'), 600); }
      else page.pick(tool.name);
    });
    box.appendChild(b);
  }
  return {
    // a click with a tool in hand: on the ground at (x, y), or on the animal `uid`
    use(name, x, y, uid) {
      const tool = known.get(name); if (!tool) return false;
      if (tool.at === 'animal') { if (uid === null || uid === undefined) return true; page.edit({ what: name, uid, x, y, ...tool.given }); }
      else page.edit({ what: name, x, y, ...(name === 'seed' ? { hue: page.hue() } : {}), ...tool.given });
      return true;
    },
  };
}
