import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Body, Muted, Screen } from '../components/ui';
import { AuthProvider, useAuth } from '../lib/auth';
import { getDb } from '../lib/db';
import { SyncProvider } from '../lib/syncProvider';
import { ThemeProvider, useTheme } from '../lib/theme';
import { useUpkeep } from '../lib/useUpkeep';

function Navigator() {
  const { colors } = useTheme();
  const { mode } = useAuth();
  const insets = useSafeAreaInsets();
  useUpkeep();
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(colors.bg);
  }, [colors.bg]);
  if (mode === 'loading') {
    return (
      <Screen style={{ alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.link} />
      </Screen>
    );
  }
  return (
    <>
      <StatusBar style={colors.dark ? 'light' : 'dark'} />
      {/* The app draws edge-to-edge, so Android doesn't shrink the window for the keyboard: shrink it here. */}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.bg }}>
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.card },
            headerTintColor: colors.link,
            headerTitleStyle: { color: colors.text, fontWeight: '700' },
            contentStyle: { backgroundColor: colors.bg, paddingBottom: insets.bottom },
            headerShadowVisible: false,
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'PlantPal', contentStyle: { backgroundColor: colors.bg } }} />
          <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
          <Stack.Screen name="plant/new" options={{ title: 'New plant' }} />
          <Stack.Screen name="plant/[id]/index" options={{ title: '' }} />
          <Stack.Screen name="plant/[id]/edit" options={{ title: 'Edit plant' }} />
          <Stack.Screen name="rooms" options={{ title: 'Rooms' }} />
          <Stack.Screen name="types" options={{ title: 'Plant types' }} />
          <Stack.Screen name="type/[id]" options={{ title: 'Plant type' }} />
          <Stack.Screen name="login" options={{ title: 'Account' }} />
        </Stack>
      </KeyboardAvoidingView>
    </>
  );
}

export default function RootLayout() {
  const [state, setState] = useState<'opening' | 'ready' | 'failed'>('opening');
  useEffect(() => {
    getDb().then(() => setState('ready'), (e) => {
      console.error('[db]', e);
      setState('failed');
    });
  }, []);
  if (state === 'opening') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator />
      </View>
    );
  }
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        {state === 'failed' ? (
          <Screen style={{ justifyContent: 'center', padding: 24, gap: 8 }}>
            <Body style={{ fontWeight: '700', fontSize: 18 }}>PlantPal can't open its data</Body>
            <Muted>Close the app and open it again. If this keeps happening, check that the phone has free storage.</Muted>
          </Screen>
        ) : (
          <AuthProvider>
            <SyncProvider>
              <Navigator />
            </SyncProvider>
          </AuthProvider>
        )}
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
