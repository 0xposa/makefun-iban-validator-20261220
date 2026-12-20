import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';

// Bulk IBAN mod-97 validator: one streaming pass over the raw bytes.
// - Byte tables indexed by the raw byte: MULT is 0 for a byte that can
//   never appear in an IBAN body, 10 for a digit, 100 for a letter
//   (letters expand to two digits, A=10..Z=35 in ADD); UP upper-cases.
//   Lower-case bytes map to the same MULT/ADD as upper-case, so spaces
//   are skipped and case is folded with no per-line string allocation.
// - The rearranged checksum needs body-then-head. The head (2 letters +
//   2 digits) always expands to 6 digits, and 10^6 mod 97 = 27, so the
//   body remainder can be accumulated as it streams past and combined
//   at line end: (bodyRem * 27 + headValue) mod 97 === 1. No cleaned
//   copy of the line and no second pass.
// - The mod is deferred: rem is reduced only once it reaches 8e13, so
//   rem * 100 stays below 2^53 and every step is exact integer math,
//   with ~6x fewer divisions than reducing per character.
// - Answers are written as bytes into one growable buffer, one write.
const MULT = new Uint8Array(256);
const ADD = new Uint8Array(256);
const UP = new Uint8Array(256);
for (let b = 0; b < 256; b++) {
  UP[b] = b >= 97 && b <= 122 ? b - 32 : b;
  if (b >= 48 && b <= 57) { MULT[b] = 10; ADD[b] = b - 48; }
  else if (b >= 65 && b <= 90) { MULT[b] = 100; ADD[b] = b - 55; }
  else if (b >= 97 && b <= 122) { MULT[b] = 100; ADD[b] = b - 87; }
}
const VALID = [32, 86, 65, 76, 73, 68, 10]; // " VALID\n"
const INVALID = [32, 73, 78, 86, 65, 76, 73, 68, 10]; // " INVALID\n"

function solve(buf) {
  let cap = Math.max(1024, buf.length >> 1);
  let out = new Uint8Array(cap);
  let o = 0;
  const n = buf.length;
  let i = 0;
  while (i < n) {
    let len = 0; // cleaned length (spaces removed)
    let shape = 1; // matches ^[A-Z]{2}\d{2}[A-Z0-9]+$ so far
    let c0 = 0, c1 = 0, rem = 0, head = 0;
    while (i < n) {
      const b = buf[i++];
      if (b === 10) break; // LF ends the line
      if (b === 32) continue; // strip spaces
      if (len < 4) {
        const u = UP[b];
        if (len === 0) c0 = u;
        else if (len === 1) c1 = u;
        if (len < 2) {
          if (u < 65 || u > 90) shape = 0;
          head = head * 100 + u - 55;
        } else {
          if (u < 48 || u > 57) shape = 0;
          head = head * 10 + u - 48;
        }
      } else {
        const m = MULT[b];
        if (m) {
          rem = rem * m + ADD[b];
          if (rem >= 8e13) rem %= 97;
        } else shape = 0;
      }
      len++;
    }
    const valid = shape && len >= 15 && len <= 34 && ((rem % 97) * 27 + head) % 97 === 1;
    if (o + 11 > cap) {
      const next = new Uint8Array(cap *= 2);
      next.set(out);
      out = next;
    }
    if (c0 >= 65 && c0 <= 90 && c1 >= 65 && c1 <= 90) {
      out[o++] = c0;
      out[o++] = c1;
    } else {
      out[o++] = 88; // X
      out[o++] = 88;
    }
    const word = valid ? VALID : INVALID;
    for (let k = 0; k < word.length; k++) out[o++] = word[k];
  }
  return Buffer.from(out.buffer, 0, o);
}

const f = readdirSync('/input').find((x) => x.endsWith('.in'));
const answer = solve(readFileSync('/input/' + f));
try {
  writeFileSync('/output/' + f.slice(0, -3) + '.out', answer);
} catch {
  mkdirSync('/output', { recursive: true });
  writeFileSync('/output/' + f.slice(0, -3) + '.out', answer);
}
