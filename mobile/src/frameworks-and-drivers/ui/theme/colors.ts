import palette from "./palette.json";

/**
 * Brand colors. `palette.json` is the single source of truth: `tailwind.config.js` reads it to
 * generate classes (`bg-primary`, `bg-primary/15`, `bg-primary-dark`, ...) and this
 * module exposes the same values for props that need a raw color string (icon `color`,
 * `ActivityIndicator`, navigation tint, `StyleSheet`). Prefer the Tailwind classes in `className`.
 */
export const colors = palette;
