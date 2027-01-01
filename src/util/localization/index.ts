import type { TeactNode } from '../../lib/teact/teact';

import type {
  ApiLanguage,
  CachedLangData,
  LangPack,
  LangPackStringValue,
} from '../../api/types';
import type { LangKey, LangVariable } from '../../types/language';
import type { TimeFormat } from '../../types';
import {
  type AdvancedLangFnOptions,
  type AdvancedLangFnOptionsWithPlural,
  type AdvancedLangFnParameters,
  areAdvancedLangFnOptions,
  isDeletedLangString,
  isPluralLangString,
  type LangFn,
  type LangFnOptions,
  type LangFnOptionsWithPlural,
  type LangFnParameters,
  type LangFormatters,
  type RegularLangFnParameters,
} from './types';

import { DEBUG, LANG_PACK } from '../../config';
import { callApi } from '../../api/gramjs';
import renderText, { type TextFilter } from '../../components/common/helpers/renderText';
import { MAIN_IDB_STORE } from '../browser/idb';
import { getBasicListFormat } from '../browser/intlListFormat';
import { createCallbackManager } from '../callbacks';
import readFallbackStrings from '../data/readFallbackStrings';
import { initialEstablishmentPromise, isCurrentTabMaster } from '../establishMultitabRole';
import { omit, unique } from '../iteratees';
import { notifyLangpackUpdate } from '../multitab';
import { replaceInStringsWithTeact } from '../replaceWithTeact';
import { fastRaf } from '../schedulers';
import { IS_INTL_LIST_FORMAT_SUPPORTED, IS_MULTITAB_SUPPORTED } from '../windowEnvironment';

import Deferred from '../Deferred';
import LimitedMap from '../primitives/LimitedMap';

import initialStrings from '../../assets/localization/initialStrings';

const LANGPACK_STORE_PREFIX = 'langpack-';
const FORMATTERS_FALLBACK_LANG = 'en';

const STRING_CACHE_LIMIT = 400;
const TRANSLATION_CACHE = new LimitedMap<string, string>(STRING_CACHE_LIMIT);

let language: ApiLanguage | undefined;
let formatters: LangFormatters | undefined;
let currentTimeFormat: TimeFormat = '24h';
let languageRequestId = 0;

let langPack: LangPack | undefined;
let fallbackLangPack: LangPack | undefined;

const LEGACY_KEY_ALIASES: Record<string, string> = {
  groupinfolabeladmin: 'ChannelAdmin',
  groupinfolabelowner: 'ChannelCreator',
  groupinfotitle: 'GroupInfoTitle',
  lastseenminutesago: 'LastSeenMinutesAgo',
  timeminutesago: 'TimeMinutesAgo',
  timejustnow: 'TimeJustNow',
  timetodayat: 'TimeTodayAt',
  timeyesterdayat: 'TimeYesterdayAt',
  timeatdate: 'TimeAtDate',
};

function normalizeLangKey(key: string) {
  return key.replace(/^lng_/i, '').replace(/[^a-z0-9]/gi, '').toLowerCase();
}

const normalizedStringsCache = new WeakMap<object, Record<string, LangPackStringValue>>();
function getNormalizedStrings(strings: LangPack['strings']) {
  let normalizedStrings = normalizedStringsCache.get(strings);
  if (!normalizedStrings) {
    normalizedStrings = {};
    Object.entries(strings).forEach(([key, value]) => {
      normalizedStrings![normalizeLangKey(key)] = value;
    });
    normalizedStringsCache.set(strings, normalizedStrings);
  }
  return normalizedStrings;
}

function findLangString(langKey: string) {
  const exactValue = langPack?.strings[langKey]
    || fallbackLangPack?.strings[langKey]
    || initialStrings[langKey as LangKey];
  if (exactValue) return exactValue;

  const normalizedKey = normalizeLangKey(langKey);
  const aliasKey = LEGACY_KEY_ALIASES[normalizedKey];
  if (aliasKey) {
    const aliasValue = langPack?.strings[aliasKey]
      || fallbackLangPack?.strings[aliasKey]
      || getNormalizedStrings(fallbackLangPack?.strings || {})[normalizeLangKey(aliasKey)];
    if (aliasValue) return aliasValue;
  }

  if (langPack) {
    const value = getNormalizedStrings(langPack.strings)[normalizedKey];
    if (value) return value;
  }

  if (fallbackLangPack) {
    const value = getNormalizedStrings(fallbackLangPack.strings)[normalizedKey];
    if (value) return value;
  }

  return undefined;
}

let translationFn = createTranslationFn();

const {
  addCallback,
  removeCallback,
  runCallbacks,
} = createCallbackManager();

let areCallbacksScheduled = false;
function scheduleCallbacks() {
  if (areCallbacksScheduled) return;
  areCallbacksScheduled = true;
  fastRaf(() => {
    runCallbacks();
    areCallbacksScheduled = false;
  });
}

const localizationReady = new Deferred<void>();

function loadCachedLangData(langCode: string) {
  return MAIN_IDB_STORE.get<CachedLangData>(`${LANGPACK_STORE_PREFIX}${langCode}`);
}

function cacheLangData(data: CachedLangData) {
  notifyLangpackUpdate(data.language.langCode);
  return MAIN_IDB_STORE.set(`${LANGPACK_STORE_PREFIX}${data.language.langCode}`, data);
}

let fallbackLoadPromise: Promise<CachedLangData> | undefined;
async function loadFallbackPack() {
  if (fallbackLangPack || fallbackLoadPromise) return;
  fallbackLoadPromise = readFallbackStrings();
  const fallbackData = await fallbackLoadPromise;
  fallbackLangPack = fallbackData.langPack;

  TRANSLATION_CACHE.clear();

  if (!language) {
    updateLanguage(fallbackData.language);
  } else {
    translationFn = createTranslationFn();
    scheduleCallbacks();
  }
}

async function fetchDifference() {
  if (!langPack || !language) {
    if (DEBUG) {
      // eslint-disable-next-line no-console
      console.warn('[Localization] Trying to fetch difference without loaded data');
    }
    return;
  }

  if (IS_MULTITAB_SUPPORTED) {
    await initialEstablishmentPromise;
    if (!isCurrentTabMaster()) return;
  }

  const result = await callApi('fetchLangDifference', {
    langPack: LANG_PACK,
    langCode: langPack.langCode,
    fromVersion: langPack.version,
  });
  if (!result) return;

  applyLangPackDifference(result.version, result.strings, result.keysToRemove);
}

export function applyLangPackDifference(
  version: number, strings: Record<string, LangPackStringValue>, keysToRemove: string[],
) {
  if (!langPack || !language || version === langPack.version) return;

  const newLangPack = {
    ...langPack,
    version,
    strings: {
      ...omit(langPack.strings, keysToRemove),
      ...strings,
    },
  };
  updateLangPack(newLangPack);

  cacheLangData({
    langPack: newLangPack,
    language,
  });
  scheduleCallbacks();
}

function updateLanguage(newLang: ApiLanguage) {
  language = newLang;

  createFormatters();

  translationFn = createTranslationFn();

  scheduleCallbacks();
}

function createFormatters() {
  if (!language) return;
  const langCode = language.pluralCode;
  const listFormatFallback = getBasicListFormat();

  function createListFormat(lang: string, type: 'conjunction' | 'disjunction') {
    return IS_INTL_LIST_FORMAT_SUPPORTED ? new Intl.ListFormat(lang, { type }) : listFormatFallback;
  }

  try {
    formatters = {
      pluralRules: new Intl.PluralRules(langCode),
      region: new Intl.DisplayNames(langCode, { type: 'region' }),
      conjunction: createListFormat(langCode, 'conjunction'),
      disjunction: createListFormat(langCode, 'disjunction'),
      number: new Intl.NumberFormat(langCode),
    };
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn('Failed to create formatters:', e);
    formatters = {
      pluralRules: new Intl.PluralRules(FORMATTERS_FALLBACK_LANG),
      region: new Intl.DisplayNames(FORMATTERS_FALLBACK_LANG, { type: 'region' }),
      conjunction: createListFormat(FORMATTERS_FALLBACK_LANG, 'conjunction'),
      disjunction: createListFormat(FORMATTERS_FALLBACK_LANG, 'disjunction'),
      number: new Intl.NumberFormat(FORMATTERS_FALLBACK_LANG),
    };
  }
}

function updateLangPack(newLangPack: LangPack) {
  langPack = newLangPack;

  TRANSLATION_CACHE.clear();

  scheduleCallbacks();
}

export async function initLocalization(langCode: string, canLoadFromServer?: boolean) {
  if (language) return;

  const cachedData = await loadCachedLangData(langCode);
  if (cachedData) {
    langPack = cachedData.langPack;
    language = cachedData.language;
    createFormatters();

    fetchDifference();
  } else if (canLoadFromServer) {
    await loadAndChangeLanguage(langCode);
  }

  // Always start loading fallback pack in the background. Some languages may not have every string translated.
  loadFallbackPack();

  translationFn = createTranslationFn();
  scheduleCallbacks();
  localizationReady.resolve();
}

export async function refreshFromCache(langCode: string) {
  if (isCurrentTabMaster()) return;

  const cachedData = await loadCachedLangData(langCode);
  if (cachedData) {
    updateLangPack(cachedData.langPack);
    updateLanguage(cachedData.language);
  }
}

export async function loadAndChangeLanguage(langCode: string, shouldCheckCache?: boolean): Promise<boolean> {
  const requestId = ++languageRequestId;

  if (shouldCheckCache) { // Can be removed when old lang provider is phased out. Cache is checked in `initLocalization`.
    const cachedData = await loadCachedLangData(langCode);
    if (requestId !== languageRequestId) return false;
    if (cachedData) {
      return applyLanguageChange(cachedData.language, requestId);
    }
  }

  if (IS_MULTITAB_SUPPORTED) {
    await initialEstablishmentPromise;
    if (requestId !== languageRequestId) return false;
    if (!isCurrentTabMaster()) return false;
  }

  const remoteLanguage = await callApi('fetchLanguage', {
    langPack: LANG_PACK,
    langCode,
  });
  if (requestId !== languageRequestId) return false;

  if (!remoteLanguage) {
    if (DEBUG) {
      // eslint-disable-next-line no-console
      console.warn('Failed to fetch language', langCode);
    }
    return false;
  }

  return applyLanguageChange(remoteLanguage, requestId);
}

export function requestLangPackDifference(langCode: string) {
  if (language?.langCode !== langCode) return;
  fetchDifference();
}

export function changeLanguage(newLanguage: ApiLanguage): Promise<boolean> {
  const requestId = ++languageRequestId;
  return applyLanguageChange(newLanguage, requestId);
}

async function applyLanguageChange(newLanguage: ApiLanguage, requestId: number): Promise<boolean> {
  if (requestId !== languageRequestId) return false;
  if (langPack && language?.langCode === newLanguage.langCode) return true;

  const cachedData = await loadCachedLangData(newLanguage.langCode);
  if (requestId !== languageRequestId) return false;
  if (cachedData) {
    updateLangPack(cachedData.langPack);
    updateLanguage(cachedData.language);

    fetchDifference();
  } else {
    if (IS_MULTITAB_SUPPORTED) {
      await initialEstablishmentPromise;
      if (requestId !== languageRequestId) return false;
      if (!isCurrentTabMaster()) return false;
    }
    const remoteLangPack = await callApi('fetchLangPack', {
      langPack: LANG_PACK,
      langCode: newLanguage.langCode,
    });
    if (requestId !== languageRequestId) return false;
    if (!remoteLangPack) {
      // eslint-disable-next-line no-console
      console.warn('Failed to fetch lang pack');
      return false;
    }

    updateLangPack({
      langCode: newLanguage.langCode,
      version: remoteLangPack.version,
      strings: remoteLangPack.strings,
    });
    updateLanguage(newLanguage);

    cacheLangData({
      langPack: langPack!,
      language: newLanguage,
    });
  }

  document.documentElement.lang = newLanguage.baseLangCode || newLanguage.langCode;

  scheduleCallbacks();

  return true;
}

function createTranslationFn(): LangFn {
  const fn: LangFn = ((
    key: LangKey,
    variables: Record<string, unknown> | undefined,
    options: LangFnOptions | AdvancedLangFnOptions | string | undefined,
    legacyPluralValue?: number,
  ) => {
    if (isLegacyLangCall(variables, options, legacyPluralValue)) {
      return processLegacyTranslation(
        key,
        variables as any,
        typeof options === 'string' ? options : undefined,
        legacyPluralValue,
      );
    }
    if (options && typeof options !== 'string' && areAdvancedLangFnOptions(options)) {
      return processTranslationAdvanced(key, variables as Record<string, TeactNode>, options);
    }
    return processTranslation(key, variables as Record<string, string | number>, options as LangFnOptions | undefined);
  }) as LangFn;
  fn.code = language?.langCode || FORMATTERS_FALLBACK_LANG;
  fn.isRtl = language?.isRtl;
  fn.pluralCode = language?.pluralCode || FORMATTERS_FALLBACK_LANG;
  fn.with = (({ key, variables, options }: LangFnParameters) => {
    if (options && areAdvancedLangFnOptions(options)) {
      return processTranslationAdvanced(key, variables as Record<string, TeactNode | undefined>, options);
    }
    return processTranslation(key, variables as Record<string, LangVariable>, options);
  });
  fn.withRegular = (({ key, variables, options }: RegularLangFnParameters) => {
    return processTranslation(key, variables, options);
  });
  fn.withAdvanced = (({ key, variables, options }: AdvancedLangFnParameters) => {
    return processTranslationAdvanced(key, variables, options);
  });
  fn.region = (code: string) => formatters?.region.of(code);
  fn.conjunction = (list: string[]) => formatters?.conjunction.format(list) || list.join(', ');
  fn.disjunction = (list: string[]) => formatters?.disjunction.format(list) || list.join(', ');
  fn.number = (value: number) => formatters?.number.format(value) || String(value);
  fn.internalFormatters = formatters!;
  fn.languageInfo = language!;
  fn.timeFormat = currentTimeFormat;
  return fn;
}

export function getTranslationFn(): LangFn {
  return translationFn;
}

function getString(langKey: string, count: number) {
  if (!langPack && !fallbackLangPack) {
    loadFallbackPack();
  }

  const langPackStringValue = findLangString(langKey);

  if (!langPackStringValue || isDeletedLangString(langPackStringValue)) return undefined;

  const pluralSuffix = formatters?.pluralRules.select(count) || 'other';

  const string = isPluralLangString(langPackStringValue)
    ? (langPackStringValue[pluralSuffix] || langPackStringValue.other)
    : langPackStringValue;

  return string;
}

export function getLangStringForLegacy(langKey: string, count = 0) {
  return getString(langKey, count);
}

function isLegacyLangCall(variables: unknown, options: unknown, pluralValue?: number) {
  if (pluralValue !== undefined) return true;
  if (typeof options === 'string') return true;
  if (variables === undefined) return false;
  return variables === null || typeof variables !== 'object' || Array.isArray(variables);
}

function formatLegacyValue(value: unknown, format?: string) {
  if (value === undefined || value === null) return '';
  if (format === 'i' && typeof value === 'number') {
    return String(value).replace(/\d(?=(\d{3})+$)/g, '$& ');
  }
  return String(value);
}

function processLegacyTemplate(template: string, value: unknown, format?: string) {
  const values = Array.isArray(value) ? value : [value];
  let valueIndex = 0;

  let result = template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, name: string) => {
    if (value && typeof value === 'object' && !Array.isArray(value) && name in value) {
      return formatLegacyValue((value as Record<string, unknown>)[name], format);
    }
    const nextValue = values[valueIndex++];
    return nextValue === undefined ? match : formatLegacyValue(nextValue, format);
  });

  valueIndex = 0;
  result = result.replace(/%\d?\$?[sdf@]/g, () => {
    const nextValue = values[valueIndex++];
    return nextValue === undefined ? '' : formatLegacyValue(nextValue, format);
  });

  return result;
}

function processLegacyTranslation(
  langKey: LangKey,
  value?: unknown,
  format?: string,
  pluralValue?: number,
) {
  const count = pluralValue ?? (typeof value === 'number' ? value : 0);
  const template = getString(langKey, count);
  if (!template) {
    const parts = String(langKey).split('.');
    return parts[parts.length - 1];
  }
  if (value === undefined) return template;
  return processLegacyTemplate(template, value, format);
}

export function oldTranslate(key: string, value?: any, format?: 'i', pluralValue?: number) {
  return (getTranslationFn() as unknown as (...a: any[]) => string)(key, value, format, pluralValue);
}

export async function oldSetLanguage(langCode: string, callback?: () => void, _withFallback = false) {
  const isSuccess = await loadAndChangeLanguage(langCode, true);
  if (!isSuccess) {
    // A newer request may have already applied the same language.
    return getTranslationFn().code === langCode;
  }

  callback?.();
  return true;
}

export function setTimeFormat(timeFormat: TimeFormat) {
  if (timeFormat === currentTimeFormat) return;
  currentTimeFormat = timeFormat;
  translationFn = createTranslationFn();
  scheduleCallbacks();
}

function processTranslation(
  langKey: LangKey,
  variables?: Record<string, LangVariable | RegularLangFnParameters>,
  options?: LangFnOptions | LangFnOptionsWithPlural,
): string {
  const cacheKey = `${langKey}-${JSON.stringify(variables)}-${JSON.stringify(options)}`;
  if (TRANSLATION_CACHE.has(cacheKey)) {
    return TRANSLATION_CACHE.get(cacheKey)!;
  }

  const pluralValue = options && 'pluralValue' in options ? Number(options.pluralValue) : 0;
  const string = getString(langKey, pluralValue);

  if (!string) return langKey;

  const variableEntries = variables ? Object.entries(variables) : [];
  const finalString = variableEntries.reduce((result, [key, value]) => {
    if (value === undefined) return result;
    if (typeof value === 'object') { // Allow recursive variables in basic `lang.with`
      value = processTranslation(value.key, value.variables, value.options);
    }

    const valueAsString = Number.isFinite(value) ? formatters!.number.format(value as number) : String(value);
    return result.replace(`{${key}}`, valueAsString);
  }, string);

  TRANSLATION_CACHE.set(cacheKey, finalString);

  return finalString;
}

function processTranslationAdvanced(
  langKey: LangKey,
  variables?: Record<string, TeactNode | undefined>,
  options?: AdvancedLangFnOptions | AdvancedLangFnOptionsWithPlural,
): TeactNode {
  const pluralValue = options && 'pluralValue' in options ? Number(options.pluralValue) : 0;
  const string = getString(langKey, pluralValue);
  if (!string) return langKey;

  const variableEntries = variables ? Object.entries(variables) : [];

  let tempResult: TeactNode = [string];
  if (options?.specialReplacement) {
    const specialReplacements = Object.entries(options.specialReplacement);
    tempResult = specialReplacements.reduce((acc, [key, value]) => {
      return replaceInStringsWithTeact(acc, key, value);
    }, tempResult);
  }

  const withRenderText = options?.withMarkdown || options?.renderTextFilters;

  if (withRenderText) {
    const filters = options?.withMarkdown
      ? unique((options.renderTextFilters || []).concat(['simple_markdown', 'emoji']) as TextFilter[])
      : options.renderTextFilters;

    return tempResult.flatMap((curr: TeactNode) => {
      if (typeof curr !== 'string') {
        return curr;
      }

      return renderText(curr, filters, {
        markdownPostProcessor: (part: string) => {
          return variableEntries.reduce((result, [key, value]): TeactNode[] => {
            if (value === undefined) return result;

            const preparedValue = Number.isFinite(value) ? formatters!.number.format(value as number) : value;
            return replaceInStringsWithTeact(result, `{${key}}`, preparedValue);
          }, [part] as TeactNode[]);
        },
      });
    });
  }

  return variableEntries.reduce((result, [key, value]): TeactNode[] => {
    if (value === undefined) return result;

    const preparedValue = Number.isFinite(value) ? formatters!.number.format(value as number) : value;
    return replaceInStringsWithTeact(result, `{${key}}`, preparedValue);
  }, tempResult);
}

export const localizationReadyPromise = localizationReady.promise;

export {
  addCallback as addLocalizationCallback,
  removeCallback as removeLocalizationCallback,
};

export type {
  LangFn,
  LangFnParameters,
  RegularLangFnParameters,
  AdvancedLangFnParameters,
};
