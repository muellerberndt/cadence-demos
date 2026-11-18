// A species' name, made the way the animals' words are made: two or three of the voice's syllables
// (wild/voice.py: a consonant, or none, and a vowel; "!" is a click, "rr" a roll), spelled and
// capitalised. A seed gives the same name; the dice asks for another seed.

const CONSONANTS = ['', 'b', 'd', 'g', 'p', 't', 'k', 'm', 'n', 's', 'sh', 'f', 'l', 'w', 'y', '!', 'rr'];
const VOWELS = ['a', 'e', 'i', 'o', 'u'];

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function suggestName(seed = Math.floor(Math.random() * 2 ** 31), taken = []) {
  const rand = mulberry32(seed); const used = new Set(taken.map((n) => String(n).toLowerCase()));
  for (let tries = 0; tries < 50; tries++) {
    const n = rand() < 0.5 ? 2 : 3; let word = '';
    for (let i = 0; i < n; i++) {
      const c = CONSONANTS[Math.floor(rand() * CONSONANTS.length)];
      if (i === 0 && c === '!') { i -= 1; continue; }  // a name starts with a sound one can write first
      word += c + VOWELS[Math.floor(rand() * VOWELS.length)];
    }
    const name = word[0].toUpperCase() + word.slice(1);
    if (name.length >= 3 && name.length <= 12 && !used.has(name.toLowerCase())) return name;
  }
  return `Line ${seed % 1000}`;
}

// a fork's name: the parent's with the next numeral (Kobu, Kobu II, Kobu III ...)
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
export function numbered(name, taken = []) {
  const base = String(name).replace(/\s+[IVX]+$/, '');
  const used = new Set(taken.map((n) => String(n).toLowerCase()));
  for (let k = 2; k < ROMAN.length; k++) { const n = `${base} ${ROMAN[k]}`; if (!used.has(n.toLowerCase())) return n.slice(0, 24); }
  return `${base} ${Date.now() % 100}`.slice(0, 24);
}
