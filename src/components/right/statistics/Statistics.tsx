import type { FC } from '../../../lib/teact/teact';
import React, {
  memo, useEffect, useMemo,
  useRef, useState,
} from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type {
  ApiChannelStatistics,
  ApiChat,
  ApiGroupStatistics,
  ApiMessage,
  ApiTypeStory,
  StatisticsGraph,
} from '../../../api/types';
import type { RegularLangKey } from '../../../types/language';

import {
  selectChat,
  selectChatFullInfo,
  selectChatMessages,
  selectPeerStories,
  selectStatistics,
} from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';
import { callApi } from '../../../api/gramjs';

import useForceUpdate from '../../../hooks/useForceUpdate';
import useLang from '../../../hooks/useLang';

import Loading from '../../ui/Loading';
import StatisticsOverview from './StatisticsOverview';
import StatisticsRecentMessage from './StatisticsRecentMessage';
import StatisticsRecentStory from './StatisticsRecentStory';

import styles from './Statistics.module.scss';

type ILovelyChart = { create: Function };
let lovelyChartPromise: Promise<ILovelyChart>;
let LovelyChart: ILovelyChart;

async function ensureLovelyChart() {
  if (!lovelyChartPromise) {
    lovelyChartPromise = import('../../../lib/lovely-chart/LovelyChart') as Promise<ILovelyChart>;
    LovelyChart = await lovelyChartPromise;
  }

  return lovelyChartPromise;
}

const CHANNEL_GRAPHS_TITLES = {
  growthGraph: 'ChannelStatsGraphGrowth',
  followersGraph: 'ChannelStatsGraphFollowers',
  muteGraph: 'ChannelStatsGraphNotifications',
  topHoursGraph: 'ChannelStatsGraphViewsByHours',
  viewsBySourceGraph: 'ChannelStatsGraphViewsBySource',
  newFollowersBySourceGraph: 'ChannelStatsGraphNewFollowersBySource',
  languagesGraph: 'ChannelStatsGraphLanguage',
  interactionsGraph: 'ChannelStatsGraphInteractions',
  reactionsByEmotionGraph: 'ChannelStatsGraphReactions',
  storyInteractionsGraph: 'ChannelStatsGraphStories',
  storyReactionsByEmotionGraph: 'ChannelStatsGraphStoriesReactions',
} as const satisfies Partial<Record<keyof ApiChannelStatistics, RegularLangKey>>;
const CHANNEL_GRAPHS = Object.keys(CHANNEL_GRAPHS_TITLES) as (keyof typeof CHANNEL_GRAPHS_TITLES)[];

const GROUP_GRAPHS_TITLES = {
  growthGraph: 'StatsGroupGrowthTitle',
  membersGraph: 'StatsGroupMembersTitle',
  languagesGraph: 'StatsGroupLanguagesTitle',
  messagesGraph: 'StatsGroupMessagesTitle',
  actionsGraph: 'StatsGroupActionsTitle',
  topHoursGraph: 'StatsGroupTopHoursTitle',
} as const satisfies Partial<Record<keyof ApiGroupStatistics, RegularLangKey>>;
const GROUP_GRAPHS = Object.keys(GROUP_GRAPHS_TITLES) as (keyof typeof GROUP_GRAPHS_TITLES)[];

export type OwnProps = {
  chatId: string;
};

export type StateProps = {
  chat?: ApiChat;
  statistics: ApiChannelStatistics | ApiGroupStatistics;
  dcId?: number;
  isGroup: boolean;
  messagesById: Record<string, ApiMessage>;
  storiesById?: Record<string, ApiTypeStory>;
};

const Statistics: FC<OwnProps & StateProps> = ({
  chatId,
  chat,
  statistics,
  dcId,
  isGroup,
  messagesById,
  storiesById,
}) => {
  const lang = useLang();
  // eslint-disable-next-line no-null/no-null
  const containerRef = useRef<HTMLDivElement>(null);
  const [isReady, setIsReady] = useState(false);
  const loadedCharts = useRef<string[]>([]);

  const { loadStatistics, loadStatisticsAsyncGraph } = getActions();
  const forceUpdate = useForceUpdate();

  useEffect(() => {
    loadStatistics({ chatId, isGroup });
  }, [chatId, loadStatistics, isGroup]);

  const graphs = useMemo(() => {
    return isGroup
      ? GROUP_GRAPHS.map((name) => ({
        name,
        title: GROUP_GRAPHS_TITLES[name],
        getGraph: (statistics: ApiChannelStatistics | ApiGroupStatistics) => (
          'period' in statistics ? statistics[name] : undefined
        ),
      }))
      : CHANNEL_GRAPHS.map((name) => ({
        name,
        title: CHANNEL_GRAPHS_TITLES[name],
        getGraph: (statistics: ApiChannelStatistics | ApiGroupStatistics) => (
          'period' in statistics ? undefined : statistics[name]
        ),
      }));
  }, [isGroup]);

  // Load async graphs
  useEffect(() => {
    if (!statistics) {
      return;
    }

    graphs.forEach(({ name, getGraph }) => {
      const graph = getGraph(statistics);
      const isAsync = typeof graph === 'string';

      if (isAsync) {
        loadStatisticsAsyncGraph({
          name,
          chatId,
          token: graph,
          // Hardcode percentage for languages graph, since API does not return `percentage` flag
          isPercentage: name === 'languagesGraph',
        });
      }
    });
  }, [graphs, chatId, statistics, loadStatisticsAsyncGraph]);

  useEffect(() => {
    (async () => {
      await ensureLovelyChart();

      if (!isReady) {
        setIsReady(true);
        return;
      }

      if (!statistics || !containerRef.current) {
        return;
      }

      graphs.forEach(({ name, title, getGraph }, index: number) => {
        const graph = getGraph(statistics);
        const isAsync = typeof graph === 'string';

        if (isAsync || loadedCharts.current.includes(name)) {
          return;
        }

        if (!graph) {
          loadedCharts.current.push(name);

          return;
        }

        const { zoomToken } = graph;

        LovelyChart.create(
          containerRef.current!.children[index],
          {
            title: lang(title),
            ...zoomToken ? {
              onZoom: (x: number) => callApi('fetchStatisticsAsyncGraph', { token: zoomToken, x, dcId }),
              zoomOutLabel: lang('GraphZoomOut'),
            } : {},
            ...graph as StatisticsGraph,
          },
        );

        loadedCharts.current.push(name);

        containerRef.current!.children[index].classList.remove(styles.hidden);
      });

      forceUpdate();
    })();
  }, [
    graphs, isReady, statistics, lang, chatId, loadStatisticsAsyncGraph, dcId, forceUpdate,
  ]);

  return (
    <div className={buildClassName(styles.root, 'panel-content custom-scroll', isReady && styles.ready)}>
      {statistics && (
        <StatisticsOverview
          statistics={statistics}
          type={isGroup ? 'group' : 'channel'}
          title={lang('StatisticOverview')}
        />
      )}

      {!loadedCharts.current.length && <Loading />}

      <div ref={containerRef}>
        {graphs.map(({ name }) => (
          <div key={name} className={buildClassName(styles.graph, styles.hidden)} />
        ))}
      </div>

      {Boolean((statistics as ApiChannelStatistics)?.recentPosts?.length) && (
        <div className={styles.messages}>
          <h2 className={styles.messagesTitle}>{lang('ChannelStatsRecentHeader')}</h2>

          {(statistics as ApiChannelStatistics).recentPosts.map((postStatistic) => {
            if ('msgId' in postStatistic) {
              const message = messagesById[postStatistic.msgId];
              if (!message || !('content' in message)) return undefined;

              return (
                <StatisticsRecentMessage
                  key={`statistic_message_${postStatistic.msgId}`}
                  message={message}
                  postStatistic={postStatistic}
                />
              );
            }

            if ('storyId' in postStatistic && chat) {
              const story = storiesById?.[postStatistic.storyId];

              return (
                <StatisticsRecentStory
                  key={`statistic_story_${postStatistic.storyId}`}
                  chat={chat}
                  story={story}
                  postStatistic={postStatistic}
                />
              );
            }

            return undefined;
          })}
        </div>
      )}
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global, { chatId }): StateProps => {
    const statistics = selectStatistics(global, chatId);
    const chat = selectChat(global, chatId);
    const dcId = selectChatFullInfo(global, chatId)?.statisticsDcId;
    const isGroup = chat?.type === 'chatTypeSuperGroup';
    const messagesById = selectChatMessages(global, chatId);
    const storiesById = selectPeerStories(global, chatId)?.byId;

    return {
      statistics, dcId, isGroup, chat, messagesById, storiesById,
    };
  },
)(Statistics));
