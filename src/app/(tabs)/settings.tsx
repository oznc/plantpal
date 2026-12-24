import { router } from 'expo-router';
import React, { useState } from 'react';
import { Linking, Platform, ScrollView, View } from 'react-native';
import { SyncChip } from '../../components/SyncChip';
import { Body, Button, Card, Field, Label, LinkRow, Muted, Screen, Segments, Select, Title, ToggleRow, TimeField, PAGE } from '../../components/ui';
import { Alert, toast } from '../../lib/dialog';
import { useAuth } from '../../lib/auth';
import { importPlants, pickImport } from '../../lib/import';
import { forgetModels } from '../../lib/gemini';
import { allowReminders } from '../../lib/reminders';
import { SecretName, setSecret, useHasSecret } from '../../lib/secrets';
import type { Settings } from '../../lib/settings';
import { useSync } from '../../lib/syncProvider';
import { useTheme } from '../../lib/theme';

const WEB = Platform.OS === 'web';

export default function SettingsScreen() {
  const { settings, update } = useTheme();
  const { mode, user, signOut } = useAuth();
  const { status, sync } = useSync();

  const setReminders = async (on: boolean) => {
    if (on && !(await allowReminders())) {
      Alert.alert('Notifications are blocked', 'Allow notifications for PlantPal in the phone settings to get reminders.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Open settings', onPress: () => void Linking.openSettings() }]);
      return;
    }
    update({ reminders: on });
  };
  const confirmSignOut = () =>
    Alert.alert('Sign out?', status.pending > 0
      ? `${status.pending} change(s) are not in your account yet. They stay on this device and are sent when you sign in here again.`
      : 'Your plants stay in your account. They are removed from this device and come back when you sign in again. Your AI and Pl@ntNet keys are removed too.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
    ]);

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ ...PAGE, padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
        <Card>
          <Title>Display</Title>
          <Select
            value={settings.theme}
            title="Theme"
            onChange={(v) => update({ theme: (v as Settings['theme']) ?? 'system' })}
            options={[{ value: 'system', label: WEB ? 'Theme: same as this device' : 'Theme: same as phone' }, { value: 'light', label: 'Theme: light' }, { value: 'dark', label: 'Theme: dark' }]}
          />
        </Card>

        <Card>
          <Title>Reminders</Title>
          {WEB && <Muted>Reminders come from the Android app: a browser can't remind you while this page is closed.</Muted>}
          {!WEB && <ToggleRow label="Watering reminders" hint="One notification on days when a plant needs water, also when PlantPal is closed." value={settings.reminders} onChange={(v) => void setReminders(v)} />}
          {!WEB && settings.reminders && (
            <>
              <Label>Time</Label>
              <TimeField value={settings.reminderTime} onChange={(reminderTime) => update({ reminderTime })} />
            </>
          )}
        </Card>

        <Card>
          <Title>Season</Title>
          <Segments value={settings.hemisphere} fill onChange={(hemisphere) => update({ hemisphere })} options={[{ value: 'north', label: 'Northern half' }, { value: 'south', label: 'Southern half' }]} />
          <Muted style={{ marginTop: 8 }}>The half of the world you live in, so care matches your season.</Muted>
        </Card>

        <Card style={{ paddingVertical: 8 }}>
          <LinkRow icon="floor-plan" label="Rooms" onPress={() => router.push('/rooms')} />
          <LinkRow icon="flower-tulip-outline" label="Plant types" onPress={() => router.push('/types')} />
        </Card>

        <Card>
          <Title>AI and plant recognition</Title>
          <Muted>Both work with your own free key. {WEB ? 'Keys are stored in this browser only and are never synced, so enter them on each device.' : 'Keys are stored encrypted on this phone and are never synced.'}</Muted>
          <KeyField name="gemini_key" label="Google Gemini: care suggestions and health check" url="https://aistudio.google.com/apikey" onSaved={forgetModels} />
          <KeyField name="plantnet_key" label="Pl@ntNet: identify a plant from a photo" url="https://my.plantnet.org/" />
          <ToggleRow label="Allow photo identification" hint="Photos are sent to Pl@ntNet only when you tap Identify plant." value={settings.photoConsent} onChange={(photoConsent) => update({ photoConsent })} />
          <Muted>Care suggestions send plant names, rooms and care dates to Google. The health check also sends the plant's photo.</Muted>
        </Card>

        <Card>
          <Title>Account and sync</Title>
          {mode === 'signed-in' ? (
            <>
              <Body>{user.email}</Body>
              <View style={{ marginTop: 8 }}><SyncChip /></View>
              {status.error && <Muted style={{ marginTop: 6 }}>Last error: {status.error}</Muted>}
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
                <Button small kind="secondary" title="Sync now" onPress={() => void sync()} style={{ flex: 1 }} />
                <Button small kind="danger" title="Sign out" onPress={confirmSignOut} style={{ flex: 1 }} />
              </View>
              <Button small kind="ghost" title="Change password" onPress={() => router.push('/password')} style={{ marginTop: 8 }} />
            </>
          ) : <Muted>Your plants are on this device only. This version has no sync server.</Muted>}
        </Card>
        <ImportCard />
        <Muted style={{ textAlign: 'center' }}>PlantPal 1.2</Muted>
      </ScrollView>
    </Screen>
  );
}

function ImportCard() {
  const { update } = useTheme();
  const [busy, setBusy] = useState(false);
  const failed = (e: unknown) => Alert.alert("The import didn't work", e instanceof Error ? e.message : 'Please try again.');
  const start = async () => {
    setBusy(true);
    try {
      const data = await pickImport();
      if (!data) return;
      const go = await new Promise<boolean>((resolve) =>
        Alert.alert(`Import ${data.plants.length} plant${data.plants.length === 1 ? '' : 's'}?`, `With ${data.photos.length} photo(s) and their history. Plants you already have stay. If you imported a plant before, the version in the file replaces it.`,
          [{ text: 'Cancel', style: 'cancel', onPress: () => resolve(false) }, { text: 'Import', onPress: () => resolve(true) }], { cancelable: true, onDismiss: () => resolve(false) }));
      if (!go) return;
      const skipped = await importPlants(data);
      update({ hemisphere: data.hemisphere });
      Alert.alert('Your plants are here', `${data.plants.length} plant(s) imported.${skipped > 0 ? ` ${skipped} photo(s) couldn't be read.` : ''}`);
    } catch (e) {
      failed(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <Title>Import from the old web app</Title>
      <Muted>In the old PlantPal web app, open Settings and download your plants. Then choose that file here.</Muted>
      <Button small kind="secondary" icon="file-import-outline" title="Choose file" busy={busy} onPress={() => void start()} style={{ marginTop: 12, alignSelf: 'flex-start' }} />
    </Card>
  );
}

function KeyField({ name, label, url, onSaved }: { name: SecretName; label: string; url: string; onSaved?: () => void }) {
  const has = useHasSecret(name);
  const [value, setValue] = useState('');
  const store = (v: string) => void setSecret(name, v).then(() => {
    setValue('');
    onSaved?.();
    toast(v ? 'Key saved' : 'Key removed');
  }, () => Alert.alert("Couldn't save the key", 'Please try again.'));
  return (
    <View>
      <Label>{label}</Label>
      {has ? (
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Body style={{ flex: 1 }}>Key saved ✓</Body>
          <Button small kind="ghost" title="Remove" accessibilityLabel={`Remove key: ${label}`} onPress={() => store('')} />
        </View>
      ) : (
        <>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Field value={value} onChangeText={setValue} placeholder="Paste your key" secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="off" style={{ flex: 1 }} />
            <Button small title="Save" disabled={!value.trim()} onPress={() => store(value)} />
          </View>
          <Button small kind="ghost" title="Get a free key" onPress={() => void Linking.openURL(url)} style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} />
        </>
      )}
    </View>
  );
}
