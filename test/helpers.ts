import type { Candle } from '../src/engine/types.ts';

export function random(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Candles that walk through the given [bar, price] corners. Corners are exact highs or lows. */
export function draw(corners: [number, number][], seed = 7): Candle[] {
  const rnd = random(seed);
  const out: Candle[] = [];
  const level = (i: number) => {
    for (let k = 1; k < corners.length; k++) {
      const [a, p] = corners[k - 1];
      const [b, q] = corners[k];
      if (i <= b) return p + ((q - p) * (i - a)) / (b - a);
    }
    return corners[corners.length - 1][1];
  };
  const end = corners[corners.length - 1][0];
  let prev = corners[0][1];
  for (let i = 0; i <= end; i++) {
    const m = level(i);
    const c = m + (rnd() - 0.5) * 0.4;
    const o = prev;
    out.push({ t: i * 86400, o, h: Math.max(o, c) + 0.3, l: Math.min(o, c) - 0.3, c, v: 1000 });
    prev = c;
  }
  return out;
}

export function walk(n: number, seed: number): Candle[] {
  const rnd = random(seed);
  const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
  const out: Candle[] = [];
  let p = 100;
  for (let i = 0; i < n; i++) {
    const o = p;
    const c = o * Math.exp(gauss() * 0.012);
    const h = Math.max(o, c) * (1 + rnd() * 0.006);
    const l = Math.min(o, c) * (1 - rnd() * 0.006);
    out.push({ t: i * 86400, o, h, l, c, v: 1000 + rnd() * 500 });
    p = c;
  }
  return out;
}
