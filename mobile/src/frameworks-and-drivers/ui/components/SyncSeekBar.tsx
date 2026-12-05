import React, { useRef, useState } from "react";
import { View, type GestureResponderEvent, type LayoutChangeEvent } from "react-native";

/**
 * Layer 4 (Frameworks & Drivers): Touch-friendly synchronized seek bar supporting
 * both tap-to-seek and smooth drag scrubbing across YouTube and Music stages.
 */

export interface SyncSeekBarProps {
  positionMs: number;
  durationMs: number;
  disabled?: boolean;
  trackBgClassName?: string;
  onScrubStart?: () => void;
  onScrubPreview?: (previewPositionMs: number) => void;
  onSeekComplete: (targetPositionMs: number) => void;
}

export function SyncSeekBar({
  positionMs,
  durationMs,
  disabled = false,
  trackBgClassName = "bg-white/25",
  onScrubStart,
  onScrubPreview,
  onSeekComplete,
}: SyncSeekBarProps): React.JSX.Element {
  const trackWidthRef = useRef(0);
  const grantXRef = useRef(0);
  const grantPageXRef = useRef(0);
  const latestScrubMsRef = useRef(0);

  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubPositionMs, setScrubPositionMs] = useState<number | null>(null);

  const canSeek = !disabled && durationMs > 0;

  function computeMsFromX(x: number): number {
    const width = trackWidthRef.current;
    if (width <= 0 || durationMs <= 0) {
      return 0;
    }
    const clampedRatio = Math.min(1, Math.max(0, x / width));
    return Math.round(clampedRatio * durationMs);
  }

  function handleLayout(event: LayoutChangeEvent): void {
    trackWidthRef.current = event.nativeEvent.layout.width;
  }

  function handleResponderGrant(event: GestureResponderEvent): void {
    grantXRef.current = event.nativeEvent.locationX;
    grantPageXRef.current = event.nativeEvent.pageX;
    const targetMs = computeMsFromX(grantXRef.current);
    latestScrubMsRef.current = targetMs;
    setIsScrubbing(true);
    setScrubPositionMs(targetMs);
    onScrubStart?.();
    onScrubPreview?.(targetMs);
  }

  function handleResponderMove(event: GestureResponderEvent): void {
    const deltaX = event.nativeEvent.pageX - grantPageXRef.current;
    const targetMs = computeMsFromX(grantXRef.current + deltaX);
    latestScrubMsRef.current = targetMs;
    setScrubPositionMs(targetMs);
    onScrubPreview?.(targetMs);
  }

  function handleResponderRelease(): void {
    const finalMs = latestScrubMsRef.current;
    setIsScrubbing(false);
    setScrubPositionMs(null);
    onSeekComplete(finalMs);
  }

  function handleResponderTerminate(): void {
    setIsScrubbing(false);
    setScrubPositionMs(null);
  }

  const displayedMs = scrubPositionMs ?? positionMs;
  const ratio = durationMs > 0 ? Math.min(1, Math.max(0, displayedMs / durationMs)) : 0;
  const widthPercent = `${Math.round(ratio * 1000) / 10}%` as `${number}%`;

  return (
    <View
      className="h-8 justify-center"
      onLayout={handleLayout}
      onStartShouldSetResponder={() => canSeek}
      onMoveShouldSetResponder={() => canSeek}
      onResponderGrant={handleResponderGrant}
      onResponderMove={handleResponderMove}
      onResponderRelease={handleResponderRelease}
      onResponderTerminate={handleResponderTerminate}
      onResponderTerminationRequest={() => false}
      accessibilityRole="adjustable"
      accessibilityLabel="Playback seek bar"
    >
      <View
        className={`h-1.5 w-full rounded-full ${trackBgClassName} justify-center`}
        pointerEvents="none"
      >
        <View className="h-full bg-[#FF6B4A] rounded-full" style={{ width: widthPercent }} />
        {durationMs > 0 ? (
          <View
            className={`absolute rounded-full bg-white shadow ${
              isScrubbing ? "w-4 h-4 -ml-2" : "w-3 h-3 -ml-1.5"
            }`}
            style={{ left: widthPercent }}
          />
        ) : null}
      </View>
    </View>
  );
}
