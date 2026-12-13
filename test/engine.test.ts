import { test } from 'node:test';
import assert from 'node:assert/strict';
import { atr } from '../src/engine/indicators.ts';
import { dirAt, follow, isOpen, phaseAt, readAt, track } from '../src/engine/track.ts';
import { detect } from '../src/engine/detect.ts';
import { draw, walk } from './helpers.ts';

type Case = { name: string; dir: number; corners: [number, number][] };

const flip = (x: Case, name: string): Case => ({ name, dir: -x.dir, corners: x.corners.map(([i, p]) => [i, 200 - p]) });

const ascending: Case = { name: 'Ascending triangle', dir: 1, corners: [[0, 80], [20, 100], [30, 88], [40, 100], [49, 92], [58, 100], [65, 95.5], [75, 108]] };
const symmetrical: Case = { name: 'Symmetrical triangle', dir: 1, corners: [[0, 60], [24, 104], [34, 86], [44, 101], [53, 90], [62, 98], [69, 93.5], [80, 108]] };
const flag: Case = { name: 'Bull flag', dir: 1, corners: [[0, 80], [12, 80], [22, 110], [28, 103], [34, 108], [40, 101], [46, 106], [58, 118]] };
const wedge: Case = { name: 'Rising wedge', dir: -1, corners: [[0, 70], [10, 84], [20, 94], [30, 88], [42, 98], [51, 94.5], [62, 102], [80, 82]] };
const top: Case = { name: 'Double top', dir: -1, corners: [[0, 70], [20, 100], [30, 88], [40, 99.5], [60, 76]] };
const shoulders: Case = { name: 'Head and shoulders', dir: -1, corners: [[0, 70], [20, 97], [28, 88], [40, 108], [52, 88.5], [61, 97], [78, 76]] };
const stairs: Case = { name: 'Ascending staircase', dir: 1, corners: [[0, 80], [10, 90], [16, 85], [26, 97], [32, 92], [42, 104], [48, 99], [58, 111]] };
const cup: Case = {
  name: 'Cup and handle',
  dir: 1,
  corners: [[0, 88], [10, 100], ...Array.from({ length: 19 }, (_, k): [number, number] => [12 + k * 2, 85 + 15 * ((k - 9) / 10) ** 2]), [50, 100], [57, 95.5], [72, 112]],
};
const round: Case = {
  name: 'Rounded top',
  dir: -1,
  corners: [[0, 60], [30, 86], ...Array.from({ length: 23 }, (_, k): [number, number] => [32 + k * 2, 104 - 18 * ((k - 11) / 12) ** 2]), [92, 70]],
};

const CASES: Case[] = [
  stairs, flip(stairs, 'Descending staircase'),
  ascending, flip(ascending, 'Descending triangle'),
  symmetrical,
  flag, flip(flag, 'Bear flag'),
  wedge, flip(wedge, 'Falling wedge'),
  top, flip(top, 'Double bottom'),
  shoulders,
  round, flip(round, 'Rounded bottom'),
  cup,
];

for (const { name, dir, corners } of CASES) {
  test(`finds: ${name}`, () => {
    const c = draw(corners);
    const all = track(c);
    const hits = all.filter((x) => x.setup.name === name);
    assert.ok(hits.length, `found only: ${[...new Set(all.map((x) => x.setup.name))].join(', ') || 'nothing'}`);
    if (name.includes('staircase')) assert.equal(hits[0].setup.expect, dir);
    else assert.ok(hits.some((x) => x.life.broke !== null && x.life.dir === dir), 'never broke out the expected way');
  });
}

test('no answer ever depends on bars that had not happened yet', () => {
  for (const seed of [3, 11, 42]) {
    const full = walk(700, seed);
    const a = atr(full);
    const whole = track(full, a);
    for (let n = 150; n < full.length; n += 13) {
      const cut = full.slice(0, n + 1);
      const before = track(cut);
      const view = (all: typeof whole) => {
        const r = readAt(all, n, full[n].c, a[n]);
        return {
          dir: r.dir,
          phase: r.phase,
          active: r.active.map(({ item, phase, dir }) => [item.setup.name, item.setup.start, item.setup.ready, phase, dir]),
        };
      };
      assert.deepEqual(view(whole), view(before), `seed ${seed}, bar ${n}`);
    }
  }
});

test('an upside-down chart gives the opposite answer', () => {
  const c = walk(900, 5);
  const m = c.map((b) => ({ ...b, o: -b.o, h: -b.l, l: -b.h, c: -b.c }));
  const oneSided = new Set(['Head and shoulders', 'Cup and handle']);
  const count = (x: typeof c) => detect(x, atr(c)).filter((s) => !oneSided.has(s.name)).map((s) => `${s.start}-${s.last}-${s.expect}`);
  const flipped = detect(m, atr(c)).filter((s) => !oneSided.has(s.name)).map((s) => `${s.start}-${s.last}-${-s.expect || 0}`);
  assert.deepEqual(count(c).sort(), flipped.sort());
});

test('breakout waits for two more closes, then a return inside cancels', () => {
  const c = draw(top.corners);
  const a = atr(c);
  const item = track(c, a).find((x) => x.setup.name === 'Double top' && x.life.confirmed !== null)!;
  const { broke, confirmed, level, stop, target } = item.life;
  assert.equal(confirmed, broke! + 2);
  assert.ok(isOpen(item, broke! - 1));
  assert.equal(dirAt(item, broke! - 1), -1);
  assert.equal(phaseAt(item, broke!, c[broke!].c, a[broke!]), 'confirming');
  assert.ok(stop > level && target! < level, 'stop above and target below for a sell');

  const bounced = c.slice(0, broke! + 1);
  const t = bounced[broke!].t;
  bounced.push({ t: t + 86400, o: level - 0.1, h: level + 1, l: level - 0.2, c: level + 0.9, v: 1000 });
  const life = follow(item.setup, bounced, atr(bounced));
  assert.equal(life.outcome, 'failed');
});

test('when one bar touches stop and target, the stop counts', () => {
  const c = draw(top.corners);
  const item = track(c).find((x) => x.setup.name === 'Double top' && x.life.broke !== null)!;
  const { broke, level, stop, target } = item.life;
  const cut = c.slice(0, broke! + 1);
  cut.push({ t: cut[broke!].t + 86400, o: level, h: stop + 1, l: target! - 1, c: level, v: 1 });
  assert.equal(follow(item.setup, cut, atr(cut)).outcome, 'stop');
});
