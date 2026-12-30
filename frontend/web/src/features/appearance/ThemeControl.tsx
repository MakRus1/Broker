import { useLocalization } from '../localization/Localization';
import { PreferenceMenu } from '../../shared/ui/PreferenceMenu';
import { useEffect } from 'react';
import { preferenceKey, useRegistryPreference } from '../registry/registryPreferences';
import { usePreferencesSession } from '../preferences/UserPreferences';
import { restoreTheme, resolveTheme, type ThemePreference } from '../../../../shared/theme/theme';

export function ThemeControl() {
  const { translate } = useLocalization();
  const [session] = usePreferencesSession();
  const [theme, setTheme] = useRegistryPreference(
    preferenceKey(session?.subject ?? '', 'appearance', 'theme'),
    'system' as ThemePreference,
    restoreTheme,
  );
  useEffect(() => {
    const system = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      document.documentElement.dataset.theme = resolveTheme(theme, system.matches);
      try {
        localStorage.setItem('broker:theme-preview', theme);
      } catch {
        /* Не мешает переключению. */
      }
    };
    apply();
    system.addEventListener('change', apply);
    return () => system.removeEventListener('change', apply);
  }, [theme]);
  return (
    <PreferenceMenu<ThemePreference>
      title={translate('theme.title')}
      value={theme}
      onChange={setTheme}
      icon={
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="8" />
          <path d="M12 4a8 8 0 0 1 0 16Z" fill="currentColor" stroke="none" />
        </svg>
      }
      options={[
        { value: 'light', label: translate('theme.light') },
        { value: 'dark', label: translate('theme.dark') },
        { value: 'system', label: translate('theme.system') },
      ]}
    />
  );
}
