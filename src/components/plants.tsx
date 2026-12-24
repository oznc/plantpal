import { router } from 'expo-router';
import React from 'react';
import { Alert, Image, Pressable, Text, ToastAndroid, View } from 'react-native';
import { daysBetween, today } from '../lib/dates';
import { dueText } from '../lib/care';
import { photoUri } from '../lib/photos';
import { logCare } from '../lib/repo';
import { useTheme } from '../lib/theme';
import type { EventKind, PlantView } from '../lib/types';
import { Body, Button, Card, Icon, Muted, Pill } from './ui';

export function PlantPhoto({ id, size, radius = 12 }: { id: string | null; size: number | '100%'; radius?: number }) {
  const { colors } = useTheme();
  const uri = photoUri(id);
  const box = { width: size, aspectRatio: 1, borderRadius: radius, backgroundColor: colors.cardAlt } as const;
  if (uri) return <Image source={{ uri }} style={box} accessibilityIgnoresInvertColors />;
  return (
    <View style={[box, { alignItems: 'center', justifyContent: 'center' }]}>
      <Icon name="sprout" size={size === '100%' ? 44 : Math.round(size / 2)} color={colors.accent} />
    </View>
  );
}

export function WaterTag({ plant }: { plant: PlantView }) {
  const { colors } = useTheme();
  if (plant.needs_soil_check) return <Pill text="Check the soil" />;
  const left = daysBetween(today(), plant.plan.nextWater);
  const text = dueText(plant.plan.nextWater, today());
  if (left < 0) return <Pill text={text} color={colors.dark ? '#FFB4AB' : '#A32A2A'} bg={colors.dark ? '#4A2326' : '#FBE3E3'} />;
  if (left === 0) return <Pill text={text} color={colors.primaryText} bg={colors.primary} />;
  return <Pill text={text} color={colors.textMuted} bg={colors.dark ? colors.input : '#EEF0F5'} />;
}

export function FeedTag({ plant }: { plant: PlantView }) {
  if (!plant.plan.nextFeed || plant.plan.nextFeed > today()) return null;
  return <Pill text="Feed due" />;
}

const DONE: Partial<Record<EventKind, string>> = { watered: 'watered', fed: 'fed', moist: 'still moist' };

/** Asks first, then logs today's care. */
export function confirmCare(plant: { id: string; name: string }, kind: 'watered' | 'fed' | 'moist'): void {
  const text = kind === 'moist' ? `Is the soil of ${plant.name} still moist? The next watering then counts from today.` : `Set ${plant.name} as ${DONE[kind]} today?`;
  Alert.alert('Are you sure?', text, [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Yes',
      onPress: () => void logCare(plant.id, kind).then(
        () => ToastAndroid.show(`${plant.name}: ${DONE[kind]} ✓`, ToastAndroid.SHORT),
        () => Alert.alert("Couldn't save this", 'Please try again.'),
      ),
    },
  ]);
}

const open = (p: PlantView) => router.push(`/plant/${p.id}`);

/** A wide card with a photo and tags. Today is about watering only, so it hides the feeding tag and can show care buttons. */
export function PlantRow({ plant, today: onToday, actions }: { plant: PlantView; today?: boolean; actions?: boolean }) {
  return (
    <Card style={{ padding: 12, gap: 12 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={plant.name} onPress={() => open(plant)} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <PlantPhoto id={plant.cover_photo_id} size={64} />
        <View style={{ flex: 1, gap: 4 }}>
          <Body style={{ fontWeight: '700', fontSize: 17 }}>{plant.name}</Body>
          <Muted numberOfLines={1}>{[plant.type.name, plant.room].filter(Boolean).join(' · ')}</Muted>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <WaterTag plant={plant} />
            {!onToday && <FeedTag plant={plant} />}
          </View>
        </View>
      </Pressable>
      {actions && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button small icon="watering-can" title="Watered" onPress={() => confirmCare(plant, 'watered')} style={{ flex: 1 }} accessibilityLabel={`Set ${plant.name} as watered today`} />
          {plant.needs_soil_check ? <Button small kind="secondary" title="Still moist" onPress={() => confirmCare(plant, 'moist')} style={{ flex: 1 }} /> : null}
        </View>
      )}
    </Card>
  );
}

/** A gallery card. */
export function PlantTile({ plant, width }: { plant: PlantView; width: number }) {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={plant.name} onPress={() => open(plant)} style={{ width, backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: 16, padding: 8, gap: 6 }}>
      <PlantPhoto id={plant.cover_photo_id} size="100%" radius={10} />
      <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700', fontSize: 15 }}>{plant.name}</Text>
      <Muted numberOfLines={1}>{plant.room ?? plant.type.name}</Muted>
      <View style={{ gap: 4, alignItems: 'flex-start' }}>
        <WaterTag plant={plant} />
        <FeedTag plant={plant} />
      </View>
    </Pressable>
  );
}
