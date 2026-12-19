import { makeRandom } from "../perf/harness";

// Action arguments must fit a signed TLC integer. Keep unsigned inputs in JS.
const seeds = [0, 1, 42, 0xfa7, 0x80000000, 0xfc001fff, 0xffffffff, 0x7900, 0x5eed];
let seedIndex = 0;
let draw = 1;

export function choose(index: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8) {
  seedIndex = index;
  draw = 1;
}

export function advance() {
  if (draw < 4) draw++;
}

export function nonzeroXorshiftState() {
  const next = makeRandom(seeds[seedIndex]);
  let value = 0;
  for (let i = 0; i < draw; i++) value = next();
  return value > 0 && value < 1;
}
