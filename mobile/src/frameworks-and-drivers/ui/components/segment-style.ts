import type { TextStyle, ViewStyle } from "react-native";
import type { ThemeColors, ThemePreference } from "../theme/ThemeProvider";

/**
 * Selected / unselected look of a segmented-control option (Light/Dark switch, queue drawer tabs).
 *
 * Applied with plain styles while the className stays constant: toggling NativeWind classes such
 * as `shadow-sm` at runtime froze the JS thread on iOS inside the queue drawer's Modal.
 */
export function segmentStyles(
  selected: boolean,
  scheme: ThemePreference,
  colors: ThemeColors,
): { container: ViewStyle; text: TextStyle } {
  if (!selected) {
    return {
      container: { backgroundColor: "transparent", shadowOpacity: 0, elevation: 0 },
      text: { color: colors.fgMuted },
    };
  }
  // Raised segment: white with a soft shadow in light mode, a lighter gray in dark mode.
  return {
    container:
      scheme === "light"
        ? {
            backgroundColor: colors.surface,
            shadowColor: "#000000",
            shadowOpacity: 0.08,
            shadowRadius: 2,
            shadowOffset: { width: 0, height: 1 },
            elevation: 1,
          }
        : { backgroundColor: colors.surface3, shadowOpacity: 0, elevation: 0 },
    text: { color: colors.fg },
  };
}
