// Colors live in palette.json so TypeScript code (icon colors, tints) can share them.
const palette = require("./src/frameworks-and-drivers/ui/theme/palette.json");

// Light/dark tokens resolve through CSS variables set by ThemeProvider at the app root, so
// `bg-surface`, `text-fg-muted`, `border-line`, ... switch with the selected theme.
const themeTokens = Object.fromEntries(
  Object.keys(palette.themes.dark).map((name) => [
    name,
    `rgb(var(--color-${name}) / <alpha-value>)`,
  ]),
);

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./App.{js,jsx,ts,tsx}", "./src/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        primary: palette.primary,
        ...themeTokens,
      },
    },
  },
  plugins: [],
};
