import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { PlantRow, PlantTile } from '../../components/plants';
import { Button, EmptyState, Icon, Loading, Muted, Screen, Segments, Select, PAGE, usePageWidth } from '../../components/ui';
import { useQuery } from '../../lib/events';
import { listPlants, listRooms } from '../../lib/repo';
import { useFirstSync } from '../../lib/syncProvider';
import { useTheme } from '../../lib/theme';
import type { PlantView } from '../../lib/types';

const ARCHIVED = 'archived';

export default function Plants() {
  const { colors, settings, update } = useTheme();
  const width = usePageWidth();
  const first = useFirstSync();
  const [filter, setFilter] = useState<string | null>(null);
  const { data: all, loading } = useQuery(() => listPlants({ archived: filter === ARCHIVED }), [filter === ARCHIVED], [] as PlantView[]);
  const { data: rooms } = useQuery(listRooms, [], []);
  const shown = all.filter((p) => !filter || filter === ARCHIVED || p.room_id === filter);
  if (settings.plantsSort === 'name') shown.sort((a, b) => a.name.localeCompare(b.name));
  const columns = Math.max(2, Math.floor((width - 32) / 170));
  const tile = Math.floor((width - 32 - (columns - 1) * 12) / columns);
  return (
    <Screen>
      <ScrollView contentContainerStyle={{ ...PAGE, padding: 16, paddingBottom: 96, gap: 12 }}>
        <Select
          value={filter ?? 'all'}
          onChange={(v) => setFilter(v === 'all' ? null : v)}
          title="Show"
          options={[{ value: 'all', label: 'All rooms' }, ...rooms.map((r) => ({ value: r.id, label: r.name, hint: String(r.plants) })), { value: ARCHIVED, label: 'Archived plants' }]}
        />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
          <Segments value={settings.plantsSort} onChange={(v) => update({ plantsSort: v })} options={[{ value: 'water', label: 'Next watering' }, { value: 'name', label: 'Name' }]} />
          <Segments value={settings.plantsView} onChange={(v) => update({ plantsView: v })} options={[{ value: 'list', label: 'List view', icon: 'view-list' }, { value: 'gallery', label: 'Gallery view', icon: 'view-grid' }]} />
        </View>
        {!loading && all.length === 0 && first && <Loading text="Getting your plants…" />}
        {!loading && all.length === 0 && !first && filter !== ARCHIVED && (
          <EmptyState icon="sprout" title="No plants yet">
            <Button title="Add a plant" icon="plus" onPress={() => router.push('/plant/new')} style={{ marginTop: 10 }} />
          </EmptyState>
        )}
        {!loading && shown.length === 0 && (all.length > 0 || filter === ARCHIVED) && <Muted style={{ textAlign: 'center', marginTop: 16 }}>No plants here.</Muted>}
        {settings.plantsView === 'list' ? shown.map((p) => <PlantRow key={p.id} plant={p} />) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {shown.map((p) => <PlantTile key={p.id} plant={p} width={tile} />)}
          </View>
        )}
      </ScrollView>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Add a plant"
        onPress={() => router.push('/plant/new')}
        style={({ pressed }) => ({ position: 'absolute', right: 20, bottom: 20, width: 58, height: 58, borderRadius: 29, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', elevation: 5, opacity: pressed ? 0.85 : 1 })}
      >
        <Icon name="plus" size={30} color={colors.primaryText} />
      </Pressable>
    </Screen>
  );
}
