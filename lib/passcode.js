// Check-in pass codes, made on the server.
//
// Looks like SC-7K4M-XR9W-H3AY: three groups of four after "SC-".
//   * Random: each character comes from node:crypto's randomInt, so codes cannot be predicted or worked out
//     from a name, an email or the order of sign-ups. 17^12 is about 5.8e14 codes (49 bits).
//   * Easy to read aloud and to copy from a screen: the alphabet leaves out characters that look alike
//     (0/O, 1/I/L, 2/Z, 5/S, 6/G, 8/B, U/V, Q) and letters that sound alike when spoken
//     (B C D E G P T V Z all rhyme with "ee"; J rhymes with A and K; N is heard as M).
// Uniqueness is enforced by the database; on the rare collision /api/register makes a new code and tries again.

import { randomInt } from 'node:crypto';

export const PASS_ALPHABET = '23456789AFHKMRWXY';
export const PASS_PATTERN = /^SC-[2-9AFHKMRWXY]{4}-[2-9AFHKMRWXY]{4}-[2-9AFHKMRWXY]{4}$/;

// pick(n) returns a whole number from 0 to n - 1. Tests pass their own; the default is cryptographically random.
export function newPassCode(pick = randomInt) {
  const groups = [];
  for (let g = 0; g < 3; g++) {
    let s = '';
    for (let i = 0; i < 4; i++) s += PASS_ALPHABET[pick(PASS_ALPHABET.length)];
    groups.push(s);
  }
  return 'SC-' + groups.join('-');
}
