import React, { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import type { QueueItem } from "@enterprise/entities";
import { colors } from "@frameworks/ui/theme/colors";
import { useTheme } from "../theme/ThemeProvider";

type RowPanGesture = ReturnType<typeof Gesture.Pan>;

export const QUEUE_ROW_HEIGHT = 68;
export const QUEUE_ROW_GAP = 8;
const ITEM_STRIDE = QUEUE_ROW_HEIGHT + QUEUE_ROW_GAP;

function getRequesterLabel(requesterId: string, currentUserId: string): string {
  if (requesterId === currentUserId || requesterId === "You") {
    return "You";
  }
  if (requesterId.startsWith("usr_") || requesterId.startsWith("user_")) {
    return "Room Member";
  }
  return requesterId;
}

interface DraggableQueueRowProps {
  item: QueueItem;
  index: number;
  itemCount: number;
  requesterLabel: string;
  canReorder: boolean;
  panGesture: RowPanGesture;
  activeIndex: SharedValue<number>;
  targetIndex: SharedValue<number>;
  dragTranslationY: SharedValue<number>;
}

function DraggableQueueRow({
  item,
  index,
  itemCount,
  requesterLabel,
  canReorder,
  panGesture,
  activeIndex,
  targetIndex,
  dragTranslationY,
}: DraggableQueueRowProps): React.JSX.Element {
  const { colors: theme } = useTheme();
  const animatedRowStyle = useAnimatedStyle(() => {
    const active = activeIndex.value;
    const target = targetIndex.value;

    if (active === index) {
      return {
        transform: [
          { translateY: dragTranslationY.value },
          { scale: withSpring(1.03, { damping: 18, stiffness: 260 }) },
        ],
        zIndex: 100,
        elevation: 10,
        borderColor: colors.primary.DEFAULT,
      };
    }

    let offsetY = 0;
    if (active >= 0) {
      if (active < index && target >= index) {
        offsetY = -ITEM_STRIDE;
      } else if (active > index && target <= index) {
        offsetY = ITEM_STRIDE;
      }
    }

    return {
      transform: [
        { translateY: withSpring(offsetY, { damping: 20, stiffness: 280 }) },
        { scale: withTiming(1, { duration: 120 }) },
      ],
      zIndex: 0,
      elevation: 0,
      borderColor: theme.surface3,
    };
  });

  return (
    <Animated.View
      testID={`queue-row-${index}`}
      style={[
        {
          height: QUEUE_ROW_HEIGHT,
          marginBottom: index < itemCount - 1 ? QUEUE_ROW_GAP : 0,
        },
        animatedRowStyle,
      ]}
      className="flex-row items-center gap-3 px-3 rounded-2xl bg-surface-2 border"
    >
      <View className="w-7 h-7 rounded-lg bg-surface-3 items-center justify-center">
        <Text className="text-xs font-bold text-fg-soft">{index + 1}</Text>
      </View>

      <View className="flex-1 gap-0.5">
        <Text className="text-sm font-semibold text-fg" numberOfLines={1}>
          {item.title}
        </Text>
        <Text className="text-[11px] text-fg-subtle" numberOfLines={1}>
          Added by {requesterLabel}
        </Text>
      </View>

      {canReorder && itemCount > 1 ? (
        <GestureDetector gesture={panGesture}>
          <View
            testID={`queue-drag-handle-${index}`}
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={`Reorder ${item.title}`}
            className="min-w-[44px] min-h-[44px] items-center justify-center rounded-xl bg-surface-2"
          >
            <Ionicons name="reorder-three" size={22} color={theme.fgMuted} />
          </View>
        </GestureDetector>
      ) : (
        <Ionicons name="musical-note" size={16} color={theme.fgFaint} />
      )}
    </Animated.View>
  );
}

export interface DraggableQueueListProps {
  queue: QueueItem[];
  currentUserId: string;
  canReorder: boolean;
  onReorder: (fromIndex: number, toIndex: number) => void;
  onDraggingChange?: (isDragging: boolean) => void;
}

export function DraggableQueueList({
  queue,
  currentUserId,
  canReorder,
  onReorder,
  onDraggingChange,
}: DraggableQueueListProps): React.JSX.Element {
  const activeIndex = useSharedValue(-1);
  const targetIndex = useSharedValue(-1);
  const dragTranslationY = useSharedValue(0);

  const handleDragStart = useCallback(() => {
    onDraggingChange?.(true);
  }, [onDraggingChange]);

  const handleDragEnd = useCallback(() => {
    onDraggingChange?.(false);
  }, [onDraggingChange]);

  const itemCount = queue.length;

  const panGestures = useMemo(
    () =>
      queue.map((_, index) =>
        Gesture.Pan()
          .enabled(canReorder && itemCount > 1)
          .minDistance(2)
          .onStart(() => {
            activeIndex.value = index;
            targetIndex.value = index;
            dragTranslationY.value = 0;
            runOnJS(handleDragStart)();
          })
          .onUpdate((event) => {
            dragTranslationY.value = event.translationY;
            const nextIndex = Math.max(
              0,
              Math.min(itemCount - 1, index + Math.round(event.translationY / ITEM_STRIDE)),
            );
            targetIndex.value = nextIndex;
          })
          .onEnd(() => {
            const from = activeIndex.value;
            const to = targetIndex.value;
            if (from >= 0 && to >= 0 && from !== to) {
              runOnJS(onReorder)(from, to);
            }
          })
          .onFinalize(() => {
            activeIndex.value = -1;
            targetIndex.value = -1;
            dragTranslationY.value = 0;
            runOnJS(handleDragEnd)();
          }),
      ),
    [
      activeIndex,
      canReorder,
      dragTranslationY,
      handleDragEnd,
      handleDragStart,
      itemCount,
      onReorder,
      queue,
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
          itemCount={itemCount}
          requesterLabel={getRequesterLabel(item.requesterId, currentUserId)}
          canReorder={canReorder}
          panGesture={panGestures[idx]}
          activeIndex={activeIndex}
          targetIndex={targetIndex}
          dragTranslationY={dragTranslationY}
        />
      ))}
    </View>
  );
}
