import { randomInt } from 'node:crypto';

// BR-11: random, non-sequential, at least 10 characters. No 0/O or 1/I, so a code read out on
// the phone is not misheard. 31^11 ≈ 2.5e16 codes: guessing one is not practical.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function newTrackingCode(): string {
  let code = 'G';
  for (let i = 0; i < 11; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return code;
}
