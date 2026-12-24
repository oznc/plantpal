import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ScrollView, Text } from 'react-native';
import { Body, Button, Card, Field, Label, Muted, PAGE, Screen } from '../components/ui';
import { useAuth } from '../lib/auth';
import { toast } from '../lib/dialog';
import { useTheme } from '../lib/theme';

/** Opened from Settings, or by the link in a "forgot password" email. */
export default function NewPassword() {
  const { colors } = useTheme();
  const { user, recovering, setPassword } = useAuth();
  const [byLink] = useState(recovering);
  useEffect(() => {
    if (byLink && !recovering) router.replace('/');
  }, [byLink, recovering]);
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    if (first !== second) return setError("The two passwords aren't the same.");
    setBusy(true);
    setError(null);
    try {
      await setPassword(first);
      toast('Password changed');
      if (!byLink) router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen>
      <ScrollView contentContainerStyle={{ ...PAGE, maxWidth: 460, padding: 16 }} keyboardShouldPersistTaps="handled">
        <Card>
          <Body style={{ fontWeight: '700', fontSize: 18 }}>Choose a new password</Body>
          <Muted style={{ marginTop: 4 }}>For {user.email}</Muted>
          <Label>New password</Label>
          <Field value={first} onChangeText={setFirst} placeholder="At least 8 characters" accessibilityLabel="New password" secureTextEntry autoCapitalize="none" autoComplete="new-password" />
          <Label>Repeat the new password</Label>
          <Field value={second} onChangeText={setSecond} accessibilityLabel="Repeat the new password" secureTextEntry autoCapitalize="none" autoComplete="new-password" />
          {error && <Text style={{ color: colors.danger, marginTop: 8 }}>{error}</Text>}
          <Button title="Save" onPress={() => void submit()} busy={busy} disabled={first.length < 8 || !second} style={{ marginTop: 16 }} />
        </Card>
      </ScrollView>
    </Screen>
  );
}
