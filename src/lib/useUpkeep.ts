import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useAuth } from './auth';
import { notifyChanged, subscribe } from './events';
import { cleanUpPhotos } from './photos';
import { today } from './dates';
import { updateReminders } from './reminders';
import { endFinishedHolidays, fillInbox } from './repo';

/** Keeps reminders and the notification list right: on start, when the app comes back, and after every change. */
export function useUpkeep(): void {
  const { mode, user } = useAuth();
  useEffect(() => {
    if (mode === 'loading') return;
    if (mode === 'signed-out') return void updateReminders(); // clears them: there are no plants to show
    let timer: ReturnType<typeof setTimeout> | undefined;
    let day = today();
    const run = async () => {
      try {
        await endFinishedHolidays();
        await fillInbox();
        await updateReminders();
      } catch (e) {
        console.warn('[upkeep]', e);
      }
    };
    void run();
    void cleanUpPhotos().catch(() => {});
    const off = subscribe(() => {
      clearTimeout(timer);
      timer = setTimeout(() => void run(), 600);
    });
    const app = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      if (day !== today()) {
        day = today();
        notifyChanged(); // a new day: every "due" text changes
      } else void run();
    });
    return () => {
      off();
      app.remove();
      clearTimeout(timer);
    };
  }, [mode, user.id]);
}
