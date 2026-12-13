import { MARKET_NAMES, TIMEFRAME_LABELS, formatPrice } from './format.js';
import { playEntrySound } from './sound.js';
import { DIRECTION_WORDS, ENTRY_OPEN, STOP_LOSS, TARGET, patternTitle } from './wording.js';

const ALERT_PHASES = { waiting: 'ใกล้ทะลุ', confirmed: ENTRY_OPEN };
const SETTING = 'wickcast-alerts';

/** Last known state of every market and timeframe. Empty until the first look, which never alerts. */
const knownStates = new Map();

export const areAlertsOn = () => localStorage.getItem(SETTING) === 'on' && Notification.permission === 'granted';

/** Turns alerts on, with a sample of their sound, or off. Returns a message when the browser does not allow them. */
export async function toggleAlerts() {
  if (areAlertsOn()) {
    localStorage.removeItem(SETTING);
    knownStates.clear();
    return null;
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return 'เบราว์เซอร์บล็อกการแจ้งเตือนอยู่ อนุญาตให้หน้านี้แจ้งเตือนก่อน แล้วกดใหม่อีกครั้ง';
  localStorage.setItem(SETTING, 'on');
  playEntrySound(1);
  return null;
}

/**
 * Compares a market with the last look and alerts about each pattern that just became waiting or confirmed.
 * Small timeframes only count while their chart is on screen. `shownTimeframe` is null for the other market.
 * `openChart` gets the timeframe to show, right away for an entry and after a click on any alert.
 */
export function alertAboutChanges(market, picks, shownTimeframe, openChart) {
  const changes = findChanges(knownStates, market, picks, shownTimeframe);
  for (const { timeframe, title, body, entryDirection } of changes) {
    const alert = new Notification(title, { body, icon: '/icon.svg', tag: title, silent: entryDirection !== null });
    alert.onclick = () => {
      window.focus();
      openChart(timeframe);
    };
    if (entryDirection !== null) playEntrySound(entryDirection);
  }
  const entryTimeframe = findEntryToShow(changes, shownTimeframe);
  if (entryTimeframe) openChart(entryTimeframe);
}

/** The timeframe of the best entry that just opened. Null when there is none, or when its chart is already on screen. */
export function findEntryToShow(changes, shownTimeframe) {
  const bestEntry = changes.find(({ entryDirection }) => entryDirection !== null);
  return bestEntry && bestEntry.timeframe !== shownTimeframe ? bestEntry.timeframe : null;
}

/**
 * Remembers the new state in `states` and returns what is worth an alert, in the order of `picks`: best first.
 * `entryDirection` is null when no entry opened.
 */
export function findChanges(states, market, picks, shownTimeframe) {
  const changes = [];
  for (const { timeframe, isAutoCandidate, phase, patternName, direction, hasConflict, entry } of picks) {
    const key = `${market} ${timeframe}`;
    const state = `${patternName} ${phase} ${hasConflict}`;
    const previousState = states.get(key);
    states.set(key, state);
    const isNews = previousState !== undefined && previousState !== state;
    const isWatched = isAutoCandidate || timeframe === shownTimeframe;
    if (!isNews || !isWatched || hasConflict || !(phase in ALERT_PHASES)) continue;
    const prices = entry ? `, ${TARGET} ${formatPrice(entry.target)}, ${STOP_LOSS} ${formatPrice(entry.stop)}` : '';
    changes.push({
      timeframe,
      title: `${MARKET_NAMES[market]} ${TIMEFRAME_LABELS[timeframe]}: ${ALERT_PHASES[phase]}`,
      body: `${patternTitle(patternName)}: ${DIRECTION_WORDS[direction]}${prices}`,
      entryDirection: entry ? direction : null,
    });
  }
  return changes;
}
