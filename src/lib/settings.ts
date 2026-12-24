import type { Hemisphere } from './care';

export type Settings = {
  theme: 'system' | 'light' | 'dark';
  hemisphere: Hemisphere;
  reminders: boolean;
  /** 'HH:mm' on the phone's clock. */
  reminderTime: string;
  photoConsent: boolean;
  plantsView: 'list' | 'gallery';
  plantsSort: 'water' | 'name';
};

export const DEFAULTS: Settings = {
  theme: 'system', hemisphere: 'north', reminders: false, reminderTime: '08:00', photoConsent: false, plantsView: 'list', plantsSort: 'water',
};

// Also available to code outside React (schedules, reminders). The theme provider keeps it up to date.
let current: Settings = DEFAULTS;
export const currentSettings = () => current;
export const setCurrentSettings = (s: Settings) => {
  current = s;
};
