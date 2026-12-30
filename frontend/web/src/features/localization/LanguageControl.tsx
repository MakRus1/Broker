import { PreferenceMenu } from '../../shared/ui/PreferenceMenu';
import { useLocalization } from './Localization';
export function LanguageControl() {
  const { translate, preference, setPreference } = useLocalization();

  return (
    <PreferenceMenu
      title={translate('language.title')}
      value={preference}
      onChange={setPreference}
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
          <circle cx="12" cy="12" r="9" />
          <ellipse cx="12" cy="12" rx="4" ry="9" />
          <path d="M3 12h18" />
        </svg>
      }
      options={[
        { value: 'auto', label: translate('language.auto') },
        { value: 'ru', label: 'Русский' },
        { value: 'en', label: 'English' },
      ]}
    />
  );
}
