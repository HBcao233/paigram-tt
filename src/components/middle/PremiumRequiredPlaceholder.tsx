import React, { memo } from '../../lib/teact/teact';
import { getActions, withGlobal } from '../../global';

import { getUserFirstOrLastName } from '../../global/helpers';
import { selectUser } from '../../global/selectors';

import useLastCallback from '../../hooks/useLastCallback';
import useLang from '../../hooks/useLang';

import Link from '../ui/Link';

type OwnProps = {
  userId: string;
};

type StateProps = {
  userName?: string;
};

function PremiumRequiredPlaceholder({ userName }: StateProps) {
  const lang = useLang();
  const { openPremiumModal } = getActions();

  const handleOpenPremiumModal = useLastCallback(() => openPremiumModal());

  return (
    <div>
      <div>{lang('ChatMessagingRestrictedPlaceholder', { user: userName })}</div>
      <Link isPrimary onClick={handleOpenPremiumModal}>{lang('ChatMessagingRestrictedPlaceholderAction')}</Link>
    </div>
  );
}

export default memo(withGlobal<OwnProps>(
  (global, { userId }): StateProps => {
    const user = selectUser(global, userId);

    return {
      userName: getUserFirstOrLastName(user),
    };
  },
)(PremiumRequiredPlaceholder));
