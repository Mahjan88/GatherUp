import { Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { colors, radius } from '../../theme';
import type { IconName } from '../../components/ui';

function tabIcon(active: IconName, inactive: IconName) {
  return ({ focused, color }: { focused: boolean; color: ColorValue }) => (
    <Ionicons
      name={focused ? active : inactive}
      size={24}
      color={color as string}
    />
  );
}

const hidden = { href: null } as const;

// expo-router 58 replaced the `initialRouteName` prop with `anchor`
export const unstable_settings = { anchor: 'home' };

/**
 * Tabs: Home · Events · Communities · Saved · Profile.
 * Create lives in a floating + button on Events.
 * Chats and notifications open from the icons in Home's header.
 */
export default function TabsLayout() {
  return (
    <Tabs
      // Needed for the anchor: back from a hidden tab returns to Home
      backBehavior="initialRoute"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.brand,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarActiveBackgroundColor: colors.brandSoft,
        // Small enough for "Communities" to fit a fifth of a narrow phone
        tabBarLabelStyle: {
          fontSize: 10,
          fontWeight: '600',
          marginHorizontal: -4,
        },
        tabBarItemStyle: {
          borderRadius: radius.md,
          marginHorizontal: 1,
          overflow: 'hidden',
        },
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: 84,
          paddingTop: 8,
          paddingBottom: 26,
        },
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: 'Home',
          tabBarIcon: tabIcon('home', 'home-outline'),
        }}
      />
      <Tabs.Screen
        name="my-events"
        options={{
          title: 'Events',
          tabBarIcon: tabIcon('calendar', 'calendar-outline'),
        }}
      />
      <Tabs.Screen
        name="communities"
        options={{
          title: 'Communities',
          tabBarIcon: ({ focused, color }) => (
            <MaterialCommunityIcons
              name={focused ? 'account-group' : 'account-group-outline'}
              size={26}
              color={color as string}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="saved"
        options={{
          title: 'Saved',
          tabBarIcon: tabIcon('bookmark', 'bookmark-outline'),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: tabIcon('person', 'person-outline'),
        }}
      />

      {/* Redirects only. Pushing a hidden tab lands on Home instead, so pages
          opened from elsewhere belong outside this group. */}
      <Tabs.Screen name="index" options={hidden} />
      <Tabs.Screen name="create" options={hidden} />
    </Tabs>
  );
}
