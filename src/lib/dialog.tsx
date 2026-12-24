import React, { useEffect, useState } from 'react';
import { Alert as NativeAlert, AlertButton, Modal, Platform, Pressable, Share, Text, ToastAndroid, View } from 'react-native';
import { useTheme } from './theme';

// Questions and short messages. The phone uses Android's own; the browser has none for apps like this, so there
// they are drawn by <DialogHost />.

type Box = { title: string; message?: string; buttons: AlertButton[]; onDismiss?: () => void; cancelable?: boolean };
let boxes: Box[] = [];
let note: string | null = null;
let noteTimer: ReturnType<typeof setTimeout> | undefined;
let redraw: () => void = () => {};

export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[], options?: { cancelable?: boolean; onDismiss?: () => void }): void {
    if (Platform.OS !== 'web') return NativeAlert.alert(title, message, buttons, options);
    boxes = [...boxes, { title, message, buttons: buttons?.length ? buttons : [{ text: 'OK' }], ...options }];
    redraw();
  },
};

export function toast(text: string): void {
  if (Platform.OS !== 'web') return ToastAndroid.show(text, ToastAndroid.SHORT);
  note = text;
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => {
    note = null;
    redraw();
  }, 2500);
  redraw();
}

/** The share sheet. A browser without one copies the text instead. */
export async function sharePlan(title: string, message: string): Promise<void> {
  try {
    if (Platform.OS !== 'web' || typeof navigator.share === 'function') await Share.share({ title, message });
    else {
      await navigator.clipboard.writeText(message);
      toast('Copied: paste it in a message');
    }
  } catch (e) {
    if ((e as Error)?.name !== 'AbortError') Alert.alert("Couldn't share the plan", 'Please try again.');
  }
}

export function DialogHost() {
  const { colors } = useTheme();
  const [, setTick] = useState(0);
  useEffect(() => {
    redraw = () => setTick((n) => n + 1);
    redraw();
    return () => {
      redraw = () => {};
    };
  }, []);
  if (Platform.OS !== 'web') return null;
  const box = boxes[0];
  const close = (b?: AlertButton) => {
    boxes = boxes.slice(1);
    redraw();
    if (b) b.onPress?.();
    else box.onDismiss?.();
  };
  const cancel = box?.buttons.find((b) => b.style === 'cancel');
  const dismiss = () => {
    if (cancel) close(cancel);
    else if (box.cancelable !== false) close();
  };
  // The safe choice comes first, as on Android.
  const ordered = box ? [...box.buttons].sort((a, b) => Number(b.style === 'cancel') - Number(a.style === 'cancel')) : [];
  return (
    <>
      {box && (
        <Modal visible transparent animationType="fade" onRequestClose={dismiss}>
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
            <Pressable accessibilityLabel="Close" onPress={dismiss} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.45)' }} />
            <View accessibilityRole="alert" style={{ width: '100%', maxWidth: 420, backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: 20, padding: 20 }}>
              <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' }}>{box.title}</Text>
              {box.message ? <Text style={{ color: colors.textMuted, fontSize: 15, lineHeight: 21, marginTop: 8 }}>{box.message}</Text> : null}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8, marginTop: 20 }}>
                {ordered.map((b) => (
                  <Pressable key={b.text} accessibilityRole="button" onPress={() => close(b)} style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 }}>
                    <Text style={{ color: b.style === 'destructive' ? colors.danger : b.style === 'cancel' ? colors.textMuted : colors.link, fontSize: 15, fontWeight: '700' }}>{b.text}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>
        </Modal>
      )}
      {note && (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 90, alignItems: 'center' }}>
          <View accessibilityLiveRegion="polite" style={{ backgroundColor: colors.text, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 10 }}>
            <Text style={{ color: colors.bg, fontWeight: '600' }}>{note}</Text>
          </View>
        </View>
      )}
    </>
  );
}
