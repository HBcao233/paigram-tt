import type { ReactNode } from 'react';
import type { FC } from '../../../lib/teact/teact';
import React, { memo } from '../../../lib/teact/teact';

import type {
  ApiBoostStatistics, ApiChannelMonetizationStatistics,
  ApiChannelStatistics, ApiGroupStatistics, ApiPostStatistics,
  StatisticsOverviewItem, StatisticsOverviewPercentage,
} from '../../../api/types';
import type { RegularLangKey } from '../../../types/language';

import buildClassName from '../../../util/buildClassName';
import { formatDateTime, secondsToDate } from '../../../util/localization/dateFormat';
import { formatInteger, formatIntegerCompact } from '../../../util/textFormat';

import useLang from '../../../hooks/useLang';

import Icon from '../../common/icons/Icon';

import styles from './StatisticsOverview.module.scss';

type OverviewFieldKeys<T, V> = {
  [K in keyof T]-?: NonNullable<T[K]> extends V ? K : never;
}[keyof T];

type OverviewCellBase = {
  title: RegularLangKey;
  isApproximate?: boolean;
};

type OverviewPlainCell<T> = OverviewCellBase & {
  name: OverviewFieldKeys<T, number>;
  isPlain: true;
  isPercentage?: undefined;
};

type OverviewPercentageCell<T> = OverviewCellBase & {
  name: OverviewFieldKeys<T, StatisticsOverviewPercentage>;
  isPercentage: true;
  withAbsoluteValue?: boolean;
  isPlain?: undefined;
};

type OverviewItemCell<T> = OverviewCellBase & {
  name: OverviewFieldKeys<T, StatisticsOverviewItem>;
  isPlain?: undefined;
  isPercentage?: undefined;
};

type OverviewCell<T> = OverviewPlainCell<T> | OverviewPercentageCell<T> | OverviewItemCell<T>;

function getOverviewField<T extends object, V>(
  statistics: T,
  key: OverviewFieldKeys<T, V>,
): V {
  return statistics[key] as V;
}

const CHANNEL_OVERVIEW: OverviewCell<ApiChannelStatistics>[][] = [
  [
    { name: 'followers', title: 'ChannelStatsOverviewFollowers' },
    { name: 'enabledNotifications', title: 'ChannelStatsOverviewEnabledNotifications', isPercentage: true },
  ],
  [
    { name: 'viewsPerPost', title: 'ChannelStatsOverviewViewsPerPost' },
    { name: 'viewsPerStory', title: 'ChannelStatsOverviewViewsPerStory' },
  ],
  [
    { name: 'sharesPerPost', title: 'ChannelStatsOverviewSharesPerPost' },
    { name: 'sharesPerStory', title: 'ChannelStatsOverviewSharesPerStory' },
  ],
  [
    { name: 'reactionsPerPost', title: 'ChannelStatsOverviewReactionsPerPost' },
    { name: 'reactionsPerStory', title: 'ChannelStatsOverviewReactionsPerStory' },
  ],
];

const GROUP_OVERVIEW: OverviewCell<ApiGroupStatistics>[][] = [
  [
    { name: 'members', title: 'StatsGroupMembers' },
    { name: 'messages', title: 'StatsGroupMessages' },
  ],
  [
    { name: 'viewers', title: 'StatsGroupViewers' },
    { name: 'posters', title: 'StatsGroupPosters' },
  ],
];

const MESSAGE_OVERVIEW: OverviewCell<ApiPostStatistics>[][] = [
  [
    { name: 'viewsCount', title: 'StatsMessageViews', isPlain: true },
    { name: 'publicForwards', title: 'StatsMessagePublicShares', isPlain: true },
  ],
  [
    { name: 'reactionsCount', title: 'Reactions', isPlain: true },
    {
      name: 'forwardsCount', title: 'StatsMessagePrivateShares', isPlain: true, isApproximate: true,
    },
  ],
];

const STORY_OVERVIEW: OverviewCell<ApiPostStatistics>[][] = [
  [
    { name: 'viewsCount', title: 'ChannelStatsOverviewViews', isPlain: true },
    { name: 'publicForwards', title: 'StatsMessagePublicShares', isPlain: true },
  ],
  [
    { name: 'reactionsCount', title: 'Reactions', isPlain: true },
    { name: 'forwardsCount', title: 'StatsMessagePrivateShares', isPlain: true },
  ],
];

const BOOST_OVERVIEW: OverviewCell<ApiBoostStatistics>[][] = [
  [
    { name: 'level', title: 'StatsBoostsLevel', isPlain: true },
    {
      name: 'premiumSubscribers',
      title: 'StatsBoostsPremiumSubscribers',
      isPercentage: true,
      isApproximate: true,
      withAbsoluteValue: true,
    },
  ],
  [
    { name: 'boosts', title: 'StatsBoostsExistingBoosts', isPlain: true },
    { name: 'remainingBoosts', title: 'StatsBoostsBoostsToLevelUp', isPlain: true },
  ],
];

type StatisticsType = 'channel' | 'group' | 'message' | 'boost' | 'story' | 'monetization';

export type OwnProps = {
  type: StatisticsType;
  title?: string;
  className?: string;
  isToncoin?: boolean;
  statistics:
  ApiChannelStatistics |
  ApiGroupStatistics |
  ApiPostStatistics |
  ApiBoostStatistics |
  ApiChannelMonetizationStatistics;
  subtitle?: ReactNode;
};

const StatisticsOverview: FC<OwnProps> = ({
  title,
  type,
  statistics,
  isToncoin,
  className,
  subtitle,
}) => {
  const lang = useLang();

  const renderOverviewItemValue = ({ change, percentage }: StatisticsOverviewItem) => {
    if (!change) {
      return undefined;
    }

    const isChangeNegative = Number(change) < 0;

    return (
      <span className={buildClassName(styles.value, isChangeNegative && styles.negative)}>
        {isChangeNegative ? `-${formatIntegerCompact(Math.abs(change))}` : `+${formatIntegerCompact(change)}`}
        {percentage && (
          <>
            {' '}
            ({percentage}%)
          </>
        )}
      </span>
    );
  };

  const renderBalanceCell = (balance: number, usdRate: number, text: RegularLangKey) => {
    const [integerTonPart, decimalTonPart] = balance.toFixed(4).split('.');
    const [integerUsdPart, decimalUsdPart] = (balance * usdRate).toFixed(2).split('.');
    return (
      <div>
        <Icon className={styles.toncoin} name="toncoin" />
        <b className={styles.tableValue}>
          {integerTonPart}<span className={styles.decimalPart}>.{decimalTonPart}</span>
        </b>
        {' '}
        <span className={styles.tableHeading}>
          ≈ ${integerUsdPart}<span className={styles.decimalUsdPart}>.{decimalUsdPart}</span>
        </span>
        <h3 className={styles.tableHeading}>{lang(text)}</h3>
      </div>
    );
  };

  const renderSchema = <T extends object>(
    currentStatistics: T,
    schema: ReadonlyArray<ReadonlyArray<OverviewCell<T>>>,
  ) => schema.map((row) => (
    <tr>
      {row.map((cell) => {
        if (cell.isPlain) {
          const field = getOverviewField<T, number>(currentStatistics, cell.name);

          return (
            <td className={styles.tableCell}>
              <b className={styles.tableValue}>
                {`${cell.isApproximate ? '≈' : ''}${formatInteger(field ?? 0)}`}
              </b>
              <h3 className={styles.tableHeading}>{lang(cell.title)}</h3>
            </td>
          );
        }

        if (cell.isPercentage) {
          const field = getOverviewField<T, StatisticsOverviewPercentage>(currentStatistics, cell.name);

          return (
            <td className={styles.tableCell}>
              {cell.withAbsoluteValue && (
                <span className={styles.tableValue}>
                  {`${cell.isApproximate ? '≈' : ''}${formatInteger(field.part)}`}
                </span>
              )}
              <span className={cell.withAbsoluteValue ? styles.tableSecondaryValue : styles.tableValue}>
                {field.percentage}%
              </span>
              <h3 className={styles.tableHeading}>{lang(cell.title)}</h3>
            </td>
          );
        }

        const field = getOverviewField<T, StatisticsOverviewItem>(currentStatistics, cell.name);

        return (
          <td className={styles.tableCell}>
            <b className={styles.tableValue}>
              {formatIntegerCompact(field.current ?? 0)}
            </b>
            {' '}
            {renderOverviewItemValue(field)}
            <h3 className={styles.tableHeading}>{lang(cell.title)}</h3>
          </td>
        );
      })}
    </tr>
  ));

  const renderSchemaByType = () => {
    switch (type) {
      case 'channel':
        return renderSchema(statistics as ApiChannelStatistics, CHANNEL_OVERVIEW);
      case 'group':
        return renderSchema(statistics as ApiGroupStatistics, GROUP_OVERVIEW);
      case 'message':
        return renderSchema(statistics as ApiPostStatistics, MESSAGE_OVERVIEW);
      case 'story':
        return renderSchema(statistics as ApiPostStatistics, STORY_OVERVIEW);
      case 'boost':
        return renderSchema(statistics as ApiBoostStatistics, BOOST_OVERVIEW);
      case 'monetization':
      default:
        return undefined;
    }
  };

  const period = 'period' in statistics ? statistics.period : undefined;
  const balances = 'balances' in statistics ? statistics.balances : undefined;
  const usdRate = 'usdRate' in statistics ? statistics.usdRate : undefined;

  return (
    <div className={buildClassName(styles.root, className)}>
      <div className={styles.header}>
        {title && (
          <div className={styles.title}>
            {title}
          </div>
        )}

        {period && (
          <div className={styles.caption}>
            {formatDateTime(lang, secondsToDate(period.minDate), { date: 'numeric' })}
            {' — '}
            {formatDateTime(lang, secondsToDate(period.maxDate), { date: 'numeric' })}
          </div>
        )}
      </div>

      <table className={styles.table}>
        {isToncoin ? (
          <tr>
            <td className={styles.tableCell}>
              {renderBalanceCell(balances?.availableBalance || 0, usdRate || 0, 'ChannelEarnAvailable')}
              {renderBalanceCell(balances?.currentBalance || 0, usdRate || 0, 'ChannelEarnReward')}
              {renderBalanceCell(balances?.overallRevenue || 0, usdRate || 0, 'ChannelEarnTotal')}
            </td>
          </tr>
        ) : renderSchemaByType()}
      </table>

      {subtitle}
    </div>
  );
};

export default memo(StatisticsOverview);
