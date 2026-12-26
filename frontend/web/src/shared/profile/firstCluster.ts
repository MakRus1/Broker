import {
  control,
  extend,
  spacing,
  prepend,
  consonant,
  linker,
  pictogram,
  vowel,
} from './graphemeProperties';

function hangulType(character: string): string {
  const code = character.codePointAt(0) ?? 0;
  if ((code >= 0x1100 && code <= 0x115f) || (code >= 0xa960 && code <= 0xa97c)) return 'L';
  if (vowel.test(character)) return 'V';
  if ((code >= 0x11a8 && code <= 0x11ff) || (code >= 0xd7cb && code <= 0xd7fb)) return 'T';
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 === 0 ? 'LV' : 'LVT';
  return '';
}

function joinsHangul(left: string, right: string) {
  const a = hangulType(left);
  const b = hangulType(right);
  return (
    (a === 'L' && ['L', 'V', 'LV', 'LVT'].includes(b)) ||
    (['LV', 'V'].includes(a) && ['V', 'T'].includes(b)) ||
    (['LVT', 'T'].includes(a) && b === 'T')
  );
}

// Для браузеров без Intl.Segmenter. Правила GB3–GB13 из UAX #29, редакция 47.
// Останавливаемся на первой границе, не разбивая остаток имени.
export function firstCluster(input: string): string {
  let previous = '';
  let length = 0;
  let indic: 'none' | 'consonant' | 'linked' = 'none';
  let afterPictogram = false;
  let emojiJoin = false;
  let oddRegional = false;

  for (const ch of input) {
    const regional = /\p{Regional_Indicator}/u.test(ch);
    const extending = extend.test(ch);
    const zwj = ch === '\u200d';
    if (previous) {
      if (previous === '\r' && ch === '\n') return input.slice(0, length + 1);
      if (control.test(previous) || control.test(ch)) break;
      if (!(
        joinsHangul(previous, ch) ||
        extending ||
        zwj ||
        spacing.test(ch) ||
        prepend.test(previous) ||
        (indic === 'linked' && consonant.test(ch)) ||
        (emojiJoin && pictogram.test(ch)) ||
        (oddRegional && regional)
      ))
        break;
    }

    // В Unicode 17 InCB=Extend или Linker соответствует Extend и ZWJ, кроме ZWNJ.
    if (consonant.test(ch)) indic = 'consonant';
    else if (indic !== 'none' && linker.test(ch)) indic = 'linked';
    else if ((!extending && !zwj) || ch === '\u200c') indic = 'none';
    emojiJoin = zwj && afterPictogram;
    if (!extending) afterPictogram = pictogram.test(ch);
    oddRegional = regional && !oddRegional;
    previous = ch;
    length += ch.length;
  }
  return input.slice(0, length);
}
