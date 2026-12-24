import assert from 'node:assert/strict';
import { test } from 'node:test';
import { schedule } from '../src/lib/care';
import { key, parseImport } from '../src/lib/importFile';

const NOW = '2026-12-24T10:00:00.000Z';
const file = (over: object = {}) => JSON.stringify({
  Format: 'plantpal-export', Version: 1, Hemisphere: 'North',
  Rooms: [{ Id: 5, Name: 'Kitchen' }],
  PlantTypes: [
    { Id: 1, Name: 'Aloe vera', ScientificName: 'Aloe vera', WaterDays: 16, FeedDays: 45, Sunlight: 'DirectSun', Source: 'BuiltIn' },
    { Id: 40, Name: 'Pilea', WaterDays: 7, FeedDays: 30, Sunlight: 'BrightIndirect', Source: 'AISuggested', NeedsReview: true, AIConfidence: 'high' },
  ],
  Plants: [
    { Id: 10, Name: 'Al', PlantTypeId: 1, RoomId: 5, Size: 'ExtraLarge', Position: 'OnWindowsill', NearHeatSource: true, LastWateredOn: '2026-12-10', NextWaterDate: '2026-12-30', WaterIntervalDays: 12, AIWaterDays: 12, LastFedOn: '1900-01-01', CoverPhotoId: 7, CreatedOn: '2026-11-05T09:00:00Z', Notes: 'From mum' },
    { Id: 11, Name: 'Pip', PlantTypeId: 40, LastWateredOn: '2026-12-20', NextWaterDate: '2026-12-27', WaterIntervalDays: 7, AIWaterDays: 9, WaterOverrideDays: 7, IsArchived: true, CreatedOn: '2026-11-06T09:00:00Z' },
  ],
  Photos: [{ Id: 7, PlantId: 10, TakenOn: '2026-11-05T09:00:00Z', Image: 'data:image/jpeg;base64,QUJD' }, { Id: 8, PlantId: 11, TakenOn: '2026-11-05T09:00:00Z' }],
  CareEvents: [{ Id: 1, PlantId: 10, Kind: 'Watered', EventDate: '2026-12-10' }, { Id: 2, PlantId: 10, Kind: 'PhotoAdded', EventDate: '2026-12-10' }, { Id: 3, PlantId: 99, Kind: 'Fed', EventDate: '2026-12-10' }],
  Holidays: [{ Id: 3, StartDate: '2027-01-01', EndDate: '2027-01-08', IsActive: true, PlantSitterName: 'Sam' }],
  HolidayAdvice: [{ HolidayPeriodId: 3, PlantId: 10, Advice: '• Fine' }],
  ...over,
});

test('plants, types, rooms, photos and history come over', () => {
  const d = parseImport(file(), NOW);
  const [al, pip] = d.plants;
  assert.equal(al.type_id, 'builtin:aloe');
  assert.equal(pip.type_id, key('type', 40));
  assert.deepEqual(d.types.map((t) => [t.name, t.source, t.needs_review]), [['Pilea', 'ai', 1]]);
  assert.deepEqual([al.size, al.position, al.near_heat, al.last_fed, al.room_id], ['xlarge', 'windowsill', 1, null, key('room', 5)]);
  assert.deepEqual([pip.ai_water_days, pip.archived, pip.cover_photo_id, pip.room_id], [7, 1, null, null]);
  assert.deepEqual(d.photos.map((p) => p.image), ['QUJD']);
  assert.equal(al.cover_photo_id, d.photos[0].row.id);
  assert.deepEqual(d.events.map((e) => e.kind).sort(), ['note', 'watered']);
  assert.equal(d.advice[0].holiday_id, d.holidays[0].id);
});

test('the next watering date stays the same', () => {
  const d = parseImport(file(), NOW);
  const next = d.plants.map((p) => schedule(p as never, { name: '', water_days: 16, feed_days: 45, feed_in_winter: 0 }, '2026-12-24', 'north').nextWater);
  assert.deepEqual(next, ['2026-12-30', '2026-12-27']);
});

test('ids are stable, unique and valid for the sync server', () => {
  const ids = (d = parseImport(file(), NOW)) => [...d.rooms, ...d.types, ...d.plants, ...d.photos.map((p) => p.row), ...d.events, ...d.holidays, ...d.advice].map((r) => r.id);
  assert.deepEqual(ids(), ids());
  assert.equal(new Set(ids()).size, ids().length);
  for (const id of ids()) assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('other files are refused', () => {
  assert.throws(() => parseImport('hello', NOW), /not a PlantPal export/);
  assert.throws(() => parseImport('null', NOW), /not a PlantPal export/);
  assert.throws(() => parseImport('{"a":1}', NOW), /not a PlantPal export/);
  assert.throws(() => parseImport(file({ Version: 2 }), NOW), /newer/);
});
