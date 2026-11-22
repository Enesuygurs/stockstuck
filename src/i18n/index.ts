/**
 * Minimal, type-safe i18n.
 *
 * Each feature owns a dictionary in ./locales/<feature>.ts created with `defineMessages`:
 *
 *   export default defineMessages(
 *     { title: 'Portföy', held: '{count} pozisyon' },          // Turkish (source of the keys)
 *     { title: 'Portfolio', held: '{count} positions' },        // English (must have the same keys)
 *   );
 *
 * and a component reads it with `const t = useT(messages)`; `t('held', { count: 3 })`.
 * A missing English key is a compile error; at runtime a missing key falls back to Turkish.
 */
import { useCallback } from 'react';
import { useApp } from '../context/AppContext';

export type Language = 'tr' | 'en';

export interface Messages<K extends string> {
  tr: Record<K, string>;
  en: Record<K, string>;
}

export function defineMessages<const T extends Record<string, string>>(
  tr: T,
  en: { [K in keyof T]: string },
): Messages<Extract<keyof T, string>> {
  return { tr, en } as Messages<Extract<keyof T, string>>;
}

export type Vars = Record<string, string | number | null | undefined>;

export function interpolate(template: string, vars?: Vars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const v = vars[name];
    return v === undefined || v === null ? match : String(v);
  });
}

export function translate<K extends string>(messages: Messages<K>, language: Language, key: K, vars?: Vars): string {
  const template = messages[language]?.[key] ?? messages.tr[key] ?? key;
  return interpolate(template, vars);
}

export type TFunction<K extends string> = (key: K, vars?: Vars) => string;

/** Returns a translator bound to the current UI language. */
export function useT<K extends string>(messages: Messages<K>): TFunction<K> {
  const { language } = useApp();
  return useCallback((key: K, vars?: Vars) => translate(messages, language, key, vars), [messages, language]);
}

/** Picks between inline TR/EN strings (for one-off text that has no dictionary yet). */
export function pick(language: Language, tr: string, en: string): string {
  return language === 'tr' ? tr : en;
}

export function detectInitialLanguage(): Language {
  try {
    const saved = localStorage.getItem('stockstuck_lang');
    if (saved === 'tr' || saved === 'en') return saved;
  } catch {
    // storage unavailable
  }
  if (typeof navigator !== 'undefined' && navigator.language && !navigator.language.toLowerCase().startsWith('tr')) return 'en';
  return 'tr';
}
