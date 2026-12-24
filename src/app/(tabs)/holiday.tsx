import { router } from 'expo-router';
import { useIsFocused } from 'expo-router/react-navigation';
import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { PlantPhoto } from '../../components/plants';
import { Body, Button, Card, DayField, Field, Label, Muted, Note, Screen, Title, ToggleRow, PAGE } from '../../components/ui';
import { Alert, sharePlan } from '../../lib/dialog';
import { useHolidayAdvice } from '../../lib/ai';
import { days, holidayNumbers, isAway } from '../../lib/care';
import { addDays, daysBetween, formatDay, today } from '../../lib/dates';
import { useQuery } from '../../lib/events';
import { AI_MESSAGES } from '../../lib/gemini';
import { cancelHoliday, currentHoliday, deletePastHoliday, endHoliday, listAdvice, listPlants, pastHolidays, save, saveHoliday } from '../../lib/repo';
import { useTheme } from '../../lib/theme';
import type { Holiday, PlantView } from '../../lib/types';

type Data = { holiday: Holiday | null; plants: PlantView[]; advice: Record<string, string>; past: Holiday[] };

async function load(): Promise<Data> {
  const holiday = await currentHoliday();
  const [plants, past, advice] = await Promise.all([listPlants(), pastHolidays(), holiday ? listAdvice(holiday.id) : []]);
  return { holiday, plants, past, advice: Object.fromEntries(advice.map((a) => [a.plant_id, a.advice])) };
}

export default function HolidayScreen() {
  const { data, loading } = useQuery(load, [], { holiday: null, plants: [], advice: {}, past: [] } as Data);
  const [editing, setEditing] = useState(false);
  if (loading) return <Screen>{null}</Screen>;
  const { holiday, past } = data;
  return (
    <Screen>
      <ScrollView contentContainerStyle={{ ...PAGE, padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
        {!holiday || editing ? <Plan holiday={holiday} onDone={() => setEditing(false)} /> : <Details data={data} holiday={holiday} onEdit={() => setEditing(true)} />}
        {past.length > 0 && !editing && (
          <Card>
            <Title>Past holidays</Title>
            {past.map((h) => (
              <View key={h.id} style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Body style={{ flex: 1 }}>{formatDay(h.start_date)} – {formatDay(h.end_date)}</Body>
                <Button small kind="ghost" icon="trash-can-outline" title="" accessibilityLabel="Delete this holiday" onPress={() => Alert.alert('Delete this holiday?', undefined, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => void deletePastHoliday(h.id) }])} />
              </View>
            ))}
          </Card>
        )}
      </ScrollView>
    </Screen>
  );
}

function Plan({ holiday, onDone }: { holiday: Holiday | null; onDone: () => void }) {
  const [f, setF] = useState({ start_date: holiday?.start_date ?? addDays(today(), 7), end_date: holiday?.end_date ?? addDays(today(), 14), sitter_name: holiday?.sitter_name ?? '', notes: holiday?.notes ?? '' });
  const submit = async () => {
    try {
      await saveHoliday({ id: holiday?.id, start_date: f.start_date, end_date: f.end_date, sitter_name: f.sitter_name.trim() || null, notes: f.notes.trim() || null });
      onDone();
    } catch (e) {
      Alert.alert('Check the dates', e instanceof Error ? e.message : undefined);
    }
  };
  return (
    <Card>
      <Title>{holiday ? 'Edit holiday' : 'Plan a holiday'}</Title>
      {!holiday && <Muted>PlantPal pauses reminders while you're away and shows what each plant needs before you leave.</Muted>}
      <Label>First day away</Label>
      <DayField value={f.start_date} onChange={(v) => setF({ ...f, start_date: v, end_date: f.end_date < v ? v : f.end_date })} />
      <Label>Last day away</Label>
      <DayField value={f.end_date} onChange={(end_date) => setF({ ...f, end_date })} min={f.start_date} />
      <Label>Plant sitter (optional)</Label>
      <Field value={f.sitter_name} onChangeText={(sitter_name) => setF({ ...f, sitter_name })} placeholder="Name" maxLength={60} />
      <Label>Notes (optional)</Label>
      <Field value={f.notes} onChangeText={(notes) => setF({ ...f, notes })} multiline maxLength={500} />
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
        {holiday && <Button kind="secondary" title="Back" onPress={onDone} style={{ flex: 1 }} />}
        <Button title={holiday ? 'Save' : 'Plan my holiday'} onPress={() => void submit()} style={{ flex: 1 }} />
      </View>
    </Card>
  );
}

function Details({ data, holiday, onEdit }: { data: Data; holiday: Holiday; onEdit: () => void }) {
  const { colors } = useTheme();
  const focused = useIsFocused();
  const away = isAway(holiday, today());
  const { running, problem, retry } = useHolidayAdvice(focused);
  const plants = data.plants.map((p) => ({ p, n: holidayNumbers(holiday.start_date, holiday.end_date, p.plan.waterDays), advice: data.advice[p.id] }));
  const groups = [
    { title: 'At risk', hint: "These can't wait until you're back.", items: plants.filter((x) => x.n.atRisk) },
    { title: 'Safe', hint: 'Fine until you return, if you water them before you go.', items: plants.filter((x) => !x.n.atRisk) },
  ].filter((g) => g.items.length > 0);
  const needsKey = problem === 'no-key' || problem === 'bad-key';
  const ready = plants.filter((x) => x.advice).length;
  const length = daysBetween(holiday.start_date, holiday.end_date) + 1;

  const share = () => {
    const lines = plants.map(({ p, n, advice }) => [
      `🪴 ${p.name}${p.room ? ` (${p.room})` : ''}`,
      n.waterings.length > 0 ? `Water on: ${n.waterings.map((d) => formatDay(d, true)).join(', ')}` : 'No water needed while I am away.',
      advice ?? '',
    ].filter(Boolean).join('\n'));
    void sharePlan('Plant care plan', `${holiday.sitter_name ? `Hi ${holiday.sitter_name}, h` : 'H'}ere is the care plan for my plants from ${formatDay(holiday.start_date)} to ${formatDay(holiday.end_date)}.\n\n${lines.join('\n\n')}${holiday.notes ? `\n\n${holiday.notes}` : ''}`);
  };

  return (
    <>
      {away && (
        <Note>
          <Body style={{ fontWeight: '700' }}>You're away until {formatDay(holiday.end_date)}</Body>
          <Muted>Reminders are paused.</Muted>
          <Button small title="I'm back early" onPress={() => Alert.alert('End your holiday today?', 'Plants that needed water while you were away will ask for a soil check.', [{ text: 'Cancel', style: 'cancel' }, { text: "I'm back", onPress: () => void endHoliday(holiday) }])} style={{ marginTop: 10, alignSelf: 'flex-start' }} />
        </Note>
      )}
      <Card>
        <Title>{away ? 'Current holiday' : 'Upcoming holiday'}</Title>
        <Body>{formatDay(holiday.start_date)} – {formatDay(holiday.end_date)} ({days(length)})</Body>
        {holiday.sitter_name ? <Muted style={{ marginTop: 4 }}>Plant sitter: {holiday.sitter_name}</Muted> : null}
        {holiday.notes ? <Muted style={{ marginTop: 4 }}>{holiday.notes}</Muted> : null}
        {!away && <ToggleRow label="All plants watered" hint="Water every plant well just before you leave." value={Boolean(holiday.prep_done)} onChange={(v) => void save<Holiday>('holidays', { id: holiday.id, prep_done: v ? 1 : 0 })} />}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
          <Button small icon="share-variant-outline" title="Share plan" disabled={plants.length === 0} onPress={share} />
          <Button small kind="secondary" title="Edit" onPress={onEdit} />
          {!away && <Button small kind="danger" title="Cancel holiday" onPress={() => Alert.alert('Cancel this holiday?', undefined, [{ text: 'Keep it', style: 'cancel' }, { text: 'Cancel holiday', style: 'destructive', onPress: () => void cancelHoliday(holiday.id) }])} />}
        </View>
      </Card>
      {ready < plants.length && (running || problem) && (
        <Note tone="plain">
          <Muted>
            {problem && problem !== 'busy' ? AI_MESSAGES[problem] : `Preparing AI suggestions: ${ready} of ${plants.length} plants ready.${problem === 'busy' ? ' The AI needs a short break and then goes on.' : ''}`}
          </Muted>
          {problem && !running && (
            <Button small kind="ghost" title={needsKey ? 'Open settings' : 'Try again'} onPress={needsKey ? () => router.navigate('/settings') : retry} style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} />
          )}
        </Note>
      )}
      {groups.map((g) => (
        <View key={g.title} style={{ gap: 10 }}>
          <View>
            <Title style={{ marginBottom: 0, color: g.title === 'At risk' ? colors.danger : colors.text }}>{g.title}</Title>
            <Muted>{g.hint}</Muted>
          </View>
          {g.items.map(({ p, advice }) => <HolidayPlant key={p.id} plant={p} advice={advice} />)}
        </View>
      ))}
      {plants.length === 0 && <Muted>You don't have any plants yet.</Muted>}
    </>
  );
}

function HolidayPlant({ plant, advice }: { plant: PlantView; advice?: string }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <Card style={{ padding: 12, gap: 10 }}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <PlantPhoto id={plant.cover_photo_id} size={48} />
        <View style={{ flex: 1 }}>
          <Body style={{ fontWeight: '700' }}>{plant.name}</Body>
          <Muted>{[plant.room, `Water every ${days(plant.plan.waterDays)}`].filter(Boolean).join(' · ')}</Muted>
        </View>
      </View>
      {advice ? (
        <Note>
          <Muted style={{ fontWeight: '700', color: colors.accent, marginBottom: 4 }}>For this holiday</Muted>
          <Body style={{ fontSize: 14, lineHeight: 21 }}>{advice}</Body>
        </Note>
      ) : null}
      {plant.care_suggestions ? (
        <>
          <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setOpen(!open)}><Muted style={{ color: colors.link, fontWeight: '700' }}>{open ? 'Hide regular care' : 'Show regular care'}</Muted></Pressable>
          {open && <Note tone="plain">{plant.care_suggestions}</Note>}
        </>
      ) : null}
    </Card>
  );
}
