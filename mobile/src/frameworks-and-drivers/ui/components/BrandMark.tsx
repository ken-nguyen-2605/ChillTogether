import React from "react";
import { Image } from "react-native";
import { useTheme } from "../theme/ThemeProvider";

const brandMark = require("../../../../assets/brand-mark.png");
const lockupOnDark = require("../../../../assets/logo-lockup-on-dark.png");
const lockupOnLight = require("../../../../assets/logo-lockup-on-light.png");

/** Lockup artwork is 1600 x 280 (assets/brand/png/logo-lockup-on-*-1600.png). */
const LOCKUP_ASPECT_RATIO = 1600 / 280;

const SIZES = {
  sm: "w-9 h-9",
  lg: "w-14 h-14",
} as const;

/** ChillTogether logo mark: two speech bubbles with a play button (assets/brand/logo-mark.svg). */
export function BrandMark({ size = "sm" }: { size?: keyof typeof SIZES }): React.JSX.Element {
  return (
    <Image
      source={brandMark}
      resizeMode="contain"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className={SIZES[size]}
    />
  );
}

/**
 * Full logo: mark + "chill" (ink/white, follows the theme) + "together" (coral).
 * Source: assets/brand/logo-lockup-on-{dark,light}.svg, rendered at @1x/@2x/@3x for 40 pt.
 */
export function BrandLockup({ height = 30 }: { height?: number }): React.JSX.Element {
  const { scheme } = useTheme();
  return (
    <Image
      source={scheme === "dark" ? lockupOnDark : lockupOnLight}
      resizeMode="contain"
      accessibilityRole="header"
      accessibilityLabel="ChillTogether"
      style={{ height, width: Math.round(height * LOCKUP_ASPECT_RATIO) }}
    />
  );
}
