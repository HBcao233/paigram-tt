import type { LangCode, TimeFormat } from '../types';

import {
  addLocalizationCallback,
  getLangStringForLegacy,
  getTranslationFn as getNewTranslationFn,
} from './localization';

import { createCallbackManager } from './callbacks';

export interface LangFn {
  (key: string, value?: any, format?: 'i', pluralValue?: number): string;

  isRtl?: boolean;
  code?: LangCode;
  pluralCode?: string;
  langName?: string;
  timeFormat?: TimeFormat;
}

const SUBSTITUTION_REGEX = /%\d?\$?[sdf@]/g;

let currentTimeFormat: TimeFormat | undefined;

const {
  addCallback,
  removeCallback,
  runCallbacks,
} = createCallbackManager();

function formatValue(value: unknown, format?: 'i') {
  if (value === undefined || value === null) return '';
  if (format === 'i' && typeof value === 'number') {
    return String(value).replace(/\d(?=(\d{3})+$)/g, '$& ');
  }
  return String(value);
}

function processTemplate(template: string, value: any, format?: 'i') {
  const values = Array.isArray(value) ? value : [value];
  let valueIndex = 0;

  // New localization strings use named placeholders: {count}, {name}, {time}, ...
  let result = template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, name: string) => {
    if (value && typeof value === 'object' && !Array.isArray(value) && name in value) {
      return formatValue(value[name], format);
    }
    const nextValue = values[valueIndex++];
    return nextValue === undefined ? match : formatValue(nextValue, format);
  });

  // Legacy strings use sprintf-like placeholders: %@, %d, %1$s, ...
  valueIndex = 0;
  result = result.replace(SUBSTITUTION_REGEX, () => {
    const nextValue = values[valueIndex++];
    return nextValue === undefined ? '' : formatValue(nextValue, format);
  });

  return result;
}

function createLangFn(): LangFn {
  const newFn = getNewTranslationFn();
  const fn: LangFn = ((key: string, value?: any, format?: 'i', pluralValue?: number) => {
    const count = pluralValue ?? (typeof value === 'number' ? value : 0);
    const template = getLangStringForLegacy(key, count);

    if (!template) {
      const parts = key.split('.');
      return parts[parts.length - 1];
    }

    if (value === undefined) return template;

    return processTemplate(template, value, format);
  }) as LangFn;

  fn.isRtl = newFn.isRtl;
  fn.code = newFn.code as LangCode;
  fn.pluralCode = newFn.pluralCode;
  fn.timeFormat = currentTimeFormat;
  return fn;
}

let translationFn: LangFn = createLangFn();

addLocalizationCallback(() => {
  translationFn = createLangFn();
  runCallbacks();
});

/**
 * Legacy translation adapter backed by the new localization provider.
 * Kept temporarily so existing components can work while they are migrated to `useLang`.
 */
export function oldTranslate(...args: Parameters<LangFn>) {
  return translationFn(...args);
}

export function getTranslationFn(): LangFn {
  return translationFn;
}

export async function oldSetLanguage(
  langCode: LangCode,
  callback?: NoneToVoidFunction,
  _withFallback = false,
) {
  const { loadAndChangeLanguage } = await import('./localization');
  await loadAndChangeLanguage(langCode, true);
  callback?.();
}

export function setTimeFormat(timeFormat: TimeFormat) {
  if (timeFormat === currentTimeFormat) return;

  currentTimeFormat = timeFormat;
  translationFn = createLangFn();
  runCallbacks();
}

export { addCallback, removeCallback };
