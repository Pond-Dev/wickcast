import { element, updateChildren } from './dom.js';
import { describeCandle } from './wording.js';

/** Writes the prices and the volume of one candle into the top left corner of the chart. */
export function renderCandleValues({ prices, volume }, candle, previousCandle) {
  const description = describeCandle(candle, previousCandle);
  updateChildren(prices, description.prices.map(([label, value]) => renderValue(label, value, description.tone)));
  updateChildren(volume, [renderValue('ปริมาณ ', description.volume, description.tone)]);
}

const renderValue = (label, value, tone) => element('span', {}, label, element('span', { className: tone, textContent: value }));
