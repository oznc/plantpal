import React, { useState } from 'react';
import { FlatList, View } from 'react-native';
import { Body, Button, Card, Field, Muted, Screen, PAGE } from '../components/ui';
import { Alert } from '../lib/dialog';
import { useQuery } from '../lib/events';
import { addRoom, deleteRoom, listRooms, save } from '../lib/repo';
import type { Room } from '../lib/types';

export default function Rooms() {
  const { data: rooms } = useQuery(listRooms, [], []);
  const [name, setName] = useState('');
  const [edit, setEdit] = useState<{ id: string; name: string } | null>(null);
  const remove = (r: Room & { plants: number }) => Alert.alert(`Delete ${r.name}?`, r.plants > 0 ? `${r.plants} ${r.plants === 1 ? 'plant stays' : 'plants stay'} in PlantPal, without a room.` : undefined, [
    { text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => void deleteRoom(r.id) },
  ]);
  return (
    <Screen>
      <FlatList
        data={rooms}
        keyExtractor={(r) => r.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ ...PAGE, padding: 16, gap: 10 }}
        ListHeaderComponent={
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Field value={name} onChangeText={setName} placeholder="New room" maxLength={50} style={{ flex: 1 }} />
            <Button small title="Add" icon="plus" disabled={!name.trim()} onPress={() => void addRoom(name).then(() => setName(''))} />
          </View>
        }
        ListEmptyComponent={<Muted>No rooms yet.</Muted>}
        renderItem={({ item: r }) => (
          <Card style={{ padding: 12, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {edit?.id === r.id ? (
              <>
                <Field value={edit.name} onChangeText={(v) => setEdit({ id: r.id, name: v })} autoFocus maxLength={50} style={{ flex: 1 }} />
                <Button small title="Save" disabled={!edit.name.trim()} onPress={() => void save<Room>('rooms', { id: r.id, name: edit.name.trim() }).then(() => setEdit(null))} />
              </>
            ) : (
              <>
                <View style={{ flex: 1 }}>
                  <Body style={{ fontWeight: '700' }}>{r.name}</Body>
                  <Muted>{r.plants} {r.plants === 1 ? 'plant' : 'plants'}</Muted>
                </View>
                <Button small kind="ghost" icon="pencil-outline" title="" accessibilityLabel={`Rename ${r.name}`} onPress={() => setEdit({ id: r.id, name: r.name })} />
                <Button small kind="ghost" icon="trash-can-outline" title="" accessibilityLabel={`Delete ${r.name}`} onPress={() => remove(r)} />
              </>
            )}
          </Card>
        )}
      />
    </Screen>
  );
}
