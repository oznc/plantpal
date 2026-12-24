// A browser can't show a reminder at a set time while the page is closed. Reminders come from the Android app.
export const allowReminders = async (): Promise<boolean> => false;
export async function updateReminders(): Promise<void> {}
