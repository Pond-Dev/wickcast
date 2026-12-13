import { DAY, MINUTE } from './timeframes.ts';

const SUNDAY = 0;
const FRIDAY = 5;
const SATURDAY = 6;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Forex and futures follow New York time. Minutes after midnight. */
const NEW_YORK = 'America/New_York';
const CLOSES_AT = 17 * 60;
const FOREX_OPENS_AT = 17 * 60;
const FUTURES_OPEN_AT = 18 * 60;

/** How far ahead to look for the next opening: enough for a long weekend. */
const LOOK_AHEAD = 5 * DAY;
const LOOK_STEP = 15 * MINUTE;

export interface Session {
  kind: 'stock' | 'forex' | 'futures' | 'crypto';
  timezone: string;
  /** The latest regular session Yahoo reports, in unix seconds. */
  start: number;
  end: number;
}

/** Whether the market trades at `time`. Exchange holidays are only known for the day of `now`. */
export function isTrading(session: Session, time: number, now = time): boolean {
  switch (session.kind) {
    case 'crypto':
      return true;
    case 'stock':
      return isStockTrading(session, time, now);
    case 'forex':
      return isTradingWeek(time, FOREX_OPENS_AT);
    case 'futures':
      return isTradingWeek(time, FUTURES_OPEN_AT) && !isDailyBreak(time);
  }
}

/** The next opening time, or null while the market is open. */
export function nextOpen(session: Session, now: number): number | null {
  if (isTrading(session, now)) return null;
  const firstStep = Math.ceil(now / LOOK_STEP) * LOOK_STEP;
  for (let time = firstStep; time < now + LOOK_AHEAD; time += LOOK_STEP) {
    if (isTrading(session, time, now)) return time;
  }
  return null;
}

function isStockTrading(session: Session, time: number, now: number): boolean {
  const clock = localClock(time, session.timezone);
  const opening = localClock(session.start, session.timezone);
  if (clock.weekday === SUNDAY || clock.weekday === SATURDAY) return false;

  const isToday = clock.date === localClock(now, session.timezone).date;
  const isHoliday = isToday && clock.date !== opening.date;
  if (isHoliday) return false;

  const sessionMinutes = (session.end - session.start) / MINUTE;
  return clock.minute >= opening.minute && clock.minute < opening.minute + sessionMinutes;
}

/** From Sunday evening to Friday evening. */
function isTradingWeek(time: number, opensAt: number): boolean {
  const { weekday, minute } = localClock(time, NEW_YORK);
  if (weekday === SATURDAY) return false;
  if (weekday === SUNDAY) return minute >= opensAt;
  if (weekday === FRIDAY) return minute < CLOSES_AT;
  return true;
}

function isDailyBreak(time: number): boolean {
  const { minute } = localClock(time, NEW_YORK);
  return minute >= CLOSES_AT && minute < FUTURES_OPEN_AT;
}

function localClock(time: number, timezone: string): { weekday: number; minute: number; date: string } {
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = Object.fromEntries(format.formatToParts(time * 1000).map((part) => [part.type, part.value]));
  return {
    weekday: WEEKDAYS.indexOf(parts.weekday),
    minute: Number(parts.hour) * 60 + Number(parts.minute),
    date: `${parts.year}-${parts.month}-${parts.day}`,
  };
}
