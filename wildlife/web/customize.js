// A scenario changed by the visitor: a handful of plain settings over a preset's rules (the map's
// size, the animals at the start, hunters, seasons, night, poison, beasts and raids, tornadoes, the
// speed of life), turned into rules over the preset's for the engine (in this tab, or on a server).
// The settings come from the preset's rules over the Python's defaults (the pack's tab/defaults.json).

export const LIMITS = {  // what the settings take: every scenario runs in a tab too, slowly where large (LARGE)
  browser: { size: 240, founders: 2000, cap: 3000 },
  server: { size: 240, founders: 2000, cap: 3000 },
};
// where a world is large for a browser tab, so the page says what to expect before it starts:
// tools/check_tab_rs.py on 2026-11-18 (WebAssembly, 4 brain workers, Max, an Apple M-series laptop)
// ran 60 animals at 2.1x their own clock, 120 at 1.1x, 180 at 0.4x and 300 at 0.5x: past about 120
// animals a tab falls behind real time. A map past 80 m feeds a population that grows past that.
export const LARGE = { animals: 120, size: 80 };
export const PACES = [[0.5, 'Slow'], [1, 'Normal'], [2, 'Fast'], [4, 'Very fast']];
export const SWITCHES = [
  ['hunters', 'Hunters', 'A second line of animals that eat the others. They breed among themselves and learn to hunt as the others learn to hide.'],
  ['seasons', 'Seasons', 'A year with a winter in it: in winter no plant bears fruit, and the animals that stored food or moved on live through it.'],
  ['night', 'Night', 'Days and nights. At night the eyes reach a short way only, and the ears and calls matter more.'],
  ['poison', 'Poison', 'One kind of berry makes the animal that eats it sick. Each animal learns which is which, and some tell the others.'],
  ['beasts', 'Beasts and raids', 'Big beasts that pass through, too strong for one animal alone, and raiders that come for the animals.'],
  ['tornado', 'Tornado', 'Funnels that sweep the ground from time to time and fling whatever they catch.'],
];

let defaults = null;
export async function loadDefaults(pack, manifest) {  // the Python's defaults, as the engine reads them
  if (defaults) return defaults;
  try {
    const file = manifest && manifest.tab && manifest.tab.defaults ? manifest.tab.defaults.file : 'tab/defaults.json';
    const r = await fetch(new URL(file, pack), { cache: 'force-cache' });
    defaults = r.ok ? await r.json() : null;
  } catch { defaults = null; }
  return defaults;
}

const has = (sc, ...names) => names.some((n) => sc && Object.prototype.hasOwnProperty.call(sc, n));
// a preset's rules over the defaults
export function baseOf(preset) {
  const d = (defaults && defaults.rules) || {};
  return { ...d, ...((preset && preset.rules) || {}), scenarios: { ...(((preset && preset.rules) || {}).scenarios || {}) } };
}
// the settings a preset starts with
export function settingsOf(preset) {
  const b = baseOf(preset); const sc = b.scenarios;
  return {
    size: Math.round(Number(b.width) || 24), founders: Number(b.founders) || 12,
    hunters: (Number(b.hunters) || 0) > 0,
    seasons: (Number(b.year) || 0) > 0 || has(sc, 'seasons'),
    night: !!b.night || has(sc, 'darkness'),
    poison: (b.plant_poison || []).some((v) => v > 0),
    beasts: has(sc, 'herd', 'predators') || (has(sc, 'feast') && (sc.feast.beasts === undefined || sc.feast.beasts > 0)),
    tornado: has(sc, 'tornado'),
    pace: Number(b.pace) || 1,
  };
}
export function clampSettings(s, where = 'server') {
  const L = LIMITS[where] || LIMITS.server;
  const n = (v, lo, hi, d) => { const x = Math.round(Number(v)); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
  const out = { ...s, size: n(s.size, 12, L.size, 24), founders: n(s.founders, 2, L.founders, 12) };
  for (const [k] of SWITCHES) out[k] = !!s[k];
  out.pace = PACES.some(([v]) => v === Number(s.pace)) ? Number(s.pace) : 1;
  return out;
}
// what a place can run: a reason when the settings are past its limits, else ''
export function tooLarge(s, where) {
  const L = LIMITS[where]; if (!L) return '';
  if (s.size > L.size) return `In ${where === 'browser' ? 'the browser' : 'a server'} the map is at most ${L.size} m across.`;
  if (s.founders > L.founders) return `In ${where === 'browser' ? 'the browser' : 'a server'} a world starts with at most ${L.founders} animals.`;
  return '';
}
// the rules over the preset's (only what the settings change)
export function rulesOf(preset, settings, where = 'browser') {
  const b = baseOf(preset); const was = settingsOf(preset); const s = clampSettings(settings, where);
  const L = LIMITS[where] || LIMITS.server;
  const out = {}; let sc = null; const scen = () => (sc = sc || { ...b.scenarios });
  if (s.size !== was.size) {
    const k = (s.size / (Number(b.width) || 24)) ** 2;  // the plants grow with the ground
    out.width = s.size; out.height = s.size;
    out.plants = Math.max(8, Math.round((Number(b.plants) || 70) * k));
    out.plants_most = Math.max(out.plants + 10, Math.round((Number(b.plants_most) || 140) * k));
  }
  if (s.founders !== was.founders || s.size !== was.size) {
    out.founders = s.founders;
    out.cap = Math.min(L.cap, Math.max(Number(b.cap) || 100, s.founders * 2, s.founders + 10));
  }
  if (s.hunters !== was.hunters) out.hunters = s.hunters ? Math.max(2, Math.round(s.founders / 8)) : 0;
  if (s.seasons !== was.seasons) {
    if (s.seasons) { out.year = 600; out.winter = Number(b.winter) || 0.4; } else { out.year = 0; delete scen().seasons; }
  }
  if (s.night !== was.night) { out.night = s.night; if (!s.night) delete scen().darkness; }
  if (s.poison !== was.poison) {
    const n = (b.plant_hues || [0, 0]).length || 2;
    out.plant_poison = Array.from({ length: n }, (_, i) => (s.poison && i === n - 1 ? 3 : 0));
  }
  if (s.beasts !== was.beasts) {
    const x = scen();
    if (s.beasts) { if (!has(x, 'herd', 'predators', 'feast')) x.herd = {}; else if (x.feast) x.feast = { ...x.feast, beasts: 3 }; }
    else { delete x.herd; delete x.predators; if (x.feast) x.feast = { ...x.feast, beasts: 0 }; }
  }
  if (s.tornado !== was.tornado) { const x = scen(); if (s.tornado) x.tornado = {}; else delete x.tornado; }
  if (s.pace !== was.pace) out.pace = s.pace;
  if (sc) out.scenarios = sc;
  return out;
}
// a line that says what a scenario is: "60 m, 120 animals, hunters, night"
export function describe(s) {
  const on = SWITCHES.filter(([k]) => s[k]).map(([, l]) => l.toLowerCase());
  const pace = PACES.find(([v]) => v === s.pace);
  return [`${s.size} m`, `${s.founders} animals at the start`, ...on, s.pace !== 1 && pace ? `${pace[1].toLowerCase()} lives` : ''].filter(Boolean).join(', ');
}
export function same(a, b) { return ['size', 'founders', 'pace', ...SWITCHES.map(([k]) => k)].every((k) => a[k] === b[k]); }

// a scenario as a file: {format, name, preset, settings}; a read file is checked and clamped
export const FORMAT = 'wildlife-scenario/1';
export function scenarioFile(entry, preset) {
  return { format: FORMAT, name: entry.name, preset: entry.preset, settings: entry.settings, rules: rulesOf(preset, entry.settings, 'server') };
}
export function readScenario(text, presets) {
  let j; try { j = JSON.parse(text); } catch { throw new Error('not a scenario file (not JSON)'); }
  if (!j || j.format !== FORMAT) throw new Error(`not a scenario file (its format is not ${FORMAT})`);
  if (!presets.has(j.preset)) throw new Error(`it is based on a scenario this page does not have (${j.preset})`);
  const name = String(j.name || 'My scenario').slice(0, 40);
  return { name, preset: j.preset, settings: clampSettings({ ...settingsOf(null), ...(j.settings || {}) }, 'server') };
}
export const defaultsNow = () => defaults;
