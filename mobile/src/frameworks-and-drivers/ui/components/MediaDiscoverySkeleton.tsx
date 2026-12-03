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
      <View className="gap-3">
        <View className="flex-row items-center justify-between">
          <View className="h-5 w-28 rounded-lg bg-[#1E1C33]" />
          <View className="h-3.5 w-20 rounded-full bg-[#19172B]" />
        </View>
        <View className="h-[190px] rounded-2xl bg-[#161526] border border-[#24223B] p-4 justify-between">
          <View className="flex-row items-center justify-between">
            <View className="h-6 w-28 rounded-full bg-[#241F40]" />
            <View className="h-6 w-12 rounded-full bg-[#241F40]" />
          </View>
          <View className="flex-row items-end justify-between gap-3">
            <View className="flex-1 gap-2">
              <View className="h-5 w-4/5 rounded-lg bg-[#262242]" />
              <View className="h-4 w-3/5 rounded-lg bg-[#1E1C36]" />
            </View>
            <View className="h-10 w-24 rounded-full bg-[#2E2554]" />
          </View>
        </View>
      </View>

      {/* Songs Carousel Skeleton */}
      {showSongs ? (
        <View className="gap-3">
          <View className="flex-row items-center justify-between">
            <View className="h-5 w-20 rounded-lg bg-[#1E1C33]" />
            <View className="h-3.5 w-16 rounded-full bg-[#19172B]" />
          </View>
          <ScrollView
            horizontal
            scrollEnabled={false}
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="gap-3"
          >
            {[0, 1, 2].map((idx) => (
              <View key={`song_sk_${idx}`} className="w-[144px] gap-2">
                <View className="w-[144px] h-[144px] rounded-2xl bg-[#19172B] border border-[#24223B]" />
                <View className="h-3.5 w-4/5 rounded-full bg-[#221F3B]" />
                <View className="h-3 w-1/2 rounded-full bg-[#1A1830]" />
              </View>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {/* YouTube Videos Carousel Skeleton */}
      {showYoutube ? (
        <View className="gap-3">
          <View className="flex-row items-center justify-between">
            <View className="h-5 w-36 rounded-lg bg-[#1E1C33]" />
            <View className="h-3.5 w-16 rounded-full bg-[#19172B]" />
          </View>
          <ScrollView
            horizontal
            scrollEnabled={false}
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="gap-3"
          >
            {[0, 1].map((idx) => (
              <View key={`yt_sk_${idx}`} className="w-[228px] gap-2">
                <View className="w-[228px] h-[128px] rounded-2xl bg-[#19172B] border border-[#24223B]" />
                <View className="h-3.5 w-4/5 rounded-full bg-[#221F3B]" />
                <View className="h-3 w-1/3 rounded-full bg-[#1A1830]" />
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
          className="flex-row items-center gap-3 p-2.5 rounded-2xl bg-[#171726] border border-[#242438]"
        >
          <View className="w-11 h-11 rounded-xl bg-[#241F40]" />
          <View className="flex-1 gap-2">
            <View className="h-3.5 w-3/4 rounded-full bg-[#241F40]" />
            <View className="h-2.5 w-1/3 rounded-full bg-[#1D1B34]" />
          </View>
          <View className="h-8 w-16 rounded-xl bg-[#262044]" />
        </View>
      ))}
    </Animated.View>
  );
}
