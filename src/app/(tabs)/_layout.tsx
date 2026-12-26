import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors } from '../../theme';

export const unstable_settings = { anchor: 'index' };

export default function TabLayout() {
  const { bottom } = useSafeAreaInsets();
  return (
    <Tabs
      backBehavior="initialRoute"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarHideOnKeyboard: true,
        tabBarLabelPosition: 'below-icon',
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: 64 + bottom,
          paddingTop: 4,
          paddingBottom: bottom + 4,
        },
        tabBarLabelStyle: { fontSize: 10, fontWeight: '600' },
        tabBarItemStyle: { paddingVertical: 4 },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarAccessibilityLabel: 'Home',
          tabBarButtonTestID: 'tab-home',
          tabBarIcon: ({ size, focused }) => (
            <Ionicons
              name={focused ? 'home' : 'home-outline'}
              color={focused ? colors.accent : colors.textSecondary}
              size={size}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="gastos"
        options={{
          title: 'Gastos',
          tabBarAccessibilityLabel: 'Gastos',
          tabBarButtonTestID: 'tab-gastos',
          tabBarIcon: ({ size, focused }) => (
            <Ionicons
              name={focused ? 'wallet' : 'wallet-outline'}
              color={focused ? colors.accent : colors.textSecondary}
              size={size}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="gastos-fixos"
        options={{
          title: 'Gastos Fixos',
          tabBarAccessibilityLabel: 'Gastos Fixos',
          tabBarButtonTestID: 'tab-gastos-fixos',
          tabBarIcon: ({ size, focused }) => (
            <Ionicons
              name={focused ? 'calendar' : 'calendar-outline'}
              color={focused ? colors.accent : colors.textSecondary}
              size={size}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="credito"
        options={{
          title: 'Crédito',
          tabBarAccessibilityLabel: 'Crédito',
          tabBarButtonTestID: 'tab-credito',
          tabBarIcon: ({ size, focused }) => (
            <Ionicons
              name={focused ? 'card' : 'card-outline'}
              color={focused ? colors.accent : colors.textSecondary}
              size={size}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="investimentos"
        options={{
          title: 'Investimentos',
          tabBarLabel: 'Investir',
          tabBarAccessibilityLabel: 'Investimentos',
          tabBarButtonTestID: 'tab-investimentos',
          tabBarIcon: ({ size, focused }) => (
            <Ionicons
              name="trending-up"
              color={focused ? colors.accent : colors.textSecondary}
              size={size}
            />
          ),
        }}
      />
    </Tabs>
  );
}
