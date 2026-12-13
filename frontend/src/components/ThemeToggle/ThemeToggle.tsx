'use client';
import { useSyncExternalStore } from 'react';
import css from '../shared/Layout.module.css';

const STORAGE_KEY = 'kateryna-theme';
const listeners = new Set<() => void>();
const isDark = () => document.documentElement.dataset.theme === 'dark';
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

let pendingSave = false;

function saveTheme() {
  if (!pendingSave) return;
  pendingSave = false;
  window.removeEventListener('pagehide', saveTheme);
  try {
    localStorage.setItem(STORAGE_KEY, isDark() ? 'dark' : 'light');
  } catch {}
}

function setTheme(theme: 'light' | 'dark') {
  document.documentElement.dataset.theme = theme;
  listeners.forEach(listener => listener());
  if (pendingSave) return;
  pendingSave = true;
  window.addEventListener('pagehide', saveTheme);
  // Let the browser paint first and persist only the latest selection.
  requestAnimationFrame(() => window.setTimeout(saveTheme, 0));
}

export default function ThemeToggle({
  iconOnly = false,
  className,
}: { iconOnly?: boolean; className?: string }) {
  const dark = useSyncExternalStore(subscribe, isDark, () => false);
  return (
    <button
      type="button"
      className={className ? `${css.themeToggle} ${className}` : css.themeToggle}
      aria-label={dark ? 'Увімкнути світлу тему' : 'Увімкнути темну тему'}
      title={dark ? 'Світла тема' : 'Темна тема'}
      onClick={() => setTheme(dark ? 'light' : 'dark')}
    >
      <span aria-hidden="true">{dark ? '☀' : '☾'}</span>
      {!iconOnly && <span className={css.themeLabel}>Тема</span>}
    </button>
  );
}
