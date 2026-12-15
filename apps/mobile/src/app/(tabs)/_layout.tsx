import { Feather } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { StyleSheet, type ColorValue } from 'react-native';

import { color, space } from '@/theme/tokens';

type FeatherIconName = keyof typeof Feather.glyphMap;

function tabIcon(name: FeatherIconName) {
  return function TabIcon({ color: iconColor, size }: { color: ColorValue; size: number }) {
    return <Feather name={name} size={size} color={iconColor} />;
  };
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: color.accentDark,
        tabBarInactiveTintColor: color.textMuted,
        tabBarStyle: {
          backgroundColor: color.surface,
          borderTopColor: color.border,
          borderTopWidth: StyleSheet.hairlineWidth,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '500',
          letterSpacing: 0.2,
        },
        tabBarItemStyle: {
          paddingVertical: space[1],
        },
        sceneStyle: { backgroundColor: color.background },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Worlds', tabBarIcon: tabIcon('compass') }} />
      <Tabs.Screen
        name="create"
        options={{
          title: 'Studio',
          tabBarIcon: tabIcon('feather'),
        }}
      />
      <Tabs.Screen name="profile" options={{ title: 'You', tabBarIcon: tabIcon('user') }} />
    </Tabs>
  );
}
