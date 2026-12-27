import { useQueryClient } from '@tanstack/react-query';
import { TimerFeedSettings } from 'ontime-types';
import { useCallback } from 'react';

import { APP_SETTINGS } from '../api/constants';
import { postTimerFeed } from '../api/settings';
import { logAxiosError } from '../api/utils';
import useSettings from '../hooks-query/useSettings';

/**
 * The shared timer feed: the saved address and whether it is being shared are
 * persisted on the server, so every connected screen shows the same feed
 */
export function useTimerFeed() {
  const { data: settings } = useSettings();
  const queryClient = useQueryClient();
  const timerFeed = settings.timerFeed;
  const activeUrl = timerFeed.enabled && timerFeed.url ? timerFeed.url : null;

  const update = useCallback(
    async (next: TimerFeedSettings) => {
      try {
        await postTimerFeed(next);
      } catch (error) {
        logAxiosError('Failed to save timer feed', error);
      } finally {
        void queryClient.invalidateQueries({ queryKey: APP_SETTINGS });
      }
    },
    [queryClient],
  );

  // turning sharing on or off: stopping keeps the saved address
  const onFeedChange = useCallback(
    (url: string | null) => {
      void update(url ? { url, enabled: true } : { url: timerFeed.url, enabled: false });
    },
    [timerFeed.url, update],
  );

  // saving or clearing the address: saving shares it, clearing removes it
  const onSavedUrlChange = useCallback(
    (url: string | null) => {
      void update(url ? { url, enabled: true } : { url: null, enabled: false });
    },
    [update],
  );

  return {
    activeUrl,
    savedUrl: timerFeed.url,
    enabled: timerFeed.enabled,
    onFeedChange,
    onSavedUrlChange,
  };
}
