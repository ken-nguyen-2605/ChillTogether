import React, { useEffect, useState } from "react";
import { Animated, ScrollView, View } from "react-native";

export interface MediaDiscoverySkeletonProps {
  filterType?: "ALL" | "SONG" | "YOUTUBE";
}

function usePulseOpacity(): Animated.Value {
  const [opacity] = useState(() => new Animated.Value(0.45));

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.9,
          duration: 700,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0.45,
          duration: 700,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [opacity]);

  return opacity;
}

/**
 * Shimmer skeleton matching MediaDiscoverySections (Top Result + Songs + YouTube carousels).
 */
export function MediaDiscoverySkeleton({
  filterType = "ALL",
}: MediaDiscoverySkeletonProps): React.JSX.Element {
  const pulse = usePulseOpacity();
  const showSongs = filterType === "ALL" || filterType === "SONG";
  const showYoutube = filterType === "ALL" || filterType === "YOUTUBE";

  return (
    <Animated.View testID="media-discovery-skeleton" style={{ opacity: pulse }} className="gap-6">
      {/* Top Result Hero Skeleton */}
      <View className="gap-2.5">
        <View className="h-5 w-28 rounded-lg bg-[#1C1C1C]" />
        <View className="rounded-2xl bg-[#141414] overflow-hidden">
          <View className="h-[172px] w-full bg-[#1C1C1C]" />
          <View className="p-3.5 gap-2">
            <View className="h-4 w-4/5 rounded-lg bg-[#242424]" />
            <View className="h-3 w-1/3 rounded-lg bg-[#1C1C1C]" />
          </View>
        </View>
      </View>

      {/* Songs Carousel Skeleton */}
      {showSongs ? (
        <View className="gap-3">
          <View className="flex-row items-center justify-between">
            <View className="h-5 w-20 rounded-lg bg-[#1C1C1C]" />
            <View className="h-3.5 w-16 rounded-full bg-[#181818]" />
          </View>
          <ScrollView
            horizontal
            scrollEnabled={false}
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="gap-3"
          >
            {[0, 1, 2].map((idx) => (
              <View key={`song_sk_${idx}`} className="w-[144px] gap-2">
                <View className="w-[144px] h-[144px] rounded-2xl bg-[#1C1C1C]" />
                <View className="h-3.5 w-4/5 rounded-full bg-[#242424]" />
                <View className="h-3 w-1/2 rounded-full bg-[#181818]" />
              </View>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {/* YouTube Videos Carousel Skeleton */}
      {showYoutube ? (
        <View className="gap-3">
          <View className="flex-row items-center justify-between">
            <View className="h-5 w-36 rounded-lg bg-[#1C1C1C]" />
            <View className="h-3.5 w-16 rounded-full bg-[#181818]" />
          </View>
          <ScrollView
            horizontal
            scrollEnabled={false}
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="gap-3"
          >
            {[0, 1].map((idx) => (
              <View key={`yt_sk_${idx}`} className="w-[220px] gap-2">
                <View className="w-[220px] h-[124px] rounded-2xl bg-[#1C1C1C]" />
                <View className="h-3.5 w-4/5 rounded-full bg-[#242424]" />
                <View className="h-3 w-1/3 rounded-full bg-[#181818]" />
              </View>
            ))}
          </ScrollView>
        </View>
      ) : null}
    </Animated.View>
  );
}

/**
 * Compact row skeleton for song search inside SharedQueueDrawer.
 */
export function QueueSearchSkeleton(): React.JSX.Element {
  const pulse = usePulseOpacity();
  return (
    <Animated.View testID="queue-search-skeleton" style={{ opacity: pulse }} className="gap-2">
      {[0, 1, 2, 3].map((idx) => (
        <View
          key={`q_sk_${idx}`}
          className="flex-row items-center gap-3 p-2.5 rounded-xl bg-[#161616]"
        >
          <View className="w-11 h-11 rounded-lg bg-[#242424]" />
          <View className="flex-1 gap-2">
            <View className="h-3.5 w-3/4 rounded-full bg-[#242424]" />
            <View className="h-2.5 w-1/3 rounded-full bg-[#1C1C1C]" />
          </View>
          <View className="h-8 w-16 rounded-xl bg-[#242424]" />
        </View>
      ))}
    </Animated.View>
  );
}
