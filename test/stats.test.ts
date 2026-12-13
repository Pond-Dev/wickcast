import { test } from 'node:test';
import assert from 'node:assert/strict';
import { atr } from '../src/engine/indicators.ts';
import { track } from '../src/engine/track.ts';
import { answerSamples, gradeOf, samplesOf, score, summarize, type Sample } from '../src/engine/stats.ts';
import type { Candle } from '../src/engine/types.ts';
import { random } from './helpers.ts';

/** Several price moves per candle. `carry` > 0 makes moves tend to continue, so breakouts really work. */
function market(n: number, seed: number, carry: number): Candle[] {
  const rnd = random(seed);
  const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
  const out: Candle[] = [];
  let p = 100;
  let drift = 0;
  for (let i = 0; i < n; i++) {
    const o = p;
    let h = p;
    let l = p;
    for (let k = 0; k < 8; k++) {
      const step = drift + gauss() * 0.004;
      drift = carry * step;
      p *= Math.exp(step);
      h = Math.max(h, p);
      l = Math.min(l, p);
    }
    out.push({ t: i * 3600, o, h, l, c: p, v: 1 });
  }
  return out;
}

function study(carry: number) {
  const breakouts: Sample[] = [];
  const answers: Sample[] = [];
  const recent = new Set<Sample>();
  for (let seed = 1; seed <= 14; seed++) {
    const c = market(6000, seed * 7919, carry);
    const a = atr(c);
    const all = track(c, a);
    const mine = [samplesOf(c, a, all).filter((s) => s.key.endsWith('breakout')), answerSamples(c, a, all)];
    for (const s of mine.flat()) {
      s.t += seed * 1e9; // separate markets are independent
      if (s.i > c.length * 0.7) recent.add(s);
    }
    breakouts.push(...mine[0]);
    answers.push(...mine[1]);
  }
  const isRecent = (x: Sample) => recent.has(x);
  return { breakouts: summarize(breakouts, isRecent, 7 * 86400), answers: summarize(answers, isRecent, 7 * 86400) };
}

test('a market where moves continue is reported as better than guessing', () => {
  const { breakouts } = study(0.85);
  assert.ok(breakouts.edge > 0.04, `edge ${breakouts.edge}`);
  assert.equal(breakouts.grade, 'better');
});

test('a random market is not reported as better than guessing', () => {
  const { breakouts, answers } = study(0);
  for (const r of [breakouts, answers]) {
    assert.ok(Math.abs(r.edge) < 0.03, `edge ${r.edge}`);
    assert.notEqual(r.grade, 'better');
  }
});

test('score compares with guessing, not with 50%', () => {
  const s = (hit: number, t: number): Sample => ({ key: 'x', i: 0, t, hit, base: 0.6, path: [], r: null });
  const r = score([s(1, 0), s(1, 100), s(0, 200), s(0, 300)], 100);
  assert.equal(r.hit, 0.5);
  assert.ok(Math.abs(r.edge + 0.1) < 1e-9);
});

test('"better" needs both the older and the newer data', () => {
  const s = (n: number, z: number) => ({ n, hit: 0, base: 0, edge: 0, z });
  assert.equal(gradeOf(s(500, 3), s(350, 2.5), s(150, 0.2)), 'same');
  assert.equal(gradeOf(s(500, 3), s(350, 2.5), s(150, 1.4)), 'better');
  assert.equal(gradeOf(s(60, 5), s(40, 5), s(20, 5)), 'few');
});
