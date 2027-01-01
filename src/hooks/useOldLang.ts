import type { LangCode, TimeFormat } from '../types';

import useLang from './useLang';

interface LegacyLangFn {
  (key: string, value?: any, format?: 'i', pluralValue?: number): string;

  isRtl?: boolean;
  code?: LangCode;
  pluralCode?: string;
  langName?: string;
  timeFormat?: TimeFormat;
}

/**
 * @deprecated Use `useLang` instead.
 */
const useOldLang = (): LegacyLangFn => {
  return useLang() as unknown as LegacyLangFn;
};

export default useOldLang;
