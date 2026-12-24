import { holidayNumbers, POSITIONS, SEASONS, SIZES, seasonOf, Sunlight } from './care';
import type { Hemisphere } from './care';
import type { Holiday, PlantView } from './types';

// The texts sent to the AI and the reading of its answers. No network and no database here, so it can be tested.

const typeName = (p: PlantView) => p.type.name + (p.type.scientific_name ? ` (${p.type.scientific_name})` : '');

function conditions(p: PlantView, today: string, hemisphere: Hemisphere): string {
  return [
    `pot size ${SIZES[p.size].label} (${SIZES[p.size].hint})`,
    `room ${p.room ?? 'unknown'}`,
    `position in the room ${POSITIONS[p.position].label} (${POSITIONS[p.position].hint})`,
    `near a heat source: ${p.near_heat ? 'yes' : 'no'}`,
    `current season: ${SEASONS[seasonOf(today, hemisphere)].label}`,
    `last watered: ${p.last_watered}`,
    `last fed: ${p.last_fed ?? 'unknown'}`,
  ].join('; ');
}

const LINES = "plain text, each on its own line starting with '• ', no headings, no intro or closing sentence";

export function carePrompt(p: PlantView, today: string, hemisphere: Hemisphere): string {
  return `You are a friendly houseplant care expert. Give 4 to 6 short, practical care suggestions for THIS plant in THESE conditions.
Plant: ${p.name}. Plant type: ${typeName(p)}; type care tip: ${p.type.care_tip || 'none'}.
Conditions: ${conditions(p, today, hemisphere)}.
Cover watering, feeding, light (based on the position in the room), heat risks, pot size and the season. If information is missing, give general advice for the plant type.
Answer with JSON only: {"suggestions": string (4 to 6 suggestions, ${LINES}, at most 800 characters in total), "waterDays": integer (recommended days between waterings for this plant in these conditions right now), "feedDays": integer (recommended days between feedings while it should be fed; 0 if it should not be fed in the current season)}`;
}

export function healthPrompt(p: PlantView, today: string, hemisphere: Hemisphere): string {
  return `You are a houseplant health expert. Look at the photo of this plant and identify visible problems.
Plant: ${p.name}. Plant type: ${typeName(p)}. Conditions: ${conditions(p, today, hemisphere)}; watered every ${p.plan.waterDays} days.
Describe only what is actually visible in the photo: leaf colour and spots, yellowing or browning, drooping or wilting, crispy edges, leggy growth, pests, mould, soil surface, pot fit. For each problem give the likely cause and one concrete action. If the plant looks healthy, say so and give one tip to keep it that way. If the photo is too unclear or does not show a plant, say that and ask for a clearer, well-lit photo of the whole plant. Do not invent problems you cannot see.
Format: 3 to 6 short lines, ${LINES}, at most 800 characters in total.`;
}

export function typePrompt(name: string, scientific: string): string {
  return `You are a house plant care expert. For the indoor plant "${name}"${scientific ? ` (${scientific})` : ''}, give typical care values for a medium pot (12–20 cm) standing near a window, in spring.
Answer with JSON only: {"commonName": string, "scientificName": string, "waterDays": integer, "feedDays": integer, "feedInWinter": boolean, "careTip": string (max 300 characters), "sunlight": "low" | "bright_indirect" | "direct", "confidence": "high" | "medium" | "low"}
If you do not recognise the plant, answer {"confidence": "unknown"}.`;
}

export function holidayPrompt(p: PlantView, h: Holiday, today: string, hemisphere: Hemisphere): string {
  const n = holidayNumbers(h.start_date, h.end_date, p.plan.waterDays);
  return `You are a friendly houseplant care expert. The owner will be away from ${h.start_date} to ${h.end_date} (${n.days} days). Give 2 to 4 short, practical suggestions for THIS plant for THIS absence: what to do just before leaving, how to keep it alive while away (${h.sitter_name ? 'a plant sitter is arranged' : 'there is no plant sitter'}), and what to check on return.
Plant: ${p.name}. Plant type: ${typeName(p)}; type care tip: ${p.type.care_tip || 'none'}. Conditions: ${conditions(p, today, hemisphere)}.
Regular care suggestions for this plant: ${p.care_suggestions || 'none'}
Key numbers: days away = ${n.days}; watering interval = ${p.plan.waterDays} days; waterings that would normally fall inside the holiday = ${n.waterings.length}; days without water if nobody waters it (watered on the departure day) = ${n.dryDays}.
Base your advice on these numbers. Say clearly whether this plant can go ${n.dryDays} days without water given its ${p.plan.waterDays}-day interval, and what to do about the gap: for a short absence a thorough watering may be enough; for a longer one recommend a concrete method that fits this plant and pot size (self-watering spike or wick, saucer, moving it away from the window or heater, grouping plants, how often a sitter should water). Build on the regular suggestions but do not repeat them.
Format: ${LINES}, at most 500 characters in total.`;
}

// ---------- Answers ----------

function parseJson(text: string): Record<string, unknown> | null {
  const from = text.indexOf('{');
  const to = text.lastIndexOf('}');
  if (from < 0 || to < from) return null;
  try {
    return JSON.parse(text.slice(from, to + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

const whole = (v: unknown, min: number, max: number): number | null => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function bullets(text: string, max: number): string {
  return text.split('\n').map((l) => l.trim().replace(/^[-*•]\s*/, '')).filter(Boolean).map((l) => `• ${l.replace(/\*\*/g, '')}`).join('\n').slice(0, max);
}

export type CareAnswer = { suggestions: string; waterDays: number | null; feedDays: number | null };

export function readCare(text: string): CareAnswer | null {
  const j = parseJson(text);
  const suggestions = bullets(Array.isArray(j?.suggestions) ? (j.suggestions as unknown[]).join('\n') : str(j?.suggestions, 2000), 1000);
  if (!j || !suggestions) return null;
  return { suggestions, waterDays: whole(j.waterDays, 1, 60), feedDays: whole(j.feedDays, 1, 180) };
}

export type TypeAnswer = {
  name: string; scientific_name: string; water_days: number; feed_days: number; feed_in_winter: number; care_tip: string;
  sunlight: Sunlight | null; confidence: 'high' | 'medium' | 'low';
};

export function readType(text: string): TypeAnswer | null {
  const j = parseJson(text);
  const water = whole(j?.waterDays, 1, 365);
  const feed = whole(j?.feedDays, 1, 365);
  if (!j || water === null || feed === null || !['high', 'medium', 'low'].includes(String(j.confidence))) return null;
  return {
    name: str(j.commonName, 60), scientific_name: str(j.scientificName, 150),
    water_days: Math.min(45, water), feed_days: Math.min(120, Math.max(7, feed)), feed_in_winter: j.feedInWinter === true ? 1 : 0,
    care_tip: str(j.careTip, 300),
    sunlight: ['low', 'bright_indirect', 'direct'].includes(String(j.sunlight)) ? (j.sunlight as Sunlight) : null,
    confidence: j.confidence as TypeAnswer['confidence'],
  };
}
