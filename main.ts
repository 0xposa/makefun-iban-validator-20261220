import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';

// Bulk IBAN mod-97 validator, one pass over the raw bytes:
// - no string allocation per line: spaces are skipped and a-z upper-cased
//   in place into a small reusable buffer while the shape
//   (2 letters, 2 digits, then alphanumerics) is checked on the fly
// - the checksum walks the rearranged order (chars 4..end, then 0..3)
//   folding each digit/letter into the running remainder mod 97
// - answer lines are collected and joined once at the end
function solve(buf) {
  const out = [];
  const clean = new Uint8Array(64);
  const n = buf.length;
  let i = 0;
  while (i < n) {
    let len = 0;      // cleaned length
    let shape = true; // matches ^[A-Z]{2}\d{2}[A-Z0-9]+$ so far
    let c0 = 0, c1 = 0;
    while (i < n && buf[i] !== 10) {
      let b = buf[i++];
      if (b === 32) continue; // strip spaces
      if (b >= 97 && b <= 122) b -= 32; // uppercase a-z
      if (len === 0) c0 = b;
      else if (len === 1) c1 = b;
      if (len < 64) clean[len] = b;
      if (shape) {
        if (len < 2) shape = b >= 65 && b <= 90;
        else if (len < 4) shape = b >= 48 && b <= 57;
        else shape = (b >= 65 && b <= 90) || (b >= 48 && b <= 57);
      }
      len++;
    }
    i++; // skip the LF (or step past end)
    const cc = c0 >= 65 && c0 <= 90 && c1 >= 65 && c1 <= 90
      ? String.fromCharCode(c0, c1)
      : 'XX';
    let valid = false;
    if (shape && len >= 15 && len <= 34) {
      let rem = 0;
      for (let k = 0; k < len; k++) {
        const b = clean[k < len - 4 ? k + 4 : k - (len - 4)];
        if (b >= 65) rem = (rem * 100 + b - 55) % 97; // A=10 .. Z=35
        else rem = (rem * 10 + b - 48) % 97;
      }
      valid = rem === 1;
    }
    out.push(cc + (valid ? ' VALID' : ' INVALID'));
  }
  return out.length ? out.join('\n') + '\n' : '';
}

// File mode when /input holds *.in cases; otherwise stdin -> stdout.
const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
let files = null;
try {
  if (existsSync(inDir)) files = readdirSync(inDir).filter((f) => f.endsWith('.in'));
} catch {
  files = null;
}
if (files && files.length) {
  mkdirSync(outDir, { recursive: true });
  for (const f of files) {
    writeFileSync(outDir + '/' + f.slice(0, -3) + '.out', solve(readFileSync(inDir + '/' + f)));
  }
} else {
  process.stdout.write(solve(readFileSync(0)));
}
