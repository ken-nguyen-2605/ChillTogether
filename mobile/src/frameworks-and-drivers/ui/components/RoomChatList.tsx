import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  FlatList,
  Keyboard,
  Pressable,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { ChatMessage } from "@enterprise/entities";

export interface RoomChatListProps {
  messages: ChatMessage[];
  currentUserId: string;
  isOffline?: boolean;
  compact?: boolean;
  emptySubtitle?: string;
  onRetryMessage?: (clientMessageId: string) => void;
}

const NEAR_BOTTOM_THRESHOLD_PX = 80;

function formatMessageTime(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

function getSenderDisplayName(msg: ChatMessage, currentUserId: string): string {
  if (msg.senderId === currentUserId || msg.senderId === "You") {
    return "You";
  }
  if (msg.senderName) {
    return msg.senderName;
  }
  if (msg.senderId.startsWith("usr_")) {
    return "Guest";
  }
  return msg.senderId;
}

/** Consecutive non-system messages from the same sender within 5 minutes form one visual group. */
function isSameGroup(a: ChatMessage | null, b: ChatMessage | null): boolean {
  if (!a || !b || a.msgType === "SYSTEM" || b.msgType === "SYSTEM") {
    return false;
  }
  if (a.senderId !== b.senderId) {
    return false;
  }
  const gap = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  return !Number.isNaN(gap) && gap >= 0 && gap <= 5 * 60 * 1000;
}

interface ChatRowProps {
  msg: ChatMessage;
  isOwn: boolean;
  senderLabel: string;
  isOffline: boolean;
  compact: boolean;
  isFirstInGroup: boolean;
  isLastInGroup: boolean;
  onRetryMessage?: (clientMessageId: string) => void;
}

const ChatMessageRow = React.memo(function ChatMessageRow({
  msg,
  isOwn,
  senderLabel,
  isOffline,
  compact,
  isFirstInGroup,
  isLastInGroup,
  onRetryMessage,
}: ChatRowProps): React.JSX.Element {
  const timeLabel = formatMessageTime(msg.createdAt);
  const isPending = msg.syncStatus === "PENDING";
  const isFailed = msg.syncStatus === "FAILED";

  const statusLine = isFailed ? (
    <Pressable
      hitSlop={8}
      className="flex-row items-center gap-1 mt-0.5"
      onPress={() => onRetryMessage?.(msg.clientMessageId)}
    >
      <Ionicons name="alert-circle" size={12} color="#F87171" />
      <Text className="text-[11px] font-semibold text-[#FCA5A5]">Failed · Tap to retry</Text>
    </Pressable>
  ) : isPending ? (
    <Pressable
      hitSlop={8}
      className="flex-row items-center gap-1 mt-0.5"
      onPress={() => onRetryMessage?.(msg.clientMessageId)}
    >
      <Ionicons name="time-outline" size={11} color="#9E9EB8" />
      <Text className="text-[10px] text-[#9E9EB8]">
        {isOffline ? "Queued offline" : "Sending..."}
      </Text>
    </Pressable>
  ) : null;

  if (msg.msgType === "SYSTEM") {
    return (
      <View className="items-center my-1">
        <View className="px-3 py-1 rounded-full bg-[#161624] border border-[#242436]">
          <Text className="text-[11px] text-[#9E9EB8] text-center">{msg.content}</Text>
        </View>
      </View>
    );
  }

  const isReaction = msg.msgType === "REACTION";
  const showHeader = isFirstInGroup;
  const showAvatar = !isOwn && !compact && isLastInGroup;
  const bottomSpacing = isLastInGroup ? (compact ? "mb-2" : "mb-3") : "mb-0.5";

  // Reactions render as a bare emoji (no bubble), like Messenger.
  const body = isReaction ? (
    <Text className={`text-4xl leading-[44px] ${isPending ? "opacity-70" : ""}`}>
      {msg.content}
    </Text>
  ) : (
    <View
      className={`${isOwn ? "max-w-[80%]" : "max-w-[85%]"} ${
        compact ? "px-3.5 py-2" : "px-4 py-2.5"
      } rounded-2xl ${isOwn ? "rounded-br-sm" : "rounded-bl-sm"} ${
        isOwn
          ? isFailed
            ? "bg-[#5B2334] border border-[#EF4444]/60"
            : "bg-[#7C3AED]"
          : "bg-[#1B1B2A]"
      } ${isPending ? "opacity-75" : ""}`}
    >
      <Text className="text-sm text-white leading-5">{msg.content}</Text>
    </View>
  );

  if (isOwn) {
    return (
      <View className={`items-end gap-1 ${bottomSpacing}`}>
        {showHeader ? (
          <Text className="text-[11px] text-[#7B7B94]">
            You{timeLabel ? ` ${timeLabel}` : ""}
          </Text>
        ) : null}
        {body}
        {statusLine}
      </View>
    );
  }

  return (
    <View className={`flex-row items-end gap-2.5 ${bottomSpacing}`}>
      {compact ? null : showAvatar ? (
        <View className="w-7 h-7 rounded-full bg-[#FBBF24] items-center justify-center">
          <Text className="text-xs font-bold text-[#111827]">
            {senderLabel.slice(0, 1).toUpperCase()}
          </Text>
        </View>
      ) : (
        <View className="w-7 h-7" />
      )}
      <View className="flex-1 items-start gap-1">
        {showHeader ? (
          <Text className="text-[11px] text-[#7B7B94]">
            {senderLabel}
            {timeLabel ? ` ${timeLabel}` : ""}
          </Text>
        ) : null}
        {body}
      </View>
    </View>
  );
});

export const RoomChatList = React.memo(function RoomChatList({
  messages,
  currentUserId,
  isOffline = false,
  compact = false,
  emptySubtitle = "Tap a reaction above or send a message below.",
  onRetryMessage,
}: RoomChatListProps): React.JSX.Element {
  const listRef = useRef<FlatList<ChatMessage> | null>(null);
  const isNearBottomRef = useRef(true);
  const prevCountRef = useRef(0);
  const [hasUnreadBelow, setHasUnreadBelow] = useState(false);

  const scrollToBottom = useCallback((animated: boolean) => {
    setHasUnreadBelow(false);
    isNearBottomRef.current = true;
    requestAnimationFrame(() => {
      listRef.current?.scrollToEnd({ animated });
    });
  }, []);

  useEffect(() => {
    const prevCount = prevCountRef.current;
    prevCountRef.current = messages.length;
    if (messages.length === 0) {
      setHasUnreadBelow(false);
      return;
    }

    const lastMessage = messages[messages.length - 1];
    const isOwnLast = lastMessage.senderId === currentUserId || lastMessage.senderId === "You";

    if (prevCount === 0 || isNearBottomRef.current || isOwnLast) {
      scrollToBottom(prevCount > 0);
    } else if (messages.length > prevCount) {
      setHasUnreadBelow(true);
    }
  }, [messages, currentUserId, scrollToBottom]);

  useEffect(() => {
    const sub = Keyboard.addListener("keyboardDidShow", () => {
      if (isNearBottomRef.current && prevCountRef.current > 0) {
        scrollToBottom(true);
      }
    });
    return () => {
      sub.remove();
    };
  }, [scrollToBottom]);

  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, layoutMeasurement, contentSize } = event.nativeEvent;
    const distanceFromBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height);
    const nearBottom = distanceFromBottom <= NEAR_BOTTOM_THRESHOLD_PX;
    isNearBottomRef.current = nearBottom;
    if (nearBottom) {
      setHasUnreadBelow(false);
    }
  }, []);

  const keyExtractor = useCallback((item: ChatMessage) => item.clientMessageId, []);

  const renderItem = useCallback(
    ({ item, index }: { item: ChatMessage; index: number }) => {
      const isOwn = item.senderId === currentUserId || item.senderId === "You";
      const prev = index > 0 ? messages[index - 1] : null;
      const next = index < messages.length - 1 ? messages[index + 1] : null;
      const isFirstInGroup = !isSameGroup(prev, item);
      const isLastInGroup = !isSameGroup(item, next);
      const senderLabel = getSenderDisplayName(item, currentUserId);
      return (
        <ChatMessageRow
          msg={item}
          isOwn={isOwn}
          senderLabel={senderLabel}
          isOffline={isOffline}
          compact={compact}
          isFirstInGroup={isFirstInGroup}
          isLastInGroup={isLastInGroup}
          onRetryMessage={onRetryMessage}
        />
      );
    },
    [compact, currentUserId, isOffline, messages, onRetryMessage],
  );

  return (
    <View className="flex-1 relative">
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        className={compact ? "flex-1 py-2" : "flex-1 py-3"}
        contentContainerStyle={{ paddingBottom: 8, flexGrow: messages.length === 0 ? 1 : 0 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        onScroll={handleScroll}
        scrollEventThrottle={32}
        initialNumToRender={20}
        maxToRenderPerBatch={12}
        windowSize={7}
        removeClippedSubviews
        ListEmptyComponent={
          <View className={compact ? "py-4 items-center gap-1" : "py-6 items-center gap-1"}>
            <Text className="text-sm font-semibold text-white">Say hi to the room</Text>
            <Text className="text-xs text-[#7B7B94] text-center">{emptySubtitle}</Text>
          </View>
        }
      />

      {hasUnreadBelow ? (
        <Pressable
          testID="chat-jump-to-bottom"
          className="self-center absolute bottom-2 px-3.5 py-1.5 rounded-full bg-[#7C3AED] border border-[#A78BFA]/40 flex-row items-center gap-1.5"
          onPress={() => scrollToBottom(true)}
        >
          <Ionicons name="arrow-down" size={13} color="#FFFFFF" />
          <Text className="text-xs font-bold text-white">New messages</Text>
        </Pressable>
      ) : null}
    </View>
  );
});
