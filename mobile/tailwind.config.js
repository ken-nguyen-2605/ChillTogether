// Brand colors live in palette.json so TypeScript code (icon colors, tints) can share them.
const palette = require("./src/frameworks-and-drivers/ui/theme/palette.json");

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./App.{js,jsx,ts,tsx}", "./src/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        primary: palette.primary,
      },
    },
  },
  plugins: [],
};
