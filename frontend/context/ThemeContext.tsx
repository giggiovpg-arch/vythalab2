import React, { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { THEMES, DEFAULT_THEME_ID, ThemePalette, getTheme } from '../lib/themes';

const STORAGE_KEY = 'fitkeep_theme_id';

interface ThemeContextValue {
  theme: ThemePalette;
  themeId: string;
  setThemeId: (id: string) => Promise<void>;
  themes: ThemePalette[];
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: getTheme(DEFAULT_THEME_ID),
  themeId: DEFAULT_THEME_ID,
  setThemeId: async () => {},
  themes: THEMES,
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [themeId, setThemeIdState] = useState<string>(DEFAULT_THEME_ID);

  useEffect(() => {
    (async () => {
      try {
        const saved = await AsyncStorage.getItem(STORAGE_KEY);
        if (saved) setThemeIdState(saved);
      } catch {}
    })();
  }, []);

  const setThemeId = async (id: string) => {
    setThemeIdState(id);
    try {
      await AsyncStorage.setItem(STORAGE_KEY, id);
    } catch {}
  };

  const theme = getTheme(themeId);

  return (
    <ThemeContext.Provider value={{ theme, themeId, setThemeId, themes: THEMES }}>
      {children}
    </ThemeContext.Provider>
  );
}

export const useTheme = () => useContext(ThemeContext);
