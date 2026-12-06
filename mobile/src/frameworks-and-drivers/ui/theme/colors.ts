import palette from "./palette.json";

/**
 * Colors. `palette.json` is the single source of truth:
 * - `primary` is the brand color, identical in both themes (`bg-primary`, `bg-primary/15`,
 *   `bg-primary-dark`, `text-primary-foreground` for text on a primary background).
 * - `themes.dark` / `themes.light` hold the UI tokens (`bg-background`, `bg-surface`,
 *   `text-fg-muted`, `border-line`, ...). `tailwind.config.js` maps them to CSS variables that
 *   ThemeProvider swaps at runtime.
 *
 * Prefer the Tailwind classes in `className`. For props that need a raw color string (icon
 * `color`, `placeholderTextColor`, navigation tint), read `useTheme().colors` so the value
 * follows the active theme.
 */
export const colors = { primary: palette.primary };

export type ColorScheme = keyof typeof palette.themes;
export type ThemeTokens = (typeof palette.themes)["dark"];

export const THEMES: Record<ColorScheme, ThemeTokens> = palette.themes;

/** "#FF6B4A" -> "255 107 74" (the channel format `rgb(var(--x) / <alpha-value>)` expects). */
export function hexToRgbChannels(hex: string): string {
  const value = hex.replace("#", "");
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `${r} ${g} ${b}`;
}
