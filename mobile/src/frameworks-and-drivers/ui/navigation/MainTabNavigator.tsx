import React from "react";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { Ionicons } from "@expo/vector-icons";
import type { MediaItem, RoomSession } from "@enterprise/entities";
import type { RoomController } from "@interface/controllers/room.controller";
import { HomeScreen } from "../screens/HomeScreen";
import { SearchScreen } from "../screens/SearchScreen";
import { LibraryScreen } from "../screens/LibraryScreen";
import { SettingsScreen } from "../screens/SettingsScreen";

export type MainTabParamList = {
  Feed: undefined;
  Search: { initialQuery?: string; submitId?: number } | undefined;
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
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: "#8B5CF6",
        tabBarInactiveTintColor: "#74748A",
        tabBarStyle: {
          backgroundColor: "#101018",
          borderTopColor: "#202030",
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
            onSubmitSearch={(query) =>
              navigation.navigate("Search", { initialQuery: query, submitId: Date.now() })
            }
          />
        )}
      </Tab.Screen>
      <Tab.Screen name="Search">
        {({ route }) => (
          <SearchScreen
            controller={controller}
            onEnteredRoom={onEnteredRoom}
            initialQuery={route.params?.initialQuery}
            submitId={route.params?.submitId}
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
          <SettingsScreen
            controller={controller}
            displayName={displayName}
            onUpdateDisplayName={onUpdateDisplayName}
          />
        )}
      </Tab.Screen>
    </Tab.Navigator>
  );
}
