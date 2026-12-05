import { memo } from 'react';
import { type Theme, THEMES, useThemeStore } from '@/components/dashboard/stores/themeStore';
import { IconMoon, IconSun, IconTerminal } from '@/components/ui/icons';
import { cn } from '@/lib/cn';

const THEME_ICONS: Record<Theme, typeof IconSun> = {
  cyber: IconTerminal,
  dark: IconMoon,
  light: IconSun,
};

/** Three-way theme control: every option stays visible, the active one is marked. */
export const ThemeSwitcher = memo(function ThemeSwitcher() {
  const theme = useThemeStore((s) => s.theme);
  const setTheme = useThemeStore((s) => s.setTheme);
  return (
    <div
      role="group"
      aria-label="Theme switcher"
      className="flex gap-0.5 border-t border-line px-2 py-1.5"
    >
      {THEMES.map((option) => {
        const Icon = THEME_ICONS[option.id];
        const active = option.id === theme;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={active}
            title={`${option.label} theme: ${option.description}`}
            onClick={() => setTheme(option.id)}
            className={cn(
              'flex min-h-[28px] min-w-0 flex-1 items-center justify-center gap-1 rounded-sm border px-1 text-[0.786rem] transition-colors',
              'focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent',
              active
                ? 'border-line-cyan bg-surface-active font-semibold text-cyan'
                : 'border-transparent text-muted hover:bg-surface hover:text-fg'
            )}
          >
            <Icon className="size-3.5 shrink-0" />
            {option.label}
          </button>
        );
      })}
    </div>
  );
});
