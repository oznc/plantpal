import React, { useEffect, useState } from 'react';
import { Image, ScrollView, Text, View } from 'react-native';
import { Body, Button, Card, Field, Label, Muted, Note, PAGE, Screen } from '../components/ui';
import { useAuth } from '../lib/auth';
import { countLocalPlants } from '../lib/repo';
import { openedFrom } from '../lib/supabase';
import { useTheme } from '../lib/theme';

type Form = 'sign-in' | 'register' | 'forgot';
const TEXT: Record<Form, { title: string; button: string }> = {
  'sign-in': { title: 'Sign in', button: 'Sign in' },
  register: { title: 'Create an account', button: 'Create account' },
  forgot: { title: 'Forgot your password?', button: 'Send me a link' },
};

export default function Login() {
  const { colors } = useTheme();
  const { signIn, signUp, sendReset } = useAuth();
  const [form, setForm] = useState<Form>('sign-in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(openedFrom.error ? 'This link has expired or was already used. Ask for a new one.' : null);
  const [info, setInfo] = useState<string | null>(null);
  const [plants, setPlants] = useState(0);
  useEffect(() => void countLocalPlants().then(setPlants, () => {}), []);

  const go = (f: Form) => {
    setForm(f);
    setError(null);
    setInfo(null);
  };
  const ready = /^\S+@\S+\.\S+$/.test(email.trim()) && (form === 'forgot' || password.length >= (form === 'register' ? 8 : 1));
  const submit = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      if (form === 'sign-in') await signIn(email, password);
      else if (form === 'forgot') {
        await sendReset(email);
        setInfo('If there is an account with this email, you get a link to choose a new password.');
      } else if ((await signUp(email, password)) === 'confirm-email') {
        go('sign-in');
        setPassword('');
        setInfo('Almost done: open the link in the email we sent you, then sign in here.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen>
      <ScrollView contentContainerStyle={{ ...PAGE, maxWidth: 460, flexGrow: 1, justifyContent: 'center', padding: 16, gap: 16 }} keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: 'center', gap: 8, paddingVertical: 12 }}>
          <Image source={require('../../assets/logo.png')} style={{ width: 72, height: 72, borderRadius: 18 }} accessibilityIgnoresInvertColors />
          <Text style={{ color: colors.text, fontSize: 26, fontWeight: '800' }}>PlantPal</Text>
          <Muted style={{ textAlign: 'center', fontSize: 15 }}>Know when each of your plants needs water.</Muted>
        </View>
        {plants > 0 && <Note>{`There ${plants === 1 ? 'is 1 plant' : `are ${plants} plants`} on this device. ${plants === 1 ? 'It moves' : 'They move'} to the account you sign in with or create here.`}</Note>}
        <Card>
          <Body style={{ fontWeight: '700', fontSize: 18 }}>{TEXT[form].title}</Body>
          {form === 'forgot' && <Muted style={{ marginTop: 4 }}>We email you a link to choose a new one.</Muted>}
          <Label>Email</Label>
          <Field value={email} onChangeText={setEmail} onSubmitEditing={() => void submit()} placeholder="you@example.com" accessibilityLabel="Email" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" />
          {form !== 'forgot' && (
            <>
              <Label>Password</Label>
              <Field value={password} onChangeText={setPassword} onSubmitEditing={() => void submit()} placeholder={form === 'register' ? 'At least 8 characters' : 'Your password'} accessibilityLabel="Password" secureTextEntry={!visible} autoCapitalize="none" autoCorrect={false} autoComplete={form === 'register' ? 'new-password' : 'current-password'} />
              <Button small kind="ghost" title={visible ? 'Hide password' : 'Show password'} onPress={() => setVisible(!visible)} style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} />
            </>
          )}
          {error && <Text accessibilityLiveRegion="polite" style={{ color: colors.danger, marginTop: 6 }}>{error}</Text>}
          {info && <Text accessibilityLiveRegion="polite" style={{ color: colors.success, marginTop: 6 }}>{info}</Text>}
          <Button title={TEXT[form].button} onPress={() => void submit()} busy={busy} disabled={!ready} style={{ marginTop: 12 }} />
          {form === 'sign-in' && <Button small kind="ghost" title="Forgot your password?" onPress={() => go('forgot')} style={{ marginTop: 6 }} />}
        </Card>
        {form === 'sign-in' ? <Button kind="secondary" title="Create a new account" onPress={() => go('register')} /> : <Button kind="secondary" title="I already have an account" onPress={() => go('sign-in')} />}
      </ScrollView>
    </Screen>
  );
}
