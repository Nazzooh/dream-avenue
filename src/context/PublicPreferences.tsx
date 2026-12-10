import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

type PublicTheme = 'light' | 'dark';
const THEME_KEY = 'da_public_theme';
const MOTION_KEY = 'da_public_motion';

type PublicPreferencesValue = {
  theme: PublicTheme;
  setTheme: (theme: PublicTheme) => void;
  toggleTheme: () => void;
  motionEnabled: boolean;
  setMotionEnabled: (enabled: boolean) => void;
  desktopMotionAllowed: boolean;
};

const PublicPreferencesContext = createContext<PublicPreferencesValue | null>(null);

function storedTheme(): PublicTheme {
  return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
}

export function PublicPreferencesProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<PublicTheme>(storedTheme);
  const [motionPreference, setMotionPreference] = useState(() => localStorage.getItem(MOTION_KEY) !== 'false');
  const [reducedMotion, setReducedMotion] = useState(false);
  const [desktopMotionAllowed, setDesktopMotionAllowed] = useState(false);

  useEffect(() => {
    localStorage.setItem(THEME_KEY, theme);
    document.documentElement.dataset.publicTheme = theme;
  }, [theme]);

  useEffect(() => {
    const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const desktopQuery = window.matchMedia('(hover: hover) and (pointer: fine) and (min-width: 768px)');
    const syncMotionPreferences = () => {
      setReducedMotion(reducedQuery.matches);
      setDesktopMotionAllowed(desktopQuery.matches);
    };
    syncMotionPreferences();
    reducedQuery.addEventListener('change', syncMotionPreferences);
    desktopQuery.addEventListener('change', syncMotionPreferences);
    return () => {
      reducedQuery.removeEventListener('change', syncMotionPreferences);
      desktopQuery.removeEventListener('change', syncMotionPreferences);
    };
  }, []);

  const setMotionEnabled = useCallback((enabled: boolean) => {
    setMotionPreference(enabled);
    localStorage.setItem(MOTION_KEY, String(enabled));
  }, []);

  const value = useMemo(() => ({
    theme,
    setTheme,
    toggleTheme: () => setTheme((current) => current === 'light' ? 'dark' : 'light'),
    motionEnabled: motionPreference && !reducedMotion,
    setMotionEnabled,
    desktopMotionAllowed,
  }), [desktopMotionAllowed, motionPreference, reducedMotion, setMotionEnabled, theme]);

  return <PublicPreferencesContext.Provider value={value}>{children}</PublicPreferencesContext.Provider>;
}

export function usePublicPreferences() {
  const value = useContext(PublicPreferencesContext);
  if (!value) throw new Error('usePublicPreferences must be used within PublicPreferencesProvider');
  return value;
}
