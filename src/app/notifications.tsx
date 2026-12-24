import { router } from 'expo-router';
import React from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { Body, Button, Card, EmptyState, Muted, Screen, PAGE } from '../components/ui';
import { Alert } from '../lib/dialog';
import { dayOf, formatDay } from '../lib/dates';
import { useQuery } from '../lib/events';
import { clearInbox, listInbox, markRead } from '../lib/repo';
import { useTheme } from '../lib/theme';

export default function NotificationsScreen() {
  const { colors } = useTheme();
  const { data, loading } = useQuery(listInbox, [], []);
  const askDelete = () => Alert.alert('Delete all notifications?', undefined, [
    { text: 'Cancel', style: 'cancel' }, { text: 'Delete all', style: 'destructive', onPress: () => void clearInbox() },
  ]);
  return (
    <Screen>
      <FlatList
        data={data}
        keyExtractor={(n) => n.id}
        contentContainerStyle={{ ...PAGE, padding: 16, gap: 10 }}
        ListHeaderComponent={data.length > 0 ? (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button small kind="secondary" title="Mark all as read" onPress={() => void markRead()} disabled={data.every((n) => n.is_read)} style={{ flex: 1 }} />
            <Button small kind="danger" icon="trash-can-outline" title="Delete all" onPress={askDelete} style={{ flex: 1 }} />
          </View>
        ) : undefined}
        ListEmptyComponent={loading ? undefined : <EmptyState icon="bell-outline" title="No notifications" text="You'll see here when a plant needs water." />}
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              void markRead(item.id);
              if (item.plant_id) router.push(`/plant/${item.plant_id}`);
              else router.navigate('/');
            }}
          >
            <Card style={{ padding: 14, borderColor: item.is_read ? colors.border : colors.primary }}>
              <Body style={{ fontWeight: item.is_read ? '400' : '700' }}>{item.title}</Body>
              {item.message ? <Muted style={{ marginTop: 2 }}>{item.message}</Muted> : null}
              <Muted style={{ marginTop: 4, fontSize: 12 }}>{formatDay(dayOf(new Date(item.created_at)))}</Muted>
            </Card>
          </Pressable>
        )}
      />
    </Screen>
  );
}
