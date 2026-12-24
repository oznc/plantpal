import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

// Set these in .env (see .env.example). Without them the app runs on one device only, without accounts.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';
const web = Platform.OS === 'web';

export const supabaseConfigured = Boolean(url && anonKey);

/** Where the links in account emails lead: always the web version, also for people who use the phone app. */
export const WEB_URL = web ? window.location.origin : process.env.EXPO_PUBLIC_WEB_URL ?? '';

// Read before the client is made, because the client removes it from the address bar.
const link = new URLSearchParams(web ? window.location.hash.slice(1) : '');
export const openedFrom = { recovery: link.get('type') === 'recovery' && link.has('access_token'), error: link.get('error_description') };

export const supabase: SupabaseClient | null = supabaseConfigured
  ? createClient(url, anonKey, {
      auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: web },
    })
  : null;
