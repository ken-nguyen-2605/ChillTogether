import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { vars } from "nativewind";
import { keyValueStorage } from "../../repositories/local/key-value-storage";
import {
  DEFAULT_THEME_PREFERENCE,
  ThemePreferenceStore,
  type ThemePreference,
} from "../../repositories/local/theme-preference.store";
import { colors as brandColors, hexToRgbChannels, THEMES, type ThemeTokens } from "./colors";

export type { ThemePreference };

type CamelCase<S extends string> = S extends `${infer Head}-${infer Tail}`
  ? `${Head}${Capitalize<CamelCase<Tail>>}`
  : S;

/** Token hex values with camelCase keys (`fg-muted` -> `fgMuted`) plus the brand colors. */
export type ThemeColors = { [K in keyof ThemeTokens as CamelCase<K & string>]: string } & {
  primary: string;
  primaryForeground: string;
};

export interface ThemeContextValue {
  scheme: ThemePreference;
  /** Raw hex values of the active theme, for props that cannot take a className. */
  colors: ThemeColors;
  setScheme: (scheme: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const themeVars = Object.fromEntries(
  Object.entries(THEMES).map(([scheme, tokens]) => [
    scheme,
    vars(
      Object.fromEntries(
        Object.entries(tokens).map(([name, hex]) => [`--color-${name}`, hexToRgbChannels(hex)]),
      ),
    ),
  ]),
) as Record<ThemePreference, ReturnType<typeof vars>>;

const themeColors = Object.fromEntries(
  Object.entries(THEMES).map(([scheme, tokens]) => [
    scheme,
    {
      ...Object.fromEntries(
        Object.entries(tokens).map(([name, hex]) => [
          name.replace(/-(\w)/g, (_, ch: string) => ch.toUpperCase()),
          hex,
        ]),
      ),
      primary: brandColors.primary.DEFAULT,
      primaryForeground: brandColors.primary.foreground,
    },
  ]),
) as Record<ThemePreference, ThemeColors>;

/**
 * App-wide appearance state. The selected scheme's tokens are exposed as CSS variables on the
 * root view (read by Tailwind classes such as `bg-surface`) and as hex values via `useTheme()`.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const store = useMemo(() => new ThemePreferenceStore(keyValueStorage), []);
  const [scheme, setSchemeState] = useState<ThemePreference>(DEFAULT_THEME_PREFERENCE);

  useEffect(() => {
    let active = true;
    void store.load().then((saved) => {
      if (active) setSchemeState(saved);
    });
    return () => {
      active = false;
    };
  }, [store]);

  const setScheme = useCallback(
    (next: ThemePreference) => {
      setSchemeState(next);
      void store.save(next);
    },
    [store],
  );

  const value = useMemo<ThemeContextValue>(
    () => ({
      scheme,
      colors: themeColors[scheme],
      setScheme,
    }),
    [scheme, setScheme],
  );

  return (
    <ThemeContext.Provider value={value}>
      <View style={[{ flex: 1 }, themeVars[scheme]]}>{children}</View>
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) {
    throw new Error("useTheme must be used inside <ThemeProvider>.");
  }
  return value;
}
