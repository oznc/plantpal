import * as SecureStore from 'expo-secure-store';
import { useEffect, useState } from 'react';

// The user's own API keys, kept in the phone's encrypted storage. They are never synced or logged.

export type SecretName = 'gemini_key' | 'plantnet_key';
const listeners = new Set<() => void>();

export const getSecret = (name: SecretName) => SecureStore.getItemAsync(name);

export async function setSecret(name: SecretName, value: string): Promise<void> {
  if (value.trim()) await SecureStore.setItemAsync(name, value.trim());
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
