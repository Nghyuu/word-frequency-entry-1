# Fastest Top-10 Word Frequency Sprint in Node

[![make.fun](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/Nghyuu/word-frequency-entry-1/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/Nghyuu/word-frequency-entry-1/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

Reads each `/input/<id>.in` file and writes the ten most frequent words to
`/output/<id>.out`, one `<word> <count>` line per word, count descending
with lexicographic order breaking ties.

Approach: a single byte scan over the input buffer (with a sentinel byte
appended) packs each word's letters into 5-bit fields. For words up to six
letters that packing is an exact, unique key, so repeats are recognised
without allocating a string or re-reading bytes; longer words use the
packed tail as a hash and are confirmed by exact byte comparison from the
end, so words sharing a long prefix differ on the first byte checked.
Counts live in a custom open-addressing hash table with interleaved slots
(start, length, count, key), Fibonacci hashing with a per-run random seed
(so pre-crafted hash-collision pairs do not cluster), and growth past a
0.7 load factor. The top ten are selected with a bounded heap whose root
is the worst of the current ten, and only the winning words are decoded.

Run with `node main.ts`. For local testing, `MAKEFUN_INPUT_DIR` and
`MAKEFUN_OUTPUT_DIR` override the `/input` and `/output` directories.
