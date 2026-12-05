import React from "react";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { Ionicons } from "@expo/vector-icons";
import type { MediaItem, RoomSession } from "@enterprise/entities";
import type { RoomController } from "@interface/controllers/room.controller";
import { HomeScreen } from "../screens/HomeScreen";
import { SearchScreen } from "../screens/SearchScreen";
import { LibraryScreen } from "../screens/LibraryScreen";
import { SettingsScreen } from "../screens/SettingsScreen";
import { colors } from "@frameworks/ui/theme/colors";
import { useTheme } from "../theme/ThemeProvider";

export type MainTabParamList = {
  Feed: undefined;
  Search: { initialQuery?: string; submitId?: number; focusId?: number } | undefined;
  Library: undefined;
  Settings: undefined;
};

const Tab = createBottomTabNavigator<MainTabParamList>();

export interface MainTabNavigatorProps {
  controller: RoomController;
  displayName: string;
  recentMedia: MediaItem[];
  onClearRecentMedia: () => Promise<void>;
  onUpdateDisplayName: (nextName: string) => Promise<void>;
  onEnteredRoom: (session: RoomSession, initialClockOffsetMs?: number) => void;
}

const TAB_ICONS: Record<
  keyof MainTabParamList,
  {
    active: React.ComponentProps<typeof Ionicons>["name"];
    inactive: React.ComponentProps<typeof Ionicons>["name"];
  }
> = {
  Feed: { active: "home", inactive: "home-outline" },
  Search: { active: "search", inactive: "search-outline" },
  Library: { active: "albums", inactive: "albums-outline" },
  Settings: { active: "settings", inactive: "settings-outline" },
};

export function MainTabNavigator({
  controller,
  displayName,
  recentMedia,
  onClearRecentMedia,
  onUpdateDisplayName,
  onEnteredRoom,
}: MainTabNavigatorProps): React.JSX.Element {
  const { colors: theme } = useTheme();
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.primary.DEFAULT,
        tabBarInactiveTintColor: theme.fgSubtle,
        tabBarStyle: {
          backgroundColor: theme.background,
          borderTopColor: theme.line,
          borderTopWidth: 1,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "600",
        },
        tabBarIcon: ({ focused, color, size }) => {
          const iconSet = TAB_ICONS[route.name];
          return (
            <Ionicons
              name={focused ? iconSet.active : iconSet.inactive}
              size={size}
              color={color}
            />
          );
        },
      })}
    >
      <Tab.Screen name="Feed">
        {({ navigation }) => (
          <HomeScreen
            controller={controller}
            onEnteredRoom={onEnteredRoom}
            onOpenSearch={() => navigation.navigate("Search", { focusId: Date.now() })}
          />
        )}
      </Tab.Screen>
      {/* Search is reached from the Feed header icon, so it stays out of the tab bar. */}
      <Tab.Screen
        name="Search"
        options={{
          tabBarButton: () => null,
          tabBarItemStyle: { display: "none" },
        }}
      >
        {({ navigation, route }) => (
          <SearchScreen
            controller={controller}
            onEnteredRoom={onEnteredRoom}
            initialQuery={route.params?.initialQuery}
            submitId={route.params?.submitId}
            focusId={route.params?.focusId}
            onBack={() => navigation.navigate("Feed")}
          />
        )}
      </Tab.Screen>
      <Tab.Screen name="Library">
        {({ navigation }) => (
          <LibraryScreen
            controller={controller}
            recentMedia={recentMedia}
            onEnteredRoom={onEnteredRoom}
            onClearHistory={onClearRecentMedia}
            onBrowseFeed={() => navigation.navigate("Feed")}
          />
        )}
      </Tab.Screen>
      <Tab.Screen name="Settings">
        {() => (
          <SettingsScreen displayName={displayName} onUpdateDisplayName={onUpdateDisplayName} />
        )}
      </Tab.Screen>
    </Tab.Navigator>
  );
}
