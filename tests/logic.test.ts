import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUILT_IN, schedule } from '../src/lib/care';
import { bullets, carePrompt, holidayPrompt, readCare, readType } from '../src/lib/prompts';
import { planReminders } from '../src/lib/reminderPlan';
import type { Holiday, PlantView } from '../src/lib/types';

test('reminders repeat until a plant is watered and pause during a holiday', () => {
  const plants = [{ name: 'Lily', nextWater: '2026-12-26' }, { name: 'Aloe', nextWater: '2026-12-29' }];
  const away = (d: string) => d >= '2026-12-27' && d <= '2026-12-28';
  assert.deepEqual(planReminders(plants, '2026-12-24', 7, away), [
    { day: '2026-12-26', names: ['Lily'] },
    { day: '2026-12-29', names: ['Lily', 'Aloe'] },
    { day: '2026-12-30', names: ['Lily', 'Aloe'] },
  ]);
  assert.deepEqual(planReminders([{ name: 'Late', nextWater: '2026-12-01' }], '2026-12-24', 1, () => false), [{ day: '2026-12-24', names: ['Late'] }]);
});

test('care answers are read from JSON, also with text around it', () => {
  const a = readCare('```json\n{"suggestions":"• Water less\\n- **Turn** it","waterDays":9,"feedDays":0}\n```');
  assert.deepEqual(a, { suggestions: '• Water less\n• Turn it', waterDays: 9, feedDays: null });
  assert.equal(readCare('{"suggestions":"x","waterDays":400}')?.waterDays, null);
  assert.equal(readCare('sorry'), null);
  assert.equal(readCare('{"waterDays":4}'), null);
});

test('type answers are checked and limited', () => {
  const t = readType('{"commonName":"Pilea","scientificName":"Pilea peperomioides","waterDays":90,"feedDays":3,"feedInWinter":false,"careTip":"Turn it.","sunlight":"sun","confidence":"high"}');
  assert.equal(t?.water_days, 45);
  assert.equal(t?.feed_days, 7);
  assert.equal(t?.sunlight, null);
  assert.equal(readType('{"confidence":"unknown"}'), null);
});

const aloe = BUILT_IN.find((t) => t.id === 'builtin:aloe')!;
const base = {
  id: '1', name: 'Al', type_id: aloe.id, size: 'small', position: 'windowsill', near_heat: 1, last_watered: '2026-12-20', last_fed: null, moist_on: null,
  created_at: '2026-01-01T00:00:00.000Z', ai_water_days: null, ai_feed_days: null, room: 'Kitchen', care_suggestions: '• Keep it dry',
} as unknown as PlantView;
const plant = { ...base, type: { ...aloe, source: 'builtin' }, plan: schedule(base, aloe, '2026-12-24', 'north') } as PlantView;

test('prompts carry the season, conditions and holiday numbers', () => {
  const care = carePrompt(plant, '2026-12-24', 'north');
  for (const part of ['Aloe vera', 'current season: Winter', 'near a heat source: yes', 'room Kitchen', 'at most 800 characters']) assert.ok(care.includes(part), part);
  const h = { start_date: '2027-01-01', end_date: '2027-01-21', sitter_name: null } as Holiday;
  const holiday = holidayPrompt(plant, h, '2026-12-24', 'north');
  for (const part of ['(21 days)', 'days without water if nobody waters it (watered on the departure day) = 20', 'no plant sitter', '• Keep it dry']) assert.ok(holiday.includes(part), part);
});

test('bullets clean up AI formatting', () => {
  assert.equal(bullets('* One\n\n  - Two  ', 100), '• One\n• Two');
});
