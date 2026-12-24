import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import { notifyChanged, subscribe } from './events';
import { saveHemisphere, savedHemisphere } from './repo';
import { currentSettings, DEFAULTS, setCurrentSettings, Settings } from './settings';

export type Palette = {
  dark: boolean;
  bg: string;
  card: string;
  cardAlt: string;
  border: string;
  input: string;
  inputBorder: string;
  text: string;
  textMuted: string;
  primary: string;
  primaryText: string;
  primarySoft: string;
  link: string;
  accent: string;
  danger: string;
  success: string;
};

const light: Palette = {
  dark: false,
  bg: '#F7F8FC',
  card: '#FFFFFF',
  cardAlt: '#F1EDFF',
  border: '#E6E3F0',
  input: '#FFFFFF',
  inputBorder: '#D9D5E6',
  text: '#1F2330',
  textMuted: '#6E7182',
  primary: '#5EEAD4',
  primaryText: '#083D36',
  primarySoft: '#EDE8FF',
  link: '#0F766E',
  accent: '#6D4FD8',
  danger: '#D64545',
  success: '#3E9B6E',
};

const dark: Palette = {
  dark: true,
  bg: '#14151C',
  card: '#20212B',
  cardAlt: '#2C2840',
  border: '#353646',
  input: '#282A35',
  inputBorder: '#454758',
  text: '#EEF0F5',
  textMuted: '#A3A6B5',
  primary: '#5EEAD4',
  primaryText: '#083D36',
  primarySoft: '#2C2840',
  link: '#5EEAD4',
  accent: '#C4B5FD',
  danger: '#EF6B6B',
  success: '#6CC59A',
};

type Ctx = { colors: Palette; settings: Settings; update: (p: Partial<Settings>) => void };
const ThemeCtx = createContext<Ctx>({ colors: light, settings: DEFAULTS, update: () => {} });

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem('settings')
      .then((stored) => {
        const next = { ...DEFAULTS, ...(stored ? (JSON.parse(stored) as Partial<Settings>) : {}) };
        setCurrentSettings(next);
        setSettings(next);
      })
      .finally(() => setLoaded(true));
  }, []);
  // The hemisphere belongs to the account, so it can change on another device.
  useEffect(() => subscribe(() => void savedHemisphere().then((h) => {
    if (!h || h === currentSettings().hemisphere) return;
    const next = { ...currentSettings(), hemisphere: h };
    setCurrentSettings(next);
    setSettings(next);
    void AsyncStorage.setItem('settings', JSON.stringify(next));
    notifyChanged();
  }, () => {})), []);
  const value = useMemo<Ctx>(() => {
    const isDark = settings.theme === 'dark' || (settings.theme === 'system' && system === 'dark');
    return {
      colors: isDark ? dark : light,
      settings,
      update: (p) => {
        const next = { ...currentSettings(), ...p };
        setCurrentSettings(next);
        setSettings(next);
        void AsyncStorage.setItem('settings', JSON.stringify(next));
        if (p.hemisphere) void saveHemisphere(p.hemisphere).catch((e) => console.warn('[preferences]', e));
        if ('hemisphere' in p || 'reminders' in p || 'reminderTime' in p) notifyChanged(); // schedules depend on these
      },
    };
  }, [settings, system]);
  if (!loaded) return null; // avoids a flash of the wrong theme
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}

export function useTheme(): Ctx {
  return useContext(ThemeCtx);
}
