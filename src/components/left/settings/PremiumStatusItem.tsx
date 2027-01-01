import React, { memo } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import type { ApiPremiumSection } from '../../../api/types';

import useLastCallback from '../../../hooks/useLastCallback';
import useLang from '../../../hooks/useLang';

import StarIcon from '../../common/icons/StarIcon';
import ListItem from '../../ui/ListItem';

type OwnProps = {
  premiumSection?: ApiPremiumSection;
};

function PremiumStatusItem({ premiumSection }: OwnProps) {
  const { openPremiumModal } = getActions();
  const lang = useLang();
  const handleOpenPremiumModal = useLastCallback(() => openPremiumModal({ initialSection: premiumSection }));

  return (
    <div className="settings-item">
      <ListItem
        leftElement={<StarIcon className="icon ListItem-main-icon" type="premium" size="big" />}
        onClick={handleOpenPremiumModal}
      >
        {lang('PrivacyLastSeenPremium')}
      </ListItem>
      <p
        className="settings-item-description-larger premium-info"
        dir={lang.isRtl ? 'rtl' : undefined}
      >
        {lang('MessagesPrivacyPremiumAbout')}
      </p>
    </div>
  );
}

export default memo(PremiumStatusItem);
