import type { CarePlant, CareType, Schedule, Sunlight } from './care';

type Audit = { id: string; owner_id: string; created_at: string; updated_at: string; deleted_at: string | null };

export type Room = Audit & { name: string };
export type OwnType = Audit & CareType & {
  scientific_name: string | null; sunlight: Sunlight | null; care_tip: string | null;
  source: 'user' | 'ai'; ai_confidence: string | null; needs_review: number;
};
/** A built-in type or one the user added. */
export type PlantType = CareType & {
  id: string; scientific_name: string | null; sunlight: Sunlight | null; care_tip: string | null;
  source: 'builtin' | 'user' | 'ai'; ai_confidence: string | null; needs_review: number;
};
export type Plant = Audit & CarePlant & {
  name: string; type_id: string; room_id: string | null; needs_soil_check: number; cover_photo_id: string | null;
  identified_as: string | null; identification_score: number | null;
  care_suggestions: string | null; care_suggestions_at: string | null;
  health_notes: string | null; health_notes_at: string | null; health_from_ai: number; archived: number;
};
export type PlantPhoto = Audit & { plant_id: string; taken_at: string; uploaded: number };
export type EventKind = 'watered' | 'fed' | 'repotted' | 'pruned' | 'misted' | 'moist' | 'note';
export type CareEvent = Audit & { plant_id: string; kind: EventKind; event_date: string; notes: string | null };
export type Holiday = Audit & { start_date: string; end_date: string; active: number; sitter_name: string | null; notes: string | null; prep_done: number };
export type HolidayAdvice = Audit & { holiday_id: string; plant_id: string; advice: string };
export type InboxItem = { id: string; plant_id: string | null; title: string; message: string | null; created_at: string; is_read: number };

/** A plant with everything a card or screen needs. */
export type PlantView = Plant & { type: PlantType; room: string | null; plan: Schedule };
