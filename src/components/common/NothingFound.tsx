import type { FC } from '../../lib/teact/teact';
import React, { memo } from '../../lib/teact/teact';

import type { RegularLangKey } from '../../types/language';
import buildClassName from '../../util/buildClassName';
import renderText from './helpers/renderText';

import useLang from '../../hooks/useLang';
import useShowTransitionDeprecated from '../../hooks/useShowTransitionDeprecated';

import './NothingFound.scss';

interface OwnProps {
  text?: string;
  description?: string;
}

const DEFAULT_TEXT = 'Nothing found.';

const NothingFound: FC<OwnProps> = ({ text = DEFAULT_TEXT, description }) => {
  const lang = useLang();
  const { transitionClassNames } = useShowTransitionDeprecated(true);

  return (
    <div className={buildClassName('NothingFound', transitionClassNames, description && 'with-description')}>
      {text}
      {description && <p className="description">{renderText(lang(description as RegularLangKey), ['br'])}</p>}
    </div>
  );
};

export default memo(NothingFound);
