import type { LangCode, TimeFormat } from '../types';

import useLang from './useLang';

export interface OldLangFn {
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
const useOldLang = (): OldLangFn => {
  return useLang() as unknown as OldLangFn;
};

export default useOldLang;
