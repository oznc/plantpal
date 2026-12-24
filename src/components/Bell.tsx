import { router } from 'expo-router';
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useQuery } from '../lib/events';
import { unreadCount } from '../lib/repo';
import { useTheme } from '../lib/theme';
import { Icon } from './ui';

export function Bell() {
  const { colors } = useTheme();
  const { data: unread } = useQuery(unreadCount, [], 0);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Notifications, ${unread} unread`} onPress={() => router.push('/notifications')} hitSlop={8} style={{ padding: 8, marginRight: 8 }}>
      <Icon name="bell-outline" size={24} color={colors.link} />
      {unread > 0 && (
        <View style={{ position: 'absolute', top: 2, right: 0, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: '#D64545', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>{unread > 99 ? '99+' : unread}</Text>
        </View>
      )}
    </Pressable>
  );
}
