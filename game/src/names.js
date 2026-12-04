// Names for the places in the Reach: pronounceable invented star names, wreck names, roman numerals.

const ONSETS = ['Ka', 'Ve', 'Sol', 'Or', 'Thal', 'Mi', 'Ky', 'Aur', 'Bel', 'Cor', 'Dra', 'Eri', 'Fen', 'Gal', 'Hel', 'Ily', 'Jor', 'Kes', 'Lum', 'Nyx', 'Ost', 'Pyr', 'Quor', 'Rho', 'Syl', 'Tav', 'Umb', 'Vor', 'Wyn', 'Xen', 'Yar', 'Zeph', 'Ana', 'Bra', 'Cae', 'Dov', 'Elo', 'Fyr', 'Gwe', 'Hal', 'Isk', 'Jun', 'Kal', 'Lor', 'Mar', 'Nev', 'Oph', 'Per', 'Ren', 'Sab', 'Tir', 'Ulm', 'Vex', 'Wen', 'Yor', 'Zan'];
const MIDDLES = ['', '', '', 'ra', 'li', 'so', 'ne', 'tho', 'vi', 'ka', 'mo', 'ri', 'da', 'lu', 'ta'];
const ENDINGS = ['n', 's', 'x', 'th', 'r', 'a', 'is', 'on', 'ar', 'el', 'um', 'ae', 'os', 'ix', 'eth'];

const WRECKS = ['Halcyon Drift', 'Marigold', 'Ninth Hour', 'Quiet Fox', 'Saint Brannock', 'Long Patience', 'Tin Lantern', 'Orchard Moon', 'Bright Debt', 'Salt and Static', 'Little Kestrel', 'Grey Mercy', 'Paper Crane', 'Second Dawn'];

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

export function romanNumeral(value) {
  return ROMAN[value] ?? String(value);
}

/** A namer that never gives the same name twice. */
export function createNamer(rng) {
  const used = new Set();
  const wrecksLeft = WRECKS.slice();
  function system() {
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const name = rng.pick(ONSETS) + rng.pick(MIDDLES) + rng.pick(ENDINGS);
      if (!used.has(name) && name.length >= 4 && name.length <= 8) {
        used.add(name);
        return name;
      }
    }
    return `Unnamed ${used.size + 1}`;
  }
  function moon(parentName, index) {
    return `${parentName} ${String.fromCharCode(97 + index)}`;
  }
  function wreck() {
    if (wrecksLeft.length === 0) return `Wreck ${used.size + 1}`;
    const name = wrecksLeft.splice(Math.floor(rng.next() * wrecksLeft.length), 1)[0];
    return `${name} (wreck)`;
  }
  return { system, moon, wreck };
}
