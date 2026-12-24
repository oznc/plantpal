import { addDays, daysBetween, maxDay } from './dates';

// The care rules of PlantPal. Pure functions: no database, no React.

export type Hemisphere = 'north' | 'south';
export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export type Size = 'small' | 'medium' | 'large' | 'xlarge';
export type Position = 'windowsill' | 'near_window' | 'middle' | 'far';
export type Sunlight = 'low' | 'bright_indirect' | 'direct';

export const SIZES: Record<Size, { label: string; hint: string; water: number }> = {
  small: { label: 'Small', hint: 'pot under 12 cm', water: 0.8 },
  medium: { label: 'Medium', hint: 'pot 12–20 cm', water: 1 },
  large: { label: 'Large', hint: 'pot 20–30 cm', water: 1.2 },
  xlarge: { label: 'Extra large', hint: 'pot over 30 cm', water: 1.4 },
};
export const POSITIONS: Record<Position, { label: string; hint: string; water: number }> = {
  windowsill: { label: 'On the windowsill', hint: 'direct sun', water: 0.8 },
  near_window: { label: 'Near a window', hint: 'under 1 m, bright indirect', water: 1 },
  middle: { label: 'Middle of the room', hint: '1–3 m from a window', water: 1.15 },
  far: { label: 'Far from a window', hint: 'over 3 m, low light', water: 1.3 },
};
export const SEASONS: Record<Season, { label: string; water: number; feed: number }> = {
  spring: { label: 'Spring', water: 1, feed: 1 },
  summer: { label: 'Summer', water: 0.8, feed: 1 },
  autumn: { label: 'Autumn', water: 1.2, feed: 2 },
  winter: { label: 'Winter', water: 1.5, feed: 0 }, // 0 = don't feed
};
export const SUNLIGHT: Record<Sunlight, string> = { low: 'Low light', bright_indirect: 'Bright indirect light', direct: 'Direct sun' };

export type CareType = { name: string; water_days: number; feed_days: number; feed_in_winter: number };
export type CarePlant = {
  size: Size; position: Position; near_heat: number;
  last_watered: string; last_fed: string | null; moist_on: string | null; created_at: string;
  ai_water_days: number | null; ai_feed_days: number | null;
};

export function seasonOf(day: string, hemisphere: Hemisphere): Season {
  const month = +day.slice(5, 7);
  const index = Math.floor((month % 12) / 3); // 0 = Dec–Feb
  const north: Season[] = ['winter', 'spring', 'summer', 'autumn'];
  return north[hemisphere === 'north' ? index : (index + 2) % 4];
}

export type Schedule = {
  waterDays: number; waterFromAI: boolean; nextWater: string;
  /** null while the plant isn't fed this season. */
  feedDays: number | null; feedFromAI: boolean; nextFeed: string | null;
  explanation: string;
};

export function schedule(p: CarePlant, t: CareType, today: string, hemisphere: Hemisphere): Schedule {
  const season = seasonOf(today, hemisphere);
  const s = SEASONS[season];
  const cold = season === 'autumn' || season === 'winter';
  const waterFromAI = (p.ai_water_days ?? 0) > 0;
  let waterDays: number;
  let why: string;
  if (waterFromAI) {
    waterDays = p.ai_water_days!;
    why = `Water every ${days(waterDays)} (AI suggestion).`;
  } else {
    const heat = p.near_heat && cold ? 0.85 : 1;
    waterDays = Math.max(1, Math.round(t.water_days * SIZES[p.size].water * s.water * POSITIONS[p.position].water * heat));
    why = `Water every ${days(waterDays)}: base ${t.water_days} × ${SIZES[p.size].water} pot size × ${s.water} ${season} × ${POSITIONS[p.position].water} position${heat < 1 ? ` × ${heat} heater` : ''}.`;
  }
  const feeds = s.feed > 0 || Boolean(t.feed_in_winter);
  const feedFromAI = feeds && (p.ai_feed_days ?? 0) > 0;
  const feedDays = !feeds ? null : feedFromAI ? p.ai_feed_days! : Math.round(t.feed_days * Math.max(s.feed, 1));
  return {
    waterDays, waterFromAI,
    // "Soil is still moist" restarts the count from the day it was checked.
    nextWater: addDays(maxDay(p.last_watered, p.moist_on)!, waterDays),
    feedDays, feedFromAI,
    nextFeed: feedDays === null ? null : addDays(p.last_fed ?? p.created_at.slice(0, 10), feedDays),
    explanation: `${why} ${feedDays === null ? `No feeding in ${season}.` : `Feed every ${days(feedDays)}${feedFromAI ? ' (AI suggestion)' : ''}.`}`,
  };
}

export function days(n: number): string {
  return n === 1 ? '1 day' : `${n} days`;
}

export function dueText(next: string, today: string): string {
  const n = daysBetween(today, next);
  if (n < 0) return `Overdue by ${days(-n)}`;
  if (n === 0) return 'Due today';
  if (n === 1) return 'Due tomorrow';
  return `In ${n} days`;
}

// ---------- Holidays ----------

export type HolidayNumbers = { days: number; atRisk: boolean; waterings: string[]; dryDays: number };

/** What an absence means for a plant that is watered well on the departure day. */
export function holidayNumbers(start: string, end: string, waterDays: number): HolidayNumbers {
  const waterings: string[] = [];
  for (let d = addDays(start, waterDays); d <= end; d = addDays(d, waterDays)) waterings.push(d);
  const length = daysBetween(start, end) + 1;
  return { days: length, atRisk: waterDays < length, waterings, dryDays: daysBetween(start, end) };
}

export function isAway(h: { start_date: string; end_date: string; active: number }, day: string): boolean {
  return Boolean(h.active) && h.start_date <= day && day <= h.end_date;
}

// ---------- Built-in plant types (values for a medium pot near a window in spring) ----------

export type BuiltIn = CareType & { id: string; scientific_name: string; sunlight: Sunlight; care_tip: string };

const b = (id: string, name: string, scientific_name: string, water_days: number, feed_days: number, sunlight: Sunlight, care_tip: string, feed_in_winter = 0): BuiltIn =>
  ({ id: `builtin:${id}`, name, scientific_name, water_days, feed_days, feed_in_winter, sunlight, care_tip });

export const BUILT_IN: BuiltIn[] = [
  b('monstera', 'Monstera deliciosa', 'Monstera deliciosa', 7, 14, 'bright_indirect', 'Let the top 3–5 cm of soil dry out between waterings.'),
  b('pothos', 'Pothos', 'Epipremnum aureum', 8, 21, 'bright_indirect', 'Leaves droop slightly when thirsty.'),
  b('snake', 'Snake plant', 'Dracaena trifasciata', 18, 30, 'low', 'Very drought tolerant; overwatering is the main risk.'),
  b('zz', 'ZZ plant', 'Zamioculcas zamiifolia', 18, 30, 'low', 'Water only when the soil is fully dry.'),
  b('peacelily', 'Peace lily', 'Spathiphyllum wallisii', 5, 21, 'bright_indirect', 'Droops visibly when it needs water.'),
  b('fiddle', 'Fiddle leaf fig', 'Ficus lyrata', 8, 21, 'bright_indirect', 'Dislikes being moved and cold drafts.'),
  b('spider', 'Spider plant', 'Chlorophytum comosum', 7, 21, 'bright_indirect', 'Brown tips can mean fluoride in tap water.'),
  b('aloe', 'Aloe vera', 'Aloe vera', 16, 45, 'direct', 'Soak and let dry completely.'),
  b('echeveria', 'Echeveria / succulent', 'Echeveria', 14, 45, 'direct', 'Needs lots of light; water at the soil, not the rosette.'),
  b('cactus', 'Cactus', 'Cactaceae', 21, 45, 'direct', 'Almost no water in winter.'),
  b('fern', 'Boston fern', 'Nephrolepis exaltata', 3, 30, 'bright_indirect', 'Keep the soil evenly moist; likes humidity.'),
  b('calathea', 'Calathea', 'Goeppertia', 5, 30, 'bright_indirect', 'Use filtered or rain water; likes humidity.'),
  b('orchid', 'Phalaenopsis orchid', 'Phalaenopsis', 8, 14, 'bright_indirect', 'Water when the roots turn silvery; never leave it standing in water.', 1),
  b('rubber', 'Rubber plant', 'Ficus elastica', 9, 21, 'bright_indirect', 'Wipe the leaves to keep them dust-free.'),
  b('basil', 'Basil', 'Ocimum basilicum', 2, 14, 'direct', 'Likes evenly moist soil and lots of light.', 1),
  b('other', 'Other / unknown', '', 7, 30, 'bright_indirect', 'Check the soil with your finger before watering.'),
];

/** Finds the type a scientific or common name belongs to; a genus-only type matches all its species. */
export function matchType<T extends { name: string; scientific_name: string | null }>(types: T[], scientific: string, common: string | null): T | null {
  const sci = scientific.trim().toLowerCase();
  const com = common?.trim().toLowerCase();
  const s = (t: T) => (t.scientific_name ?? '').trim().toLowerCase();
  return (
    types.find((t) => s(t) && s(t) === sci) ??
    types.find((t) => s(t) && !s(t).includes(' ') && sci.startsWith(`${s(t)} `)) ??
    (com ? types.find((t) => t.name.trim().toLowerCase() === com) : undefined) ??
    null
  );
}
