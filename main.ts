const fs = require("fs");

const inputDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";

// Table layout per slot (stride 4): start, length, count, key. A slot is
// empty exactly when its count is 0.

// Lexicographic byte comparison of the words in slots a and b.
function lexCmp(buf, table, a, b) {
  const ao = a << 2;
  const bo = b << 2;
  const sa = table[ao];
  const sb = table[bo];
  const la = table[ao + 1];
  const lb = table[bo + 1];
  const m = la < lb ? la : lb;
  for (let k = 0; k < m; k++) {
    const d = buf[sa + k] - buf[sb + k];
    if (d !== 0) return d;
  }
  return la - lb;
}

// True when slot a ranks below slot b (smaller count, or equal count and
// lexicographically larger word): the heap root is the worst of the top 10.
function worse(buf, table, a, b) {
  const ca = table[(a << 2) + 2];
  const cb = table[(b << 2) + 2];
  if (ca !== cb) return ca < cb;
  return lexCmp(buf, table, a, b) > 0;
}

// Bucket index for a word. The per-run seed means word pairs crafted to
// collide under a fixed common hash do not collide here; exact key/byte
// comparison on probe keeps counting correct regardless.
function bucket(buf, key, len, start, seed, shift) {
  let mix = key ^ seed;
  if (len > 6) mix ^= buf[start] | (buf[start + 1] << 8) | (buf[start + 2] << 16);
  return Math.imul(mix, 2654435761) >>> shift;
}

// Double the table, rehashing every live slot and rebuilding the distinct
// slot list. Returns the new table.
function growTable(buf, table, seed, shift, distinct) {
  const oldCap = table.length >> 2;
  const cap = oldCap << 1;
  const next = new Int32Array(cap << 2);
  distinct.length = 0;
  for (let s = 0; s < oldCap; s++) {
    const oo = s << 2;
    if (table[oo + 2] === 0) continue;
    let idx = bucket(buf, table[oo + 3], table[oo + 1], table[oo], seed, shift);
    while (next[(idx << 2) + 2] !== 0) idx = (idx + 1) & (cap - 1);
    const no = idx << 2;
    next[no] = table[oo];
    next[no + 1] = table[oo + 1];
    next[no + 2] = table[oo + 2];
    next[no + 3] = table[oo + 3];
    distinct.push(idx);
  }
  return next;
}

function processBuffer(raw, seed) {
  const n = raw.length;
  // Sentinel-terminated copy: the scan loops need no end-of-buffer checks,
  // and a trailing word with no separator is handled like any other.
  const buf = Buffer.allocUnsafe(n + 1);
  raw.copy(buf);
  buf[n] = 0;

  // Size the table from the input; it grows if distinct words exceed the
  // estimate (load factor kept under 0.7).
  let cap = 1024;
  let bits = 10;
  while (cap < 262144 && cap * 24 < n) { cap <<= 1; bits++; }
  let shift = 32 - bits;
  let growAt = (cap * 7) / 10 | 0;
  let table = new Int32Array(cap << 2);
  const distinct = [];
  let distinctCount = 0;

  let i = 0;
  for (;;) {
    let c;
    while (((c = buf[i] - 97) >>> 0) >= 26) i++;
    if (i >= n) break;
    const start = i;
    // key packs each letter in 5 bits (values 1..26). Up to six letters
    // that packing is exact and unique, so key equality is word equality
    // and no bytes are re-read; longer words keep their last letters in
    // key as a hash and are confirmed by exact byte comparison, from the
    // end so shared-prefix words differ on the first byte checked.
    let key = 0;
    do {
      key = (key << 5) | (c + 1);
      i++;
      c = buf[i] - 97;
    } while ((c >>> 0) < 26);
    const len = i - start;

    if (distinctCount >= growAt) {
      shift--;
      table = growTable(buf, table, seed, shift, distinct);
      cap <<= 1;
      growAt = (cap * 7) / 10 | 0;
    }
    let idx = bucket(buf, key, len, start, seed, shift);
    for (;;) {
      const o = idx << 2;
      const cnt = table[o + 2];
      if (cnt === 0) {
        table[o] = start;
        table[o + 1] = len;
        table[o + 2] = 1;
        table[o + 3] = key;
        distinct.push(idx);
        distinctCount++;
        break;
      }
      if (table[o + 3] === key && table[o + 1] === len) {
        if (len <= 6) { table[o + 2] = cnt + 1; break; }
        const s0 = table[o];
        let eq = true;
        for (let k = len - 1; k >= 0; k--) {
          if (buf[s0 + k] !== buf[start + k]) { eq = false; break; }
        }
        if (eq) { table[o + 2] = cnt + 1; break; }
      }
      idx = (idx + 1) & (cap - 1);
    }
  }

  if (distinctCount === 0) return "";

  // Bounded heap of the best 10 slots; root is the worst of them.
  const heap = [];
  let rootCount = 0;
  for (let d = 0; d < distinctCount; d++) {
    const slot = distinct[d];
    if (heap.length < 10) {
      heap.push(slot);
      let c = heap.length - 1;
      while (c > 0) {
        const p = (c - 1) >> 1;
        if (!worse(buf, table, heap[c], heap[p])) break;
        const t = heap[c]; heap[c] = heap[p]; heap[p] = t;
        c = p;
      }
      rootCount = table[(heap[0] << 2) + 2];
      continue;
    }
    const cnt = table[(slot << 2) + 2];
    if (cnt < rootCount) continue;
    if (cnt === rootCount && lexCmp(buf, table, slot, heap[0]) >= 0) continue;
    heap[0] = slot;
    let c = 0;
    for (;;) {
      const l = c * 2 + 1;
      const r = l + 1;
      let worst = c;
      if (l < 10 && worse(buf, table, heap[l], heap[worst])) worst = l;
      if (r < 10 && worse(buf, table, heap[r], heap[worst])) worst = r;
      if (worst === c) break;
      const t = heap[c]; heap[c] = heap[worst]; heap[worst] = t;
      c = worst;
    }
    rootCount = table[(heap[0] << 2) + 2];
  }

  heap.sort((a, b) => (table[(b << 2) + 2] - table[(a << 2) + 2]) || lexCmp(buf, table, a, b));
  let out = "";
  for (let k = 0; k < heap.length; k++) {
    const o = heap[k] << 2;
    out += buf.toString("ascii", table[o], table[o] + table[o + 1]) + " " + table[o + 2] + "\n";
  }
  return out;
}

const seed = (Math.random() * 4294967296) | 0;
const names = fs.readdirSync(inputDir);
for (let k = 0; k < names.length; k++) {
  const name = names[k];
  if (!name.endsWith(".in")) continue;
  const buf = fs.readFileSync(inputDir + "/" + name);
  const outPath = outputDir + "/" + name.slice(0, -3) + ".out";
  const text = processBuffer(buf, seed);
  try {
    fs.writeFileSync(outPath, text);
  } catch (e) {
    fs.mkdirSync(outputDir, { recursive: true });
    fs.writeFileSync(outPath, text);
  }
  try { fs.chmodSync(outPath, 0o644); } catch (e) { /* best effort */ }
}
