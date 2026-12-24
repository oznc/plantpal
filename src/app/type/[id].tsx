import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { pickedType } from '../../components/PlantForm';
import { Button, Card, Field, Label, Muted, Note, Screen, Select, ToggleRow, PAGE } from '../../components/ui';
import { Alert, toast } from '../../lib/dialog';
import { suggestType } from '../../lib/ai';
import { Sunlight, SUNLIGHT } from '../../lib/care';
import { useQuery } from '../../lib/events';
import { AI_MESSAGES } from '../../lib/gemini';
import { copyType, listTypes, nowIso, plantsPerType, save } from '../../lib/repo';
import { getSecret } from '../../lib/secrets';
import { useTheme } from '../../lib/theme';
import type { OwnType, PlantType } from '../../lib/types';

export default function TypeScreen() {
  const params = useLocalSearchParams<{ id: string; name?: string; scientific?: string; pick?: string }>();
  const { data, loading } = useQuery(async () => ({ type: (await listTypes()).find((t) => t.id === params.id) ?? null, used: (await plantsPerType())[params.id] ?? 0 }), [params.id], { type: null as PlantType | null, used: 0 });
  if (loading) return <Screen>{null}</Screen>;
  return <Form key={params.id} type={data.type} used={data.used} name={params.name} scientific={params.scientific} pick={params.pick === '1'} />;
}

function Form({ type, used, name, scientific, pick }: { type: PlantType | null; used: number; name?: string; scientific?: string; pick: boolean }) {
  const { colors } = useTheme();
  const builtin = type?.source === 'builtin';
  const [f, setF] = useState({
    name: type?.name ?? name ?? '', scientific_name: type?.scientific_name ?? scientific ?? '', water: String(type?.water_days ?? ''), feed: String(type?.feed_days ?? ''),
    winter: Boolean(type?.feed_in_winter), sunlight: type?.sunlight ?? null as Sunlight | null, care_tip: type?.care_tip ?? '',
  });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const [ai, setAi] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tried, setTried] = useState(false);

  const suggest = async () => {
    if (!f.name.trim()) return Alert.alert('Suggest with AI', 'Enter the name of the plant first.');
    setBusy(true);
    const r = await suggestType(f.name.trim(), f.scientific_name.trim());
    setBusy(false);
    if (!r.ok) return Alert.alert('Suggest with AI', AI_MESSAGES[r.reason]);
    const v = r.value;
    if (!v) return Alert.alert('Suggest with AI', "The AI doesn't recognise this plant. Check the name, or enter the values yourself.");
    set({ scientific_name: v.scientific_name || f.scientific_name, water: String(v.water_days), feed: String(v.feed_days), winter: Boolean(v.feed_in_winter), sunlight: v.sunlight ?? f.sunlight, care_tip: v.care_tip || f.care_tip });
    setAi(v.confidence);
  };
  // Coming from an identified plant that isn't in the list: fill in the values right away.
  const started = useRef(false);
  useEffect(() => {
    if (started.current || type || !name) return;
    started.current = true;
    void getSecret('gemini_key').then((k) => {
      if (k) void suggest();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const int = (v: string) => (/^\d+$/.test(v.trim()) ? Number(v) : 0);
  const bad = { name: !f.name.trim(), water: int(f.water) < 1 || int(f.water) > 45, feed: int(f.feed) < 7 || int(f.feed) > 120 };

  const submit = async () => {
    setTried(true);
    if (bad.name || bad.water || bad.feed || saving) return;
    setSaving(true);
    try {
      const saved = await save<OwnType>('plant_types', {
        id: type?.id, name: f.name.trim(), scientific_name: f.scientific_name.trim() || null, water_days: int(f.water), feed_days: int(f.feed), feed_in_winter: f.winter ? 1 : 0,
        sunlight: f.sunlight, care_tip: f.care_tip.trim() || null, needs_review: 0, ...(ai ? { source: 'ai', ai_confidence: ai } : type ? {} : { source: 'user' }),
      });
      if (pick) pickedType.id = saved.id;
      router.back();
    } catch (e) {
      console.warn('[save type]', e);
      Alert.alert("Couldn't save the plant type", 'Please try again.');
      setSaving(false);
    }
  };
  const remove = () => {
    if (used > 0) return Alert.alert("This type can't be deleted", `It is used by ${used} ${used === 1 ? 'plant' : 'plants'}. Give them another type first.`);
    Alert.alert(`Delete ${type!.name}?`, undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void save<OwnType>('plant_types', { id: type!.id, deleted_at: nowIso() }).then(() => router.back()) },
    ]);
  };
  const error = (show: boolean, text: string) => (tried && show ? <Text style={{ color: colors.danger, marginTop: 4 }}>{text}</Text> : null);

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ ...PAGE, padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
        {builtin && (
          <Note>
            <Muted>This is a built-in type, so you can't change it. Make your own copy to use other values. Your plants of this type move to the copy.</Muted>
            <Button small title="Make my own copy" icon="content-copy" onPress={() => void copyType(type!).then((id) => { toast('Copy made'); router.replace(`/type/${id}`); })} style={{ marginTop: 10, alignSelf: 'flex-start' }} />
          </Note>
        )}
        {type?.needs_review ? <Note>These values were suggested by AI. Check them and tap Save.</Note> : null}
        <View pointerEvents={builtin || busy || saving ? 'none' : 'auto'} style={{ opacity: busy || saving ? 0.6 : 1 }}>
          <Card>
            <Label>Name</Label>
            <Field value={f.name} onChangeText={(v) => set({ name: v })} maxLength={60} editable={!builtin} />
            {error(bad.name, 'Please enter a name.')}
            <Label>Scientific name (optional)</Label>
            <Field value={f.scientific_name} onChangeText={(v) => set({ scientific_name: v })} maxLength={150} autoCapitalize="sentences" editable={!builtin} />
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Label>Water every … days</Label>
                <Field value={f.water} onChangeText={(v) => set({ water: v })} keyboardType="number-pad" maxLength={2} editable={!builtin} />
                {error(bad.water, 'From 1 to 45.')}
              </View>
              <View style={{ flex: 1 }}>
                <Label>Feed every … days</Label>
                <Field value={f.feed} onChangeText={(v) => set({ feed: v })} keyboardType="number-pad" maxLength={3} editable={!builtin} />
                {error(bad.feed, 'From 7 to 120.')}
              </View>
            </View>
            <Muted style={{ marginTop: 6 }}>For a medium pot near a window in spring. PlantPal adjusts this to the pot, the place and the season.</Muted>
            <ToggleRow label="Feed in winter too" value={f.winter} onChange={(winter) => set({ winter })} />
            <Label>Sunlight need</Label>
            <Select value={f.sunlight} allowEmpty placeholder="Not set" title="Sunlight need" onChange={(v) => set({ sunlight: v as Sunlight | null })} options={Object.entries(SUNLIGHT).map(([value, label]) => ({ value, label }))} />
            <Label>Care tip</Label>
            <Field value={f.care_tip} onChangeText={(v) => set({ care_tip: v })} maxLength={300} multiline editable={!builtin} style={{ minHeight: 72, textAlignVertical: 'top' }} />
          </Card>
        </View>
        {!builtin && (
          <>
            <Button kind="secondary" icon="auto-fix" title={busy ? 'Thinking…' : 'Suggest with AI'} busy={busy} onPress={() => void suggest()} />
            {ai && <Muted style={{ textAlign: 'center' }}>Filled in by AI ({ai} confidence). Check the values before you save.</Muted>}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button kind="secondary" title="Cancel" onPress={() => router.back()} style={{ flex: 1 }} />
              <Button title="Save" busy={saving} disabled={busy} onPress={() => void submit()} style={{ flex: 1 }} />
            </View>
            {type && <Button small kind="danger" icon="trash-can-outline" title="Delete this type" onPress={remove} />}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}
