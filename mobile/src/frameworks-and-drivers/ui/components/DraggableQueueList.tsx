import React, { useCallback, useLayoutEffect, useMemo } from "react";
import { Image, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import type { QueueItem, RoomMode } from "@enterprise/entities";
import { formatDuration } from "./MediaDiscoverySections";
import { useTheme } from "../theme/ThemeProvider";

type RowPanGesture = ReturnType<typeof Gesture.Pan>;

/** Rows are a fixed height so a drag offset maps straight to a target index. */
export const QUEUE_ROW_HEIGHT = 68;
const SHIFT_ANIMATION = { duration: 140 };

function getRequesterLabel(requesterId: string, currentUserId: string): string {
  if (requesterId === currentUserId || requesterId === "You") {
    return "You";
  }
  return "Room member";
}

/** Older queue rows have no stored thumbnail; YouTube ones can still be derived from the id. */
function thumbnailFor(item: QueueItem): string | null {
  if (item.thumbnailUrl) {
    return item.thumbnailUrl;
  }
  if (item.mediaId.startsWith("yt_")) {
    return `https://i.ytimg.com/vi/${item.mediaId.slice(3)}/mqdefault.jpg`;
  }
  return null;
}

interface DraggableQueueRowProps {
  item: QueueItem;
  index: number;
  mode: RoomMode;
  requesterLabel: string;
  showHandle: boolean;
  panGesture: RowPanGesture;
  activeIndex: SharedValue<number>;
  targetIndex: SharedValue<number>;
  dragTranslationY: SharedValue<number>;
}

function DraggableQueueRow({
  item,
  index,
  mode,
  requesterLabel,
  showHandle,
  panGesture,
  activeIndex,
  targetIndex,
  dragTranslationY,
}: DraggableQueueRowProps): React.JSX.Element {
  const { colors: theme } = useTheme();
  const isVideo = mode === "YOUTUBE";
  const thumbnail = thumbnailFor(item);
  const activeBackground = theme.surface2;

  const animatedRowStyle = useAnimatedStyle(() => {
    const active = activeIndex.value;
    if (active === index) {
      // The dragged row follows the finger 1:1 (no spring, no scale) so nothing wobbles.
      return {
        transform: [{ translateY: dragTranslationY.value }],
        zIndex: 10,
        backgroundColor: activeBackground,
      };
    }
    if (active < 0) {
      // Not dragging (or the new order just landed): sit exactly in the layout slot, no animation.
      return { transform: [{ translateY: 0 }], zIndex: 0, backgroundColor: "transparent" };
    }
    const target = targetIndex.value;
    let offsetY = 0;
    if (active < index && target >= index) {
      offsetY = -QUEUE_ROW_HEIGHT;
    } else if (active > index && target <= index) {
      offsetY = QUEUE_ROW_HEIGHT;
    }
    return {
      transform: [{ translateY: withTiming(offsetY, SHIFT_ANIMATION) }],
      zIndex: 0,
      backgroundColor: "transparent",
    };
  });

  const meta = [
    requesterLabel === "You" ? "Added by you" : `Added by ${requesterLabel.toLowerCase()}`,
  ];
  if (item.durationMs > 0) {
    meta.push(formatDuration(item.durationMs));
  }

  return (
    <Animated.View
      testID={`queue-row-${index}`}
      style={[{ height: QUEUE_ROW_HEIGHT }, animatedRowStyle]}
      className="flex-row items-center gap-3 rounded-xl px-1"
    >
      <View
        className={`${
          isVideo ? "w-[88px] h-[50px]" : "w-12 h-12"
        } rounded-lg bg-surface-2 overflow-hidden items-center justify-center`}
      >
        {thumbnail ? (
          <Image source={{ uri: thumbnail }} className="w-full h-full" resizeMode="cover" />
        ) : (
          <Ionicons
            name={isVideo ? "logo-youtube" : "musical-notes"}
            size={18}
            color={theme.fgSubtle}
          />
        )}
      </View>

      <View className="flex-1 gap-0.5">
        <Text
          className="text-[14px] leading-[19px] font-semibold text-fg"
          numberOfLines={isVideo ? 2 : 1}
        >
          {item.title}
        </Text>
        <Text className="text-xs text-fg-subtle" numberOfLines={1}>
          {meta.join(" · ")}
        </Text>
      </View>

      {showHandle ? (
        <GestureDetector gesture={panGesture}>
          <View
            testID={`queue-drag-handle-${index}`}
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={`Reorder ${item.title}`}
            className="w-11 h-11 items-center justify-center"
          >
            <Ionicons name="reorder-three" size={24} color={theme.fgMuted} />
          </View>
        </GestureDetector>
      ) : null}
    </Animated.View>
  );
}

export interface DraggableQueueListProps {
  queue: QueueItem[];
  mode: RoomMode;
  currentUserId: string;
  canReorder: boolean;
  onReorder: (fromIndex: number, toIndex: number) => void;
  onDraggingChange?: (isDragging: boolean) => void;
}

export function DraggableQueueList({
  queue,
  mode,
  currentUserId,
  canReorder,
  onReorder,
  onDraggingChange,
}: DraggableQueueListProps): React.JSX.Element {
  const activeIndex = useSharedValue(-1);
  const targetIndex = useSharedValue(-1);
  const dragTranslationY = useSharedValue(0);
  // Bumped on every drag start, so a late fallback reset never cancels a newer drag.
  const dragGeneration = useSharedValue(0);

  const resetDrag = useCallback(() => {
    activeIndex.set(-1);
    targetIndex.set(-1);
    dragTranslationY.set(0);
  }, [activeIndex, dragTranslationY, targetIndex]);

  // The drag offsets are cleared in the same commit that renders the new order, so rows land in
  // their new slots directly instead of animating back to the old order first.
  const orderKey = queue.map((item) => item.id).join("|");
  useLayoutEffect(() => {
    resetDrag();
  }, [orderKey, resetDrag]);

  const handleDrop = useCallback(
    (from: number, to: number) => {
      onDraggingChange?.(false);
      onReorder(from, to);
      // If the order does not change (request failed / rolled back), still release the rows.
      const generation = dragGeneration.get();
      setTimeout(() => {
        if (dragGeneration.get() === generation) {
          resetDrag();
        }
      }, 400);
    },
    [dragGeneration, onDraggingChange, onReorder, resetDrag],
  );

  const handleDragStart = useCallback(() => {
    onDraggingChange?.(true);
  }, [onDraggingChange]);

  const handleDragCancel = useCallback(() => {
    onDraggingChange?.(false);
  }, [onDraggingChange]);

  const itemCount = queue.length;
  const showHandles = canReorder && itemCount > 1;

  const panGestures = useMemo(
    () =>
      queue.map((_, index) =>
        Gesture.Pan()
          .enabled(showHandles)
          .minDistance(2)
          .onStart(() => {
            dragGeneration.value += 1;
            activeIndex.value = index;
            targetIndex.value = index;
            dragTranslationY.value = 0;
            runOnJS(handleDragStart)();
          })
          .onUpdate((event) => {
            dragTranslationY.value = event.translationY;
            targetIndex.value = Math.max(
              0,
              Math.min(itemCount - 1, index + Math.round(event.translationY / QUEUE_ROW_HEIGHT)),
            );
          })
          .onEnd(() => {
            const from = activeIndex.value;
            const to = targetIndex.value;
            if (from >= 0 && to >= 0 && from !== to) {
              // Keep the rows where they are until the reordered list renders (see orderKey).
              runOnJS(handleDrop)(from, to);
            } else {
              activeIndex.value = -1;
              targetIndex.value = -1;
              dragTranslationY.value = 0;
              runOnJS(handleDragCancel)();
            }
          })
          .onFinalize((_event, success) => {
            if (!success) {
              activeIndex.value = -1;
              targetIndex.value = -1;
              dragTranslationY.value = 0;
              runOnJS(handleDragCancel)();
            }
          }),
      ),
    [
      activeIndex,
      dragGeneration,
      dragTranslationY,
      handleDragCancel,
      handleDragStart,
      handleDrop,
      itemCount,
      queue,
      showHandles,
      targetIndex,
    ],
  );

  return (
    <View>
      {queue.map((item, idx) => (
        <DraggableQueueRow
          key={item.id}
          item={item}
          index={idx}
          mode={mode}
          requesterLabel={getRequesterLabel(item.requesterId, currentUserId)}
          showHandle={showHandles}
          panGesture={panGestures[idx]}
          activeIndex={activeIndex}
          targetIndex={targetIndex}
          dragTranslationY={dragTranslationY}
        />
      ))}
    </View>
  );
}
