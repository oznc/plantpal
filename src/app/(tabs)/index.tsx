import { router } from 'expo-router';
import React from 'react';
import { ScrollView, View } from 'react-native';
import { PlantRow } from '../../components/plants';
import { Button, EmptyState, Icon, Loading, Muted, Note, Screen, Title, PAGE } from '../../components/ui';
import { isAway } from '../../lib/care';
import { addDays, formatDay, today } from '../../lib/dates';
import { useQuery } from '../../lib/events';
import { currentHoliday, listPlants } from '../../lib/repo';
import { useFirstSync } from '../../lib/syncProvider';
import type { Holiday, PlantView } from '../../lib/types';

/** Watering only: feeding shows as a tag on the plants themselves. */
export default function Today() {
  const { data, loading } = useQuery(async () => ({ plants: await listPlants(), holiday: await currentHoliday() }), [], { plants: [] as PlantView[], holiday: null as Holiday | null });
  const { plants, holiday } = data;
  const first = useFirstSync();
  const now = today();
  const rest = plants.filter((p) => !p.needs_soil_check);
  const sections = [
    { title: 'Check the soil', plants: plants.filter((p) => p.needs_soil_check) },
    { title: 'Overdue', plants: rest.filter((p) => p.plan.nextWater < now) },
    { title: 'Water today', plants: rest.filter((p) => p.plan.nextWater === now) },
    { title: 'Coming up this week', plants: rest.filter((p) => p.plan.nextWater > now && p.plan.nextWater <= addDays(now, 7)) },
  ].filter((s) => s.plants.length > 0);
  return (
    <Screen>
      <ScrollView contentContainerStyle={{ ...PAGE, padding: 16, gap: 12 }}>
        <Muted>{formatDay(now, true)}</Muted>
        {holiday && isAway(holiday, now) && (
          <Note>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Icon name="bag-suitcase-outline" />
              <Muted style={{ flex: 1 }}>Holiday mode is on until {formatDay(holiday.end_date)}. Reminders are paused.</Muted>
            </View>
          </Note>
        )}
        {!loading && plants.length === 0 && first && <Loading text="Getting your plants…" />}
        {!loading && plants.length === 0 && !first && (
          <EmptyState icon="sprout" title="You don't have any plants yet" text="Add your first plant and PlantPal works out when it needs water.">
            <Button title="Add a plant" icon="plus" onPress={() => router.push('/plant/new')} style={{ marginTop: 10 }} />
          </EmptyState>
        )}
        {!loading && plants.length > 0 && sections.length === 0 && (
          <EmptyState icon="check-circle-outline" title="Nothing to do today" text="All your plants are happy." />
        )}
        {sections.map((s) => (
          <View key={s.title} style={{ gap: 10 }}>
            <Title style={{ marginBottom: 0, marginTop: 6 }}>{s.title}</Title>
            {s.plants.map((p) => <PlantRow key={p.id} plant={p} today actions={s.title !== 'Coming up this week'} />)}
          </View>
        ))}
      </ScrollView>
    </Screen>
  );
}
