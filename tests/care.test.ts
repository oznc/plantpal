import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUILT_IN, CarePlant, dueText, holidayNumbers, isAway, matchType, schedule, seasonOf } from '../src/lib/care';
import { addDays, daysBetween, formatDay } from '../src/lib/dates';

const type = { name: 'Monstera', water_days: 7, feed_days: 14, feed_in_winter: 0 };
const plant = (p: Partial<CarePlant> = {}): CarePlant => ({
  size: 'medium', position: 'near_window', near_heat: 0, last_watered: '2026-04-01', last_fed: '2026-04-01', moist_on: null,
  created_at: '2026-03-01T10:00:00.000Z', ai_water_days: null, ai_feed_days: null, ...p,
});

test('seasons follow the hemisphere', () => {
  assert.deepEqual(['2026-01-15', '2026-03-01', '2026-06-30', '2026-09-01', '2026-12-01'].map((d) => seasonOf(d, 'north')), ['winter', 'spring', 'summer', 'autumn', 'winter']);
  assert.equal(seasonOf('2026-12-24', 'south'), 'summer');
  assert.equal(seasonOf('2026-04-24', 'south'), 'autumn');
});

test('spec example: large monstera, middle of the room, autumn = 12 days, feed every 28', () => {
  const s = schedule(plant({ size: 'large', position: 'middle', last_watered: '2026-10-01', last_fed: '2026-10-01' }), type, '2026-10-02', 'north');
  assert.equal(s.waterDays, 12);
  assert.equal(s.nextWater, '2026-10-13');
  assert.equal(s.feedDays, 28);
  assert.equal(s.nextFeed, '2026-10-29');
});

test('a heater shortens the interval only in the cold seasons', () => {
  assert.equal(schedule(plant({ near_heat: 1 }), { ...type, water_days: 10 }, '2026-01-10', 'north').waterDays, 13);
  assert.equal(schedule(plant({ near_heat: 1 }), { ...type, water_days: 10 }, '2026-04-10', 'north').waterDays, 10);
});

test('AI intervals are used as they are, but never feed in winter', () => {
  const s = schedule(plant({ ai_water_days: 9, ai_feed_days: 30 }), type, '2026-12-24', 'north');
  assert.equal(s.waterDays, 9);
  assert.equal(s.nextFeed, null);
  assert.match(s.explanation, /AI suggestion.*No feeding in winter/);
  assert.equal(schedule(plant({ ai_feed_days: 30 }), { ...type, feed_in_winter: 1 }, '2026-12-24', 'north').feedDays, 30);
});

test('moist soil restarts the count; a later watering wins', () => {
  assert.equal(schedule(plant({ moist_on: '2026-04-08' }), type, '2026-04-08', 'north').nextWater, '2026-04-15');
  assert.equal(schedule(plant({ moist_on: '2026-04-08', last_watered: '2026-04-10' }), type, '2026-04-10', 'north').nextWater, '2026-04-17');
});

test('due texts', () => {
  assert.deepEqual(['2026-04-08', '2026-04-10', '2026-04-11', '2026-04-15'].map((d) => dueText(d, '2026-04-10')), ['Overdue by 2 days', 'Due today', 'Due tomorrow', 'In 5 days']);
});

test('holiday numbers', () => {
  const h = holidayNumbers('2026-07-01', '2026-07-14', 5);
  assert.deepEqual(h, { days: 14, atRisk: true, waterings: ['2026-07-06', '2026-07-11'], dryDays: 13 });
  assert.equal(holidayNumbers('2026-07-01', '2026-07-05', 5).atRisk, false);
  assert.equal(isAway({ start_date: '2026-07-01', end_date: '2026-07-05', active: 1 }, '2026-07-05'), true);
  assert.equal(isAway({ start_date: '2026-07-01', end_date: '2026-07-05', active: 0 }, '2026-07-05'), false);
});

test('identified plants match built-in types by species, genus or name', () => {
  assert.equal(matchType(BUILT_IN, 'Phalaenopsis amabilis', null)?.id, 'builtin:orchid');
  assert.equal(matchType(BUILT_IN, 'monstera deliciosa', null)?.id, 'builtin:monstera');
  assert.equal(matchType(BUILT_IN, 'Unknownia', 'Pothos')?.id, 'builtin:pothos');
  assert.equal(matchType(BUILT_IN, 'Unknownia nova', null), null);
});

test('dates survive month ends and the clock change', () => {
  assert.equal(addDays('2026-03-28', 2), '2026-03-30');
  assert.equal(daysBetween('2026-10-24', '2026-10-26'), 2);
  assert.equal(formatDay('2026-12-24', true), 'Thu 24 Dec 2026');
});
