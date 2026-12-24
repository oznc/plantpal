import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, View } from 'react-native';
import { confirmCare, FeedTag, WaterTag } from '../../../components/plants';
import { Body, Button, Card, EmptyState, Field, Icon, IconName, Muted, Note, Screen, Segments, Select, Title, PAGE, usePageWidth } from '../../../components/ui';
import { Alert, toast } from '../../../lib/dialog';
import { checkHealth, refreshCare, saveHealth } from '../../../lib/ai';
import { POSITIONS, SIZES, SUNLIGHT } from '../../../lib/care';
import { dayOf, formatDay } from '../../../lib/dates';
import { useQuery } from '../../../lib/events';
import { AI_MESSAGES } from '../../../lib/gemini';
import { addPhoto, CAMERA, deletePhoto, photoUri, pickPhoto } from '../../../lib/photos';
import { deletePlant, getPlant, listEvents, listPhotos, logCare, save, savePlant } from '../../../lib/repo';
import { useTheme } from '../../../lib/theme';
import type { CareEvent, EventKind, Plant, PlantPhoto, PlantView } from '../../../lib/types';

const EVENTS: Record<EventKind, { label: string; icon: IconName }> = {
  watered: { label: 'Watered', icon: 'watering-can' }, fed: { label: 'Fed', icon: 'bottle-tonic-outline' }, repotted: { label: 'Repotted', icon: 'pot-mix-outline' },
  pruned: { label: 'Pruned', icon: 'content-cut' }, misted: { label: 'Misted', icon: 'spray' }, moist: { label: 'Soil still moist', icon: 'water-check-outline' }, note: { label: 'Note', icon: 'note-text-outline' },
};
const shortDay = (iso: string) => formatDay(dayOf(new Date(iso)));

export default function PlantDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: plant, loading } = useQuery(() => getPlant(id), [id], null as PlantView | null);
  if (!plant) return <Screen style={{ padding: 16 }}>{loading ? null : <EmptyState icon="sprout-outline" title="This plant is gone" text="It may have been deleted on another device." />}</Screen>;
  return <Detail plant={plant} />;
}

function Detail({ plant }: { plant: PlantView }) {
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);
  const cover = photoUri(plant.cover_photo_id);
  const { plan } = plant;

  const refresh = async () => {
    setBusy(true);
    const r = await refreshCare(plant.id);
    setBusy(false);
    if (!r.ok) Alert.alert('Care suggestions', AI_MESSAGES[r.reason]);
  };
  const more = () => Alert.alert(plant.name, undefined, [
    {
      text: 'Delete', style: 'destructive',
      onPress: () => Alert.alert(`Delete ${plant.name}?`, 'Its photos and history are deleted too. This cannot be undone.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => void deletePlant(plant.id).then(() => router.back()) },
      ]),
    },
    { text: plant.archived ? 'Take out of the archive' : 'Archive', onPress: () => void savePlant({ id: plant.id, archived: plant.archived ? 0 : 1 }) },
    { text: 'Cancel', style: 'cancel' },
  ], { cancelable: true });

  return (
    <Screen>
      <Stack.Screen
        options={{
          title: plant.name,
          headerRight: () => (
            <View style={{ flexDirection: 'row', gap: 18, marginRight: Platform.OS === 'web' ? 16 : 0 }}>
              <Pressable accessibilityRole="button" accessibilityLabel="Edit" hitSlop={10} onPress={() => router.push(`/plant/${plant.id}/edit`)}><Icon name="pencil-outline" size={24} color={colors.link} /></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="More" hitSlop={10} onPress={more}><Icon name="dots-vertical" size={24} color={colors.link} /></Pressable>
            </View>
          ),
        }}
      />
      <ScrollView contentContainerStyle={{ ...PAGE, padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
        {cover && <Image source={{ uri: cover }} style={{ width: '100%', height: 300, borderRadius: 16, backgroundColor: colors.cardAlt }} resizeMode="contain" />}
        <View>
          <Body style={{ fontWeight: '800', fontSize: 24 }}>{plant.name}</Body>
          <Muted style={{ fontSize: 15 }}>{plant.type.name}{plant.type.scientific_name && plant.type.scientific_name !== plant.type.name ? ` (${plant.type.scientific_name})` : ''}</Muted>
          <Muted>{[plant.room, POSITIONS[plant.position].label, `${SIZES[plant.size].label} pot`, plant.near_heat ? 'near a heater' : null].filter(Boolean).join(' · ')}</Muted>
          {plant.identified_as ? <Muted>Identified as {plant.identified_as} ({plant.identification_score}%)</Muted> : null}
          {plant.archived ? <Muted style={{ color: colors.accent, marginTop: 4 }}>In the archive: no reminders</Muted> : null}
        </View>

        {plant.type.needs_review ? (
          <Note>
            <Body style={{ fontSize: 14 }}>The care values of {plant.type.name} were suggested by AI and haven't been reviewed yet.</Body>
            <Button small kind="secondary" icon="pencil-outline" title="Review plant type" onPress={() => router.push(`/type/${plant.type.id}`)} style={{ marginTop: 10, alignSelf: 'flex-start' }} />
          </Note>
        ) : null}

        <Card>
          <Title>Care schedule</Title>
          <Row label="Next watering"><WaterTag plant={plant} /><Body style={{ fontWeight: '700' }}>{formatDay(plan.nextWater)}</Body></Row>
          <Row label="Next feeding"><FeedTag plant={plant} /><Body style={{ fontWeight: '700' }}>{plan.nextFeed ? formatDay(plan.nextFeed) : 'Not this season'}</Body></Row>
          {plant.type.sunlight ? <Row label="Sunlight need"><Body>{SUNLIGHT[plant.type.sunlight]}</Body></Row> : null}
          {!plant.care_suggestions && (
            <>
              <Muted style={{ marginTop: 8 }}>{plan.explanation}</Muted>
              {plant.type.care_tip ? <Muted style={{ marginTop: 6 }}>Tip: {plant.type.care_tip}</Muted> : null}
            </>
          )}
        </Card>

        <Card>
          <Title>Care suggestions</Title>
          {plant.care_suggestions ? <Note>{plant.care_suggestions}</Note> : <Muted>Ask AI for tips that fit this plant, its place and the season.</Muted>}
          {plant.care_suggestions_at ? (
            <Muted style={{ marginTop: 8 }}>
              {[plant.ai_water_days ? `Water every ${plant.ai_water_days} days` : null, plant.ai_feed_days ? `feed every ${plant.ai_feed_days} days` : null, `written on ${shortDay(plant.care_suggestions_at)}`].filter(Boolean).join(', ')}
            </Muted>
          ) : null}
          <Button small kind="secondary" icon="auto-fix" title={busy ? 'Thinking…' : plant.care_suggestions ? 'Refresh' : 'Suggest care with AI'} busy={busy} onPress={() => void refresh()} style={{ marginTop: 12, alignSelf: 'flex-start' }} />
        </Card>

        <Health plant={plant} />

        <View style={{ gap: 8 }}>
          <Button icon="watering-can" title="Set as watered today" onPress={() => confirmCare(plant, 'watered')} />
          {plant.needs_soil_check ? <Button kind="secondary" icon="water-check-outline" title="Soil is still moist" onPress={() => confirmCare(plant, 'moist')} /> : null}
          <Button kind="secondary" icon="bottle-tonic-outline" title="Set as fed today" onPress={() => confirmCare(plant, 'fed')} />
        </View>

        <Tabs plant={plant} />
      </ScrollView>
    </Screen>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingVertical: 6 }}>
      <Muted style={{ flexGrow: 1, fontSize: 15 }}>{label}</Muted>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>{children}</View>
    </View>
  );
}

function Health({ plant }: { plant: PlantView }) {
  const saved = plant.health_notes ?? '';
  const [text, setText] = useState(saved);
  const [busy, setBusy] = useState(false);
  useEffect(() => setText(saved), [saved]);

  const check = async () => {
    const photo = photoUri(plant.cover_photo_id);
    if (!photo) return Alert.alert('Plant health', 'Add a photo of your plant first, or write your own notes.');
    setBusy(true);
    const r = await checkHealth(plant, photo);
    setBusy(false);
    if (!r.ok) return Alert.alert('Plant health', `${AI_MESSAGES[r.reason]} You can always write your own notes.`);
    setText(r.value);
    await saveHealth(plant.id, r.value, true);
    toast('Health check done');
  };
  const ask = () => {
    const own = text.trim() && (text !== saved || !plant.health_from_ai);
    if (!own) return void check();
    Alert.alert('Replace your notes with the AI result?', undefined, [{ text: 'Cancel', style: 'cancel' }, { text: 'Replace', onPress: () => void check() }]);
  };
  return (
    <Card>
      <Title>Plant health</Title>
      <Field multiline value={text} onChangeText={setText} maxLength={2000} placeholder="No health notes yet. Run the AI check or write your own notes." style={{ minHeight: 96, textAlignVertical: 'top', fontSize: 15, lineHeight: 21 }} />
      {plant.health_notes_at ? <Muted style={{ marginTop: 6 }}>{plant.health_from_ai ? 'AI check on' : 'Edited on'} {shortDay(plant.health_notes_at)}</Muted> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
        <Button small kind="secondary" icon="heart-pulse" title={busy ? 'Checking the photo…' : 'Check health with AI'} busy={busy} onPress={ask} />
        <Button small title="Save notes" disabled={text === saved} onPress={() => void saveHealth(plant.id, text, false)} />
      </View>
    </Card>
  );
}

function Tabs({ plant }: { plant: PlantView }) {
  const { colors } = useTheme();
  const width = usePageWidth();
  const [tab, setTab] = useState<'history' | 'photos'>('history');
  const [note, setNote] = useState('');
  const [kind, setKind] = useState<EventKind | null>(null);
  const { data: events } = useQuery(() => listEvents(plant.id), [plant.id], [] as CareEvent[]);
  const { data: photos } = useQuery(() => listPhotos(plant.id), [plant.id], [] as PlantPhoto[]);
  const columns = Math.max(2, Math.floor((width - 32) / 220));
  const tile = Math.floor((width - 32 - (columns - 1) * 12) / columns);

  const add = async (from: 'camera' | 'library') => {
    try {
      const uri = await pickPhoto(from);
      if (uri) await addPhoto(plant.id, uri, false);
    } catch (e) {
      Alert.alert("Couldn't add this photo", e instanceof Error ? e.message : undefined);
    }
  };
  const photoMenu = (p: PlantPhoto) => Alert.alert(shortDay(p.taken_at), undefined, [
    { text: 'Delete', style: 'destructive', onPress: () => void deletePhoto(p, plant.cover_photo_id) },
    { text: 'Set as cover', onPress: () => void save<Plant>('plants', { id: plant.id, cover_photo_id: p.id }) },
    { text: 'Cancel', style: 'cancel' },
  ], { cancelable: true });

  return (
    <View style={{ gap: 12, marginTop: 4 }}>
      <View style={{ alignSelf: 'flex-start' }}>
        <Segments value={tab} onChange={setTab} options={[{ value: 'history', label: 'History' }, { value: 'photos', label: `Photos (${photos.length})` }]} />
      </View>
      {tab === 'history' ? (
        <>
          <Card>
            <Select value={kind} placeholder="Log other care…" onChange={(v) => setKind(v as EventKind | null)} options={(['repotted', 'pruned', 'misted', 'note'] as const).map((v) => ({ value: v, label: EVENTS[v].label }))} />
            {kind && (
              <>
                <Field value={note} onChangeText={setNote} placeholder={kind === 'note' ? 'Your note' : 'Note (optional)'} maxLength={500} multiline style={{ marginTop: 8 }} />
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                  <Button small kind="secondary" title="Cancel" onPress={() => { setKind(null); setNote(''); }} style={{ flex: 1 }} />
                  <Button small title="Add" disabled={kind === 'note' && !note.trim()} onPress={() => void logCare(plant.id, kind, { notes: note }).then(() => { setKind(null); setNote(''); })} style={{ flex: 1 }} />
                </View>
              </>
            )}
          </Card>
          {events.length === 0 && <Muted>Nothing logged yet.</Muted>}
          {events.map((e) => (
            <View key={e.id} style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
              <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.cardAlt, alignItems: 'center', justifyContent: 'center' }}><Icon name={EVENTS[e.kind].icon} size={18} color={colors.accent} /></View>
              <View style={{ flex: 1 }}>
                <Body style={{ fontWeight: '600' }}>{EVENTS[e.kind].label}</Body>
                {e.notes ? <Body style={{ fontSize: 14 }}>{e.notes}</Body> : null}
                <Muted>{formatDay(e.event_date)}</Muted>
              </View>
            </View>
          ))}
        </>
      ) : (
        <>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {CAMERA && <Button small kind="secondary" icon="camera-outline" title="Take photo" onPress={() => void add('camera')} style={{ flex: 1 }} />}
            <Button small kind="secondary" icon="image-outline" title="Choose photo" onPress={() => void add('library')} style={{ flex: 1 }} />
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {photos.map((p) => (
              <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={`Photo of ${shortDay(p.taken_at)}`} onPress={() => photoMenu(p)} style={{ width: tile }}>
                <Image source={{ uri: photoUri(p.id)! }} style={{ width: tile, height: tile, borderRadius: 12, borderWidth: p.id === plant.cover_photo_id ? 3 : 0, borderColor: colors.primary, backgroundColor: colors.cardAlt }} />
                <Muted style={{ marginTop: 4 }}>{shortDay(p.taken_at)}{p.id === plant.cover_photo_id ? ' · cover' : ''}</Muted>
              </Pressable>
            ))}
          </View>
        </>
      )}
    </View>
  );
}
