import { MARKET_NAMES, TIMEFRAME_LABELS } from './format.js';
import { DIRECTION_WORDS, ENTRY_OPEN, PATTERN_NAMES } from './wording.js';

const ALERT_PHASES = { waiting: 'ใกล้ทะลุ', confirmed: ENTRY_OPEN };
const SETTING = 'wickcast-alerts';

/** Last known state of every market and timeframe. Empty until the first look, which never alerts. */
const knownStates = new Map();

export const areAlertsOn = () => localStorage.getItem(SETTING) === 'on' && Notification.permission === 'granted';

/** Turns alerts on or off. Returns a message when the browser does not allow them. */
export async function toggleAlerts() {
  if (areAlertsOn()) {
    localStorage.removeItem(SETTING);
    knownStates.clear();
    return null;
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return 'เบราว์เซอร์บล็อกการแจ้งเตือนอยู่ อนุญาตให้หน้านี้แจ้งเตือนก่อน แล้วกดใหม่อีกครั้ง';
  localStorage.setItem(SETTING, 'on');
  return null;
}

/** Compares a market with the last look and alerts about each pattern that just became waiting or confirmed. */
export function alertAboutChanges(market, picks) {
  for (const change of findChanges(knownStates, market, picks)) {
    new Notification(change.title, { body: change.body, icon: '/icon.svg', tag: change.title });
  }
}

/** Remembers the new state in `states` and returns what is worth an alert. */
export function findChanges(states, market, picks) {
  const changes = [];
  for (const { timeframe, isAutoCandidate, phase, patternName, direction, hasConflict } of picks) {
    if (!isAutoCandidate) continue;
    const key = `${market} ${timeframe}`;
    const state = `${patternName} ${phase}`;
    const previousState = states.get(key);
    states.set(key, state);
    const isNews = previousState !== undefined && previousState !== state;
    if (!isNews || hasConflict || !(phase in ALERT_PHASES)) continue;
    changes.push({
      title: `${MARKET_NAMES[market]} ${TIMEFRAME_LABELS[timeframe]}: ${ALERT_PHASES[phase]}`,
      body: `${PATTERN_NAMES[patternName]}: ${DIRECTION_WORDS[direction]}`,
    });
  }
  return changes;
}
