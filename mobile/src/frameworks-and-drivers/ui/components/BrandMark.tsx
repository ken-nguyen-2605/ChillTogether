import React from "react";
import { Image } from "react-native";

const brandMark = require("../../../../assets/brand-mark.png");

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
