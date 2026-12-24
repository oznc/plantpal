import { router } from 'expo-router';
import React, { useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { Body, Button, Card, Field, Muted, Pill, Screen, PAGE } from '../components/ui';
import { useQuery } from '../lib/events';
import { listTypes, plantsPerType } from '../lib/repo';
import type { PlantType } from '../lib/types';

export default function Types() {
  const [q, setQ] = useState('');
  const { data: types } = useQuery(listTypes, [], [] as PlantType[]);
  const { data: used } = useQuery(plantsPerType, [], {} as Record<string, number>);
  const shown = types.filter((t) => `${t.name} ${t.scientific_name ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Screen>
      <FlatList
        data={shown}
        keyExtractor={(t) => t.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ ...PAGE, padding: 16, gap: 10 }}
        ListHeaderComponent={
          <View style={{ gap: 10 }}>
            <Button icon="plus" title="Add a plant type" onPress={() => router.push('/type/new')} />
            <Field value={q} onChangeText={setQ} placeholder="Search…" />
          </View>
        }
        renderItem={({ item: t }) => (
          <Pressable accessibilityRole="button" onPress={() => router.push(`/type/${t.id}`)}>
            <Card style={{ padding: 14, gap: 4 }}>
              <Body style={{ fontWeight: '700' }}>{t.name}</Body>
              <Muted>Water every {t.water_days} days · feed every {t.feed_days} days{used[t.id] ? ` · ${used[t.id]} ${used[t.id] === 1 ? 'plant' : 'plants'}` : ''}</Muted>
              {t.source !== 'builtin' && (
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <Pill text={t.source === 'ai' ? 'AI suggestion' : 'Yours'} />
                  {t.needs_review ? <Pill text="Needs review" /> : null}
                </View>
              )}
            </Card>
          </Pressable>
        )}
      />
    </Screen>
  );
}
