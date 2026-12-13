import { at, fitLine, fitParabola, flat, zigzag } from './indicators.ts';
import type { Candle, Dir, Family, Line, PatternId, Pivot, Setup } from './types.ts';

/** Swing sizes to look at, in ATRs: small, medium and large patterns. */
const SCALES = [1.5, 2.5, 4];
const MIN_BARS = 10;
const MAX_BARS = 250;

type Names = Partial<Record<PatternId, [PatternId, string, Family]>>;

/** Every rule below is written for one direction. The other direction is the same rule on an upside-down chart. */
const MIRROR: Names = {
  staircase: ['staircase', 'Descending staircase', 'stair-down'],
  'ascending-triangle': ['descending-triangle', 'Descending triangle', 'line'],
  flag: ['flag', 'Bear flag', 'line'],
  wedge: ['wedge', 'Falling wedge', 'line'],
  'double-top': ['double-bottom', 'Double bottom', 'bottom'],
  rounded: ['rounded', 'Rounded bottom', 'bottom'],
};

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const negate = (l: Line | null): Line | null => l && { base: -l.base, slope: -l.slope };

function mirrorSetup(s: Setup): Setup {
  const [pattern, name, family] = MIRROR[s.pattern]!;
  return {
    ...s,
    pattern,
    name,
    family,
    expect: -s.expect as Dir,
    up: negate(s.down),
    down: negate(s.up),
    voidUp: negate(s.voidDown),
    voidDown: negate(s.voidUp),
    stopUp: -s.stopDown,
    stopDown: -s.stopUp,
    outline: s.outline.map(([i, p]) => [i, -p]),
    edges: s.edges.map(([i, p, j, q]) => [i, -p, j, -q]),
  };
}

const mirrorCandles = (c: Candle[]): Candle[] =>
  c.map((b) => ({ t: b.t, o: -b.o, h: -b.l, l: -b.h, c: -b.c, v: b.v }));

interface Ctx {
  c: Candle[];
  a: number[];
  emit: (s: Setup) => void;
}

/** True when trading activity fell between the first and second half of the pattern. */
function volumeFades(c: Candle[], from: number, to: number): boolean {
  const mid = (from + to) >> 1;
  const mean = (a: number, b: number) => {
    let s = 0;
    for (let i = a; i <= b; i++) s += c[i].v;
    return s / (b - a + 1);
  };
  const first = mean(from, mid);
  return first > 0 && mean(mid + 1, to) < first * 0.9;
}

/** 2, 3. Ascending triangle · 4. Symmetrical triangle · 5. Bull flag · 6. Rising wedge */
function linePatterns({ c, a, emit }: Ctx, pv: Pivot[], mirrored: boolean): void {
  for (let j = 3; j < pv.length; j++) {
    for (const k of [6, 5, 4]) {
      if (j - k + 1 < 0) continue;
      const win = pv.slice(j - k + 1, j + 1);
      const s = win[0].i;
      const e = win[k - 1].i;
      const ready = win[k - 1].at;
      const bars = e - s;
      if (bars < MIN_BARS || bars > MAX_BARS) continue;

      const highs = win.filter((q) => q.kind === 1);
      const lows = win.filter((q) => q.kind === -1);
      const up = fitLine(highs);
      const lo = fitLine(lows);
      const h0 = at(up, s) - at(lo, s);
      const h1 = at(up, e) - at(lo, e);
      if (h0 < 1.5 * a[e] || h1 <= 0) continue;

      const miss = Math.max(
        ...highs.map((q) => Math.abs(q.p - at(up, q.i))),
        ...lows.map((q) => Math.abs(q.p - at(lo, q.i))),
      );
      if (miss > 0.12 * h0) continue;
      let outside = false;
      for (let i = s; i <= e && !outside; i++) {
        outside = c[i].c > at(up, i) + 0.1 * h0 || c[i].c < at(lo, i) - 0.1 * h0;
      }
      if (outside) continue;

      const upMove = (at(up, e) - at(up, s)) / h0;
      const loMove = (at(lo, e) - at(lo, s)) / h0;
      const ratio = h1 / h0;
      const lookback = Math.max(0, s - bars);
      const before = (c[s].c - c[lookback].c) / h0;

      let pattern: PatternId;
      let name: string;
      let expect: Dir;
      let context = false;
      let height = h0;
      let upTrig: Line | null = up;
      let downTrig: Line | null = lo;
      let voidUp: Line | null = null;
      let voidDown: Line | null = null;
      let span = Math.max(10, Math.round(bars * 0.75));

      if (k >= 5 && Math.abs(upMove) <= 0.15 && loMove >= 0.3) {
        [pattern, name, expect] = ['ascending-triangle', 'Ascending triangle', 1];
        context = before > 0.5;
      } else if (k >= 5 && upMove <= -0.15 && loMove >= 0.15 && ratio <= 0.7) {
        // Looks the same upside down, so only the first pass reports it.
        if (mirrored) break;
        [pattern, name] = ['symmetrical-triangle', 'Symmetrical triangle'];
        expect = Math.abs(before) >= 1 ? (Math.sign(before) as Dir) : 0;
        context = expect !== 0;
      } else if (k >= 5 && upMove >= 0.15 && loMove - upMove >= 0.25) {
        [pattern, name, expect] = ['wedge', 'Rising wedge', -1];
        upTrig = null;
        voidUp = up;
        context = true;
      } else if (win[0].kind === 1 && upMove <= -0.1 && loMove <= -0.1 && ratio >= 0.7 && ratio <= 1.35) {
        // A flag needs its pole: a fast move that ends where the flag starts.
        let foot = s;
        for (let i = Math.max(0, s - Math.max(12, bars)); i < s; i++) if (c[i].l < c[foot].l) foot = i;
        const pole = win[0].p - c[foot].l;
        height = (h0 + h1) / 2;
        const strong = pole >= 2 * height && s > foot && pole / (s - foot) >= 0.4 * a[s];
        if (!strong || win[0].p - at(lo, e) > 0.6 * pole) continue;
        [pattern, name, expect] = ['flag', 'Bull flag', 1];
        downTrig = null;
        voidDown = lo;
        context = true;
        span = Math.max(8, Math.round(bars * 0.75));
      } else continue;

      const closing = lo.slope - up.slope;
      const apex = closing > 0 ? (up.base - lo.base) / closing : Infinity;
      const expiry = Math.min(e + span, Math.floor(apex));
      if (expiry < ready) break;

      const pad = 0.25 * a[ready];
      const edge = Math.min(expiry, ready + 12);
      emit({
        pattern,
        name,
        family: 'line',
        expect,
        start: s,
        last: e,
        ready,
        expiry,
        up: upTrig,
        down: downTrig,
        voidUp,
        voidDown,
        stopUp: lows[lows.length - 1].p - pad,
        stopDown: highs[highs.length - 1].p + pad,
        height,
        quality: clamp01(
          0.45 + (k === 6 ? 0.15 : 0) + (context ? 0.2 : 0) + (volumeFades(c, s, e) ? 0.1 : 0) + 0.1 * (1 - miss / (0.12 * h0)),
        ),
        outline: [],
        edges: [
          [s, at(up, s), edge, at(up, edge)],
          [s, at(lo, s), edge, at(lo, edge)],
        ],
      });
      break;
    }
  }
}

/** 7. Double top (and bottom, mirrored) */
function doubleTop({ c, a, emit }: Ctx, pv: Pivot[]): void {
  for (let j = 3; j < pv.length; j++) {
    const [p0, h1, low, h2] = pv.slice(j - 3, j + 1);
    if (h2.kind !== 1) continue;
    const top = Math.max(h1.p, h2.p);
    const height = (h1.p + h2.p) / 2 - low.p;
    const bars = h2.i - h1.i;
    if (bars < 6 || bars > MAX_BARS || height < 2 * a[h2.i]) continue;
    if (Math.abs(h1.p - h2.p) > 0.15 * height) continue;
    if (h1.p - p0.p < 1.2 * height) continue;
    let pierced = false;
    for (let i = h1.i; i <= h2.i && !pierced; i++) pierced = c[i].c > top;
    if (pierced) continue;
    const pad = 0.25 * a[h2.at];
    emit({
      pattern: 'double-top',
      name: 'Double top',
      family: 'top',
      expect: -1,
      start: h1.i,
      last: h2.i,
      ready: h2.at,
      expiry: h2.i + Math.max(10, bars),
      up: null,
      down: flat(low.p),
      voidUp: flat(top),
      voidDown: null,
      stopUp: low.p,
      stopDown: top + pad,
      height,
      quality: clamp01(
        0.5 + (h2.p <= h1.p ? 0.15 : 0) + (h1.p - p0.p >= 2 * height ? 0.2 : 0) + 0.15 * (1 - Math.abs(h1.p - h2.p) / (0.15 * height)),
      ),
      outline: [[p0.i, p0.p], [h1.i, h1.p], [low.i, low.p], [h2.i, h2.p]],
      edges: [[h1.i, low.p, h2.i + Math.max(10, bars >> 1), low.p]],
    });
  }
}

/** 9. Head and shoulders. The article lists the top only, so there is no inverse version. */
function headAndShoulders({ c, a, emit }: Ctx, pv: Pivot[]): void {
  for (let j = 5; j < pv.length; j++) {
    const [p0, s1, l1, head, l2, s2] = pv.slice(j - 5, j + 1);
    if (s2.kind !== 1) continue;
    const bars = s2.i - s1.i;
    if (bars < 12 || bars > MAX_BARS) continue;
    const neck = fitLine([l1, l2]);
    const height = head.p - at(neck, head.i);
    if (height < 3 * a[head.i]) continue;
    if (head.p - Math.max(s1.p, s2.p) < 0.15 * height) continue;
    if (Math.abs(s1.p - s2.p) > 0.3 * height || Math.abs(l1.p - l2.p) > 0.3 * height) continue;
    if (Math.min(s1.p - at(neck, s1.i), s2.p - at(neck, s2.i)) < 0.25 * height) continue;
    const balance = (s2.i - head.i) / (head.i - s1.i);
    if (balance < 0.4 || balance > 2.5) continue;
    if (p0.p > Math.min(l1.p, l2.p)) continue;
    const pad = 0.25 * a[s2.at];
    const expiry = s2.i + Math.max(10, Math.round(bars * 0.6));
    emit({
      pattern: 'head-and-shoulders',
      name: 'Head and shoulders',
      family: 'top',
      expect: -1,
      start: s1.i,
      last: s2.i,
      ready: s2.at,
      expiry,
      up: null,
      down: neck,
      voidUp: flat(s2.p + 0.1 * height),
      voidDown: null,
      stopUp: l2.p,
      stopDown: s2.p + pad,
      height,
      quality: clamp01(0.6 + 0.2 * (1 - Math.abs(s1.p - s2.p) / (0.3 * height)) + (volumeFades(c, s1.i, s2.i) ? 0.2 : 0.05)),
      outline: [[p0.i, p0.p], [s1.i, s1.p], [l1.i, l1.p], [head.i, head.p], [l2.i, l2.p], [s2.i, s2.p]],
      edges: [[s1.i, at(neck, s1.i), expiry, at(neck, expiry)]],
    });
  }
}

/** 10. Rounded top (and bottom, mirrored): closes that follow an upside-down U. */
function roundedTop({ c, a, emit }: Ctx): void {
  const close = (i: number) => c[i].c;
  for (const w of [30, 45, 65, 90, 130]) {
    let quiet = -1;
    for (let n = w + (w >> 1); n < c.length; n++) {
      if (n < quiet) continue;
      const s = n - w + 1;
      const fit = fitParabola(close, s, n);
      if (!(fit.a < 0) || fit.r2 < 0.8 || fit.vertex < 0.35 || fit.vertex > 0.65) continue;
      let rim = Infinity;
      for (let i = s; i < s + Math.max(3, w >> 3); i++) rim = Math.min(rim, c[i].c);
      const crown = fit.value(fit.vertex * (w - 1));
      const depth = crown - rim;
      if (depth < 3 * a[n] * Math.sqrt(w / 45)) continue;
      if (crown - c[n].c < 0.6 * depth || c[n].c <= rim) continue;
      if (c[s].c <= c[s - (w >> 1)].c) continue;
      let peak = -Infinity;
      let recent = -Infinity;
      for (let i = s; i <= n; i++) {
        peak = Math.max(peak, c[i].h);
        if (i > n - (w >> 2)) recent = Math.max(recent, c[i].h);
      }
      const outline: [number, number][] = [];
      for (let k = 0; k <= 16; k++) {
        const x = (k / 16) * (w - 1);
        outline.push([s + x, fit.value(x)]);
      }
      const expiry = n + Math.max(8, Math.round(w / 3));
      emit({
        pattern: 'rounded',
        name: 'Rounded top',
        family: 'top',
        expect: -1,
        start: s,
        last: n,
        ready: n,
        expiry,
        up: null,
        down: flat(rim),
        voidUp: flat(peak),
        voidDown: null,
        stopUp: rim,
        stopDown: recent + 0.25 * a[n],
        height: depth,
        quality: clamp01(0.4 + (fit.r2 - 0.8) * 2.5 + 0.1),
        outline,
        edges: [[s, rim, expiry, rim]],
      });
      quiet = n + (w >> 1);
    }
  }
}

/** 11. Cup and handle: a U back to the same rim, then a smaller dip. */
function cupAndHandle({ c, a, emit }: Ctx, pv: Pivot[]): void {
  const close = (i: number) => c[i].c;
  for (let j = 3; j < pv.length; j++) {
    const handle = pv[j];
    if (handle.kind !== -1) continue;
    const right = pv[j - 1];
    for (let m = j - 3; m >= Math.max(0, j - 17); m -= 2) {
      const left = pv[m];
      const bars = right.i - left.i;
      if (bars > MAX_BARS) break;
      const rim = Math.max(left.p, right.p);
      let inner = -Infinity;
      let bottom = Infinity;
      for (let q = m + 1; q < j - 1; q++) {
        if (pv[q].kind === 1) inner = Math.max(inner, pv[q].p);
        else bottom = Math.min(bottom, pv[q].p);
      }
      if (inner > Math.min(left.p, right.p)) break;
      const depth = Math.min(left.p, right.p) - bottom;
      if (bars < 20 || depth < 4 * a[right.i] || Math.abs(left.p - right.p) > 0.2 * depth) continue;
      const dip = (right.p - handle.p) / depth;
      if (dip < 0.1 || dip > 0.5 || handle.i - right.i > 0.4 * bars) continue;
      const fit = fitParabola(close, left.i, right.i);
      if (!(fit.a > 0) || fit.r2 < 0.65 || fit.vertex < 0.3 || fit.vertex > 0.7) continue;
      const outline: [number, number][] = [];
      for (let k = 0; k <= 16; k++) {
        const x = (k / 16) * bars;
        outline.push([left.i + x, fit.value(x)]);
      }
      outline.push([handle.i, handle.p]);
      const expiry = handle.i + Math.max(10, bars >> 1);
      emit({
        pattern: 'cup-and-handle',
        name: 'Cup and handle',
        family: 'bottom',
        expect: 1,
        start: left.i,
        last: handle.i,
        ready: handle.at,
        expiry,
        up: flat(rim),
        down: null,
        voidUp: null,
        voidDown: flat(handle.p),
        stopUp: handle.p - 0.25 * a[handle.at],
        stopDown: rim,
        height: depth,
        quality: clamp01(0.5 + (fit.r2 - 0.65) * 1.2 + (dip < 0.35 ? 0.1 : 0)),
        outline,
        edges: [[left.i, rim, expiry, rim]],
      });
      break;
    }
  }
}

/** 1. Ascending staircase: three higher highs and three higher lows. */
function staircase({ a, emit }: Ctx, pv: Pivot[]): void {
  for (let j = 5; j < pv.length; j++) {
    const win = pv.slice(j - 5, j + 1);
    const step = 0.3 * a[win[5].i];
    const rising = win.every((q, k) => k < 2 || q.p - win[k - 2].p >= step);
    const bars = win[5].i - win[0].i;
    if (!rising || bars < MIN_BARS || bars > MAX_BARS) continue;
    const floor = win[5].kind === -1 ? win[5].p : win[4].p;
    emit({
      pattern: 'staircase',
      name: 'Ascending staircase',
      family: 'stair-up',
      expect: 1,
      start: win[0].i,
      last: win[5].i,
      ready: win[5].at,
      expiry: win[5].i + Math.max(15, bars >> 1),
      up: null,
      down: null,
      voidUp: null,
      voidDown: flat(floor),
      stopUp: floor - 0.25 * a[win[5].at],
      stopDown: floor,
      height: 0,
      quality: 0.6,
      outline: win.map((q) => [q.i, q.p]),
      edges: [],
    });
  }
}

/** Finds every pattern in the series. Each setup depends only on bars up to its own `ready` bar. */
export function detect(c: Candle[], a: number[]): Setup[] {
  const found: Setup[] = [];
  const upside = mirrorCandles(c);
  const plain: Ctx = { c, a, emit: (s) => found.push(s) };
  const mirror: Ctx = { c: upside, a, emit: (s) => found.push(mirrorSetup(s)) };

  for (const scale of SCALES) {
    const pv = zigzag(c, a, scale);
    const down = pv.map((q): Pivot => ({ ...q, p: -q.p, kind: -q.kind as 1 | -1 }));
    linePatterns(plain, pv, false);
    linePatterns(mirror, down, true);
    doubleTop(plain, pv);
    doubleTop(mirror, down);
    headAndShoulders(plain, pv);
    cupAndHandle(plain, pv);
    staircase(plain, pv);
    staircase(mirror, down);
  }
  roundedTop(plain);
  roundedTop(mirror);

  return found.sort((x, y) => x.ready - y.ready || y.quality - x.quality || x.start - y.start || (x.name < y.name ? -1 : 1));
}
