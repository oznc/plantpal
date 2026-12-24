import * as SecureStore from 'expo-secure-store';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

// The user's own API keys, kept in the phone's encrypted storage, or in this browser. They are never synced or logged.

export const SECRETS = ['gemini_key', 'plantnet_key'] as const;
export type SecretName = (typeof SECRETS)[number];
const listeners = new Set<() => void>();

const web = Platform.OS === 'web';
export const getSecret = async (name: SecretName): Promise<string | null> => (web ? localStorage.getItem(name) : SecureStore.getItemAsync(name));

export async function setSecret(name: SecretName, value: string): Promise<void> {
  const v = value.trim();
  if (web) {
    if (v) localStorage.setItem(name, v);
    else localStorage.removeItem(name);
  } else if (v) await SecureStore.setItemAsync(name, v);
  else await SecureStore.deleteItemAsync(name);
  listeners.forEach((l) => l());
}

/** null while loading. */
export function useHasSecret(name: SecretName): boolean | null {
  const [has, setHas] = useState<boolean | null>(null);
  useEffect(() => {
    const load = () => void getSecret(name).then((v) => setHas(Boolean(v)), () => setHas(false));
    load();
    listeners.add(load);
    return () => {
      listeners.delete(load);
    };
  }, [name]);
  return has;
}
