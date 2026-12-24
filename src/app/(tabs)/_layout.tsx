import { Tabs } from 'expo-router/js-tabs';
import React from 'react';
import { ColorValue, Image, Text, View } from 'react-native';
import { Bell } from '../../components/Bell';
import { Icon, IconName } from '../../components/ui';
import { useTheme } from '../../lib/theme';

export default function TabsLayout() {
  const { colors } = useTheme();
  const tab = (title: string, icon: IconName) => ({
    title,
    tabBarIcon: ({ color, size }: { color: ColorValue; size: number }) => <Icon name={icon} size={size} color={color} />,
  });
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.card },
        headerTitleStyle: { color: colors.text, fontWeight: '700' },
        headerShadowVisible: false,
        headerRight: () => <Bell />,
        sceneStyle: { backgroundColor: colors.bg },
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.border },
        tabBarActiveTintColor: colors.link,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: { fontWeight: '600' },
        tabBarHideOnKeyboard: true,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          ...tab('Today', 'water-outline'),
          headerTitle: () => (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Image source={require('../../../assets/logo.png')} style={{ width: 32, height: 32, borderRadius: 8 }} accessibilityIgnoresInvertColors />
              <Text style={{ color: colors.text, fontSize: 20, fontWeight: '700' }}>PlantPal</Text>
            </View>
          ),
        }}
      />
      <Tabs.Screen name="plants" options={{ ...tab('Plants', 'leaf'), headerTitle: 'My plants' }} />
      <Tabs.Screen name="holiday" options={{ ...tab('Holiday', 'bag-suitcase-outline'), headerTitle: 'Holiday mode' }} />
      <Tabs.Screen name="settings" options={tab('Settings', 'cog-outline')} />
    </Tabs>
  );
}
