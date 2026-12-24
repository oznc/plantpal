import { useEffect, useState } from 'react';
import { today } from './dates';
import { AiFailure, askGemini } from './gemini';
import { carePrompt, healthPrompt, holidayPrompt, readCare, readType, bullets, TypeAnswer, typePrompt } from './prompts';
import { currentHoliday, getPlant, listAdvice, listPlants, nowIso, save, savePlant } from './repo';
import { currentSettings } from './settings';
import { subscribe } from './events';
import type { HolidayAdvice, Plant, PlantView } from './types';

type Outcome<T> = { ok: true; value: T } | { ok: false; reason: AiFailure };

/** Writes new care suggestions for a plant, and lets its schedule follow the advised intervals. */
export async function refreshCare(plantId: string): Promise<Outcome<true>> {
  const p = await getPlant(plantId);
  if (!p) return { ok: false, reason: 'failed' };
  const r = await askGemini(carePrompt(p, today(), currentSettings().hemisphere), { temperature: 0.4, json: true });
  if (!r.ok) return r;
  const a = readCare(r.text);
  if (!a) return { ok: false, reason: 'failed' };
  await savePlant({
    id: plantId, care_suggestions: a.suggestions, care_suggestions_at: nowIso(),
    ...(a.waterDays ? { ai_water_days: a.waterDays } : {}), ...(a.feedDays ? { ai_feed_days: a.feedDays } : {}),
  });
  return { ok: true, value: true };
}

export async function checkHealth(p: PlantView, photo: string): Promise<Outcome<string>> {
  const r = await askGemini(healthPrompt(p, today(), currentSettings().hemisphere), { temperature: 0.3, photo });
  return r.ok ? { ok: true, value: bullets(r.text, 1500) } : r;
}

export async function saveHealth(plantId: string, notes: string, fromAI: boolean): Promise<void> {
  const text = notes.trim();
  await save<Plant>('plants', { id: plantId, health_notes: text || null, health_notes_at: text ? nowIso() : null, health_from_ai: fromAI && text ? 1 : 0 });
}

export async function suggestType(name: string, scientific: string): Promise<Outcome<TypeAnswer | null>> {
  const r = await askGemini(typePrompt(name, scientific), { temperature: 0.2, json: true });
  return r.ok ? { ok: true, value: readType(r.text) } : r;
}

// ---------- Holiday advice ----------
// Written one plant at a time while the app is open. When the AI is busy (free keys have a limit per minute) it
// waits a minute and goes on until every plant has its advice.

export type HolidayProgress = { running: boolean; problem: AiFailure | null };
let progress: HolidayProgress = { running: false, problem: null };
const watchers = new Set<() => void>();
const report = (p: HolidayProgress) => {
  progress = p;
  watchers.forEach((w) => w());
};
const failures = new Map<string, number>();

export async function writeHolidayAdvice(): Promise<void> {
  if (progress.running) return;
  report({ running: true, problem: null });
  let problem: AiFailure | null = null;
  try {
    for (;;) {
      // Read again each round: the holiday, a plant or its advice may have changed meanwhile.
      const h = await currentHoliday();
      if (!h) break;
      const done = new Set((await listAdvice(h.id)).map((a) => a.plant_id));
      const p = (await listPlants()).find((x) => !done.has(x.id) && (failures.get(`${h.id}:${x.id}`) ?? 0) < 3);
      if (!p) break;
      const r = await askGemini(holidayPrompt(p, h, today(), currentSettings().hemisphere), { temperature: 0.4 });
      const text = r.ok ? bullets(r.text, 1000) : '';
      const still = await currentHoliday();
      if (r.ok && text) {
        if (still && still.id === h.id && still.updated_at === h.updated_at) {
          await save<HolidayAdvice>('holiday_advice', { holiday_id: h.id, plant_id: p.id, advice: text });
        }
      } else if (!r.ok && r.reason === 'busy') {
        report({ running: true, problem: 'busy' });
        await new Promise((res) => setTimeout(res, 60000));
        report({ running: true, problem: null });
      } else if (!r.ok && r.reason !== 'failed') {
        problem = r.reason; // no key, a wrong key or no internet: the same for every plant
        break;
      } else {
        failures.set(`${h.id}:${p.id}`, (failures.get(`${h.id}:${p.id}`) ?? 0) + 1);
        problem = 'failed';
      }
    }
  } catch (e) {
    console.warn('[holiday advice]', e);
    problem = 'failed';
  } finally {
    report({ running: false, problem });
  }
}

/** Keeps the advice complete while the holiday screen is open. */
export function useHolidayAdvice(active: boolean): HolidayProgress & { retry: () => void } {
  const [state, setState] = useState(progress);
  useEffect(() => {
    const w = () => setState(progress);
    watchers.add(w);
    return () => {
      watchers.delete(w);
    };
  }, []);
  useEffect(() => {
    if (!active) return;
    void writeHolidayAdvice();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = subscribe(() => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!progress.problem) void writeHolidayAdvice();
      }, 800);
    });
    return () => {
      off();
      clearTimeout(timer);
    };
  }, [active]);
  return {
    ...state,
    retry: () => {
      failures.clear();
      void writeHolidayAdvice();
    },
  };
}
