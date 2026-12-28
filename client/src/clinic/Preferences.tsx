import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Languages, Moon, Sun } from 'lucide-react';

const Language = createContext({ hindi: false, toggle: () => {} });
export function useLanguage() {
  const { hindi } = useContext(Language);
  return (english: string, translation: string) => (hindi ? translation : english);
}
export function Preferences({ children }: { children: ReactNode }) {
  const [hindi, setHindi] = useState(() => localStorage.getItem('healthsync-language') === 'hi');
  useEffect(() => {
    const locale = hindi ? 'hi' : 'en';
    document.documentElement.lang = locale;
    localStorage.setItem('healthsync-language', locale);
  }, [hindi]);
  return (
    <Language.Provider value={{ hindi, toggle: () => setHindi(!hindi) }}>{children}</Language.Provider>
  );
}
export function LanguageControl() {
  const { hindi, toggle } = useContext(Language);
  return (
    <button
      className="lang"
      onClick={toggle}
      title="English / हिन्दी · Home, sign-in and navigation"
      aria-label={hindi ? 'Use English navigation' : 'Use Hindi navigation'}
    >
      <Languages />
      {hindi ? 'हिं' : 'EN'}
    </button>
  );
}
export function DisplayControls() {
  const [light, setLight] = useState(() => localStorage.getItem('healthsync-theme') === 'light');
  useEffect(() => {
    const theme = light ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('healthsync-theme', theme);
  }, [light]);
  const label = 'Switch to ' + (light ? 'dark' : 'light') + ' mode';
  return (
    <>
      <LanguageControl />
      <button
        className="icon theme-toggle"
        onClick={() => setLight(!light)}
        aria-label={label}
        title={label}
      >
        {light ? <Moon /> : <Sun />}
      </button>
    </>
  );
}
