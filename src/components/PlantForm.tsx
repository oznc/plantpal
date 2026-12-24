import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import { Alert } from '../lib/dialog';
import { matchType, Position, POSITIONS, Size, SIZES } from '../lib/care';
import { refreshCare } from '../lib/ai';
import { today } from '../lib/dates';
import { useQuery } from '../lib/events';
import { AI_MESSAGES } from '../lib/gemini';
import { addPhoto, CAMERA, photoUri, pickPhoto } from '../lib/photos';
import { identifyPlant, PlantMatch } from '../lib/plantnet';
import { addRoom, listRooms, listTypes, savePlant } from '../lib/repo';
import { getSecret } from '../lib/secrets';
import { useTheme } from '../lib/theme';
import type { Plant, PlantType, Room } from '../lib/types';
import { Body, Button, Card, DayField, Field, Label, Muted, Note, Screen, Select, ToggleRow, PAGE } from './ui';

const NEW_ROOM = 'new-room';
const NOT_LISTED = 'not-listed';

/** The type screen leaves the id of a type it just made here, so this form can select it. */
export const pickedType: { id: string | null } = { id: null };

export function PlantForm({ plant }: { plant?: Plant }) {
  const { colors, settings, update } = useTheme();
  const { data: types } = useQuery(listTypes, [], [] as PlantType[]);
  const { data: rooms } = useQuery(listRooms, [], [] as Room[]);
  const [form, setForm] = useState({
    name: plant?.name ?? '', type_id: plant?.type_id ?? null as string | null, size: plant?.size ?? 'medium' as Size, room_id: plant?.room_id ?? null as string | null,
    position: plant?.position ?? 'near_window' as Position, near_heat: Boolean(plant?.near_heat), last_watered: plant?.last_watered ?? today(), last_fed: plant?.last_fed ?? null as string | null,
  });
  const set = (p: Partial<typeof form>) => setForm((f) => ({ ...f, ...p }));
  const [photo, setPhoto] = useState<string | null>(null);
  const [roomName, setRoomName] = useState<string | null>(null);
  const [match, setMatch] = useState<PlantMatch | null>(null);
  const [matches, setMatches] = useState<PlantMatch[] | null>(null);
  const [identifying, setIdentifying] = useState(false);
  const [saving, setSaving] = useState<'no' | 'plain' | 'ai'>('no');
  const [tried, setTried] = useState(false);
  const preview = photo ?? photoUri(plant?.cover_photo_id ?? null);

  useFocusEffect(useCallback(() => {
    if (pickedType.id) {
      const id = pickedType.id;
      pickedType.id = null;
      setForm((f) => ({ ...f, type_id: id }));
    }
  }, []));

  const choosePhoto = async (from: 'camera' | 'library') => {
    try {
      const uri = await pickPhoto(from);
      if (uri) {
        setPhoto(uri);
        setMatches(null);
      }
    } catch (e) {
      Alert.alert("Couldn't use this photo", e instanceof Error ? e.message : undefined);
    }
  };

  const identify = async () => {
    if (!preview) return;
    setIdentifying(true);
    const r = await identifyPlant(preview);
    setIdentifying(false);
    if (r.ok) setMatches(r.matches);
    else Alert.alert('Identify plant', r.message);
  };
  const askIdentify = () => {
    if (settings.photoConsent) return void identify();
    Alert.alert('Send this photo to Pl@ntNet?', 'Pl@ntNet is a free service that recognises plants. A photo is only sent when you tap Identify plant.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Allow', onPress: () => { update({ photoConsent: true }); void identify(); } },
    ]);
  };

  const useMatch = (m: PlantMatch) => {
    setMatch(m);
    setMatches(null);
    if (!form.name.trim()) set({ name: (m.common ?? m.scientific).slice(0, 60) });
    const known = matchType(types, m.scientific, m.common);
    if (known) set({ type_id: known.id });
    else router.push({ pathname: '/type/[id]', params: { id: 'new', name: m.common ?? m.scientific, scientific: m.scientific, pick: '1' } });
  };

  const missing = { name: !form.name.trim(), type: !form.type_id, room: roomName !== null && !roomName.trim() };

  const submit = async () => {
    setTried(true);
    if (missing.name || missing.type || missing.room || saving !== 'no') return;
    const withAI = !plant && Boolean(await getSecret('gemini_key'));
    setSaving(withAI ? 'ai' : 'plain');
    try {
      const room_id = roomName !== null ? (await addRoom(roomName)).id : form.room_id;
      const saved = await savePlant({
        ...form, id: plant?.id, name: form.name.trim(), type_id: form.type_id!, room_id, near_heat: form.near_heat ? 1 : 0,
        ...(match ? { identified_as: match.scientific, identification_score: match.score } : {}),
      });
      if (photo) await addPhoto(saved.id, photo, true);
      const r = withAI ? await refreshCare(saved.id) : null;
      if (plant) router.back();
      else router.replace(`/plant/${saved.id}`);
      if (r && !r.ok) Alert.alert('Your plant is saved', `There are no care suggestions yet. ${AI_MESSAGES[r.reason]}`);
    } catch (e) {
      console.warn('[save plant]', e);
      Alert.alert("Couldn't save the plant", 'Please try again.');
      setSaving('no');
    }
  };

  const problem = (show: boolean, text: string) => (tried && show ? <Text style={{ color: colors.danger, marginTop: 4 }}>{text}</Text> : null);

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ ...PAGE, padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
        <View pointerEvents={saving === 'no' ? 'auto' : 'none'} style={{ gap: 12, opacity: saving === 'no' ? 1 : 0.6 }}>
          <Card>
            {preview && <Image source={{ uri: preview }} style={{ width: '100%', height: 240, borderRadius: 12, marginBottom: 12, backgroundColor: colors.cardAlt }} resizeMode="contain" />}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {CAMERA && <Button small kind="secondary" icon="camera-outline" title="Take photo" onPress={() => void choosePhoto('camera')} style={{ flex: 1 }} />}
              <Button small kind="secondary" icon="image-outline" title="Choose photo" onPress={() => void choosePhoto('library')} style={{ flex: 1 }} />
            </View>
            <Button small kind="ghost" icon="magnify" title="Identify plant" onPress={askIdentify} busy={identifying} disabled={!preview} style={{ marginTop: 6 }} />
            {matches && (
              <View style={{ gap: 8, marginTop: 8 }}>
                {matches[0].score < 30 && <Note>Not sure about this one. Please check before you choose.</Note>}
                {matches.map((m) => (
                  <Pressable key={m.scientific} accessibilityRole="button" onPress={() => useMatch(m)} style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12 }}>
                    <Body style={{ fontWeight: '700' }}>{m.common ?? m.scientific}</Body>
                    <Muted>{m.scientific} · {m.score}% sure{matchType(types, m.scientific, m.common) ? ' · in your list' : ''}</Muted>
                    <View style={{ height: 5, borderRadius: 3, backgroundColor: colors.border, marginTop: 8 }}>
                      <View style={{ height: 5, borderRadius: 3, backgroundColor: colors.primary, width: `${m.score}%` }} />
                    </View>
                  </Pressable>
                ))}
                <Button small kind="ghost" title="None of these" onPress={() => setMatches(null)} />
              </View>
            )}
          </Card>

          <Card>
            <Label>Name</Label>
            <Field value={form.name} onChangeText={(name) => set({ name })} placeholder="For example Monty" maxLength={60} />
            {problem(missing.name, 'Please give your plant a name.')}
            <Label>Plant type</Label>
            <Select
              searchable
              value={form.type_id}
              title="Plant type"
              onChange={(v) => {
                if (v === NOT_LISTED) router.push({ pathname: '/type/[id]', params: { id: 'new', pick: '1' } });
                else set({ type_id: v });
              }}
              options={[...types.map((t) => ({ value: t.id, label: t.name, hint: t.source === 'builtin' ? undefined : 'Yours' })), { value: NOT_LISTED, label: "My plant isn't listed…", always: true }]}
            />
            {problem(missing.type, 'Please choose a plant type.')}
            <Label>Pot size</Label>
            <Select value={form.size} title="Pot size" onChange={(v) => v && set({ size: v as Size })} options={Object.entries(SIZES).map(([value, s]) => ({ value, label: s.label, hint: s.hint }))} />
          </Card>

          <Card>
            <Label>Room</Label>
            {roomName === null ? (
              <Select value={form.room_id} title="Room" allowEmpty placeholder="Choose a room" onChange={(v) => (v === NEW_ROOM ? setRoomName('') : set({ room_id: v }))}
                options={[...rooms.map((r) => ({ value: r.id, label: r.name })), { value: NEW_ROOM, label: '＋ Add a room' }]} />
            ) : (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Field value={roomName} onChangeText={setRoomName} placeholder="Name of the new room" autoFocus maxLength={50} style={{ flex: 1 }} />
                <Button small kind="secondary" icon="close" title="" accessibilityLabel="Choose an existing room" onPress={() => setRoomName(null)} />
              </View>
            )}
            {problem(missing.room, 'Please enter a name for the room.')}
            <Label>Position in the room</Label>
            <Select value={form.position} title="Position in the room" onChange={(v) => v && set({ position: v as Position })} options={Object.entries(POSITIONS).map(([value, p]) => ({ value, label: p.label, hint: p.hint }))} />
            <View style={{ marginTop: 6 }}>
              <ToggleRow label="Near a heat source" hint="A radiator, heater or fireplace. The soil dries faster in autumn and winter." value={form.near_heat} onChange={(near_heat) => set({ near_heat })} />
            </View>
          </Card>

          <Card>
            <Label>Last watered</Label>
            <DayField value={form.last_watered} onChange={(last_watered) => set({ last_watered })} max={today()} />
            <Label>Last fed (optional)</Label>
            <DayField value={form.last_fed} onChange={(last_fed) => set({ last_fed })} placeholder="Not known" max={today()} />
          </Card>
        </View>

        {saving === 'ai' && <Note>Saving your plant and fetching AI care suggestions. This can take a few seconds…</Note>}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button kind="secondary" title="Cancel" onPress={() => router.back()} disabled={saving !== 'no'} style={{ flex: 1 }} />
          <Button title={saving === 'no' ? 'Save' : 'Saving…'} busy={saving !== 'no'} onPress={() => void submit()} style={{ flex: 1 }} />
        </View>
      </ScrollView>
    </Screen>
  );
}
