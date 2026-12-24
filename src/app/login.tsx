import { router } from 'expo-router';
import React, { useState } from 'react';
import { ScrollView, Text } from 'react-native';
import { Body, Button, Card, Field, Label, Muted, Screen } from '../components/ui';
import { useAuth } from '../lib/auth';
import { useTheme } from '../lib/theme';

export default function Login() {
  const { colors } = useTheme();
  const { signIn, signUp } = useAuth();
  const [isNew, setIsNew] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      if (isNew && (await signUp(email, password)) === 'confirm-email') {
        setInfo('Check your email to confirm your account, then sign in.');
        setIsNew(false);
      } else {
        if (!isNew) await signIn(email, password);
        router.back();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
        <Card>
          <Body style={{ fontWeight: '700', fontSize: 17 }}>{isNew ? 'Create an account' : 'Sign in'}</Body>
          <Muted style={{ marginTop: 4 }}>Needed once. The plants on this phone move to your account, and the app keeps working offline.</Muted>
          <Label>Email</Label>
          <Field value={email} onChangeText={setEmail} placeholder="you@example.com" autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
          <Label>Password</Label>
          <Field value={password} onChangeText={setPassword} placeholder={isNew ? 'At least 8 characters' : 'Password'} secureTextEntry autoCapitalize="none" autoComplete={isNew ? 'new-password' : 'password'} />
          {error && <Text style={{ color: colors.danger, marginTop: 10 }}>{error}</Text>}
          {info && <Text style={{ color: colors.success, marginTop: 10 }}>{info}</Text>}
          <Button title={isNew ? 'Create account' : 'Sign in'} onPress={() => void submit()} busy={busy} disabled={!email.trim() || password.length < (isNew ? 8 : 1)} style={{ marginTop: 16 }} />
          <Button kind="ghost" title={isNew ? 'I already have an account' : 'Create a new account'} onPress={() => { setIsNew(!isNew); setError(null); }} />
        </Card>
      </ScrollView>
    </Screen>
  );
}
