import React, { memo } from '../../../lib/teact/teact';

import type { ApiMessage } from '../../../api/types';

import { formatDateAtTime } from '../../../util/dates/dateFormat';

import useLang from '../../../hooks/useLang';

import MenuItem from '../../ui/MenuItem';
import Skeleton from '../../ui/placeholder/Skeleton';

import styles from './TimeMenuItem.module.scss';

type OwnProps = {
  message: ApiMessage;
};

function LastEditTimeMenuItem({
  message,
}: OwnProps) {
  const lang = useLang();
  const { editDate } = message;
  const shouldRenderSkeleton = !editDate;

  return (
    <MenuItem icon="clock-edit" className={styles.item}>
      {shouldRenderSkeleton ? <Skeleton className={styles.skeleton} /> : Boolean(editDate)
        && lang('ChatPrivateMessageEditTimestampDate', { date: formatDateAtTime(lang, editDate * 1000) })}
    </MenuItem>
  );
}

export default memo(LastEditTimeMenuItem);
