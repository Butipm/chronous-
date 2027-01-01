import { useQuery } from '@tanstack/react-query';
import { dayInMs } from 'ontime-utils';

import { APP_VERSION } from '../api/constants';
import { HasUpdate, getLatestVersion } from '../api/external';

const placeholder: HasUpdate & { hasUpdates: boolean } = { url: '', version: '', hasUpdates: false };

export default function useAppVersion() {
  const {
    data: fetchData,
    status,
    isFetching,
    isError,
    refetch,
  } = useQuery({
    queryKey: APP_VERSION,
    queryFn: ({ signal }) => getLatestVersion({ signal }),
    placeholderData: (previousData, _previousQuery) => previousData,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
    staleTime: dayInMs,
    // Version comparison stays disabled until Chronous publishes a release
    // feed whose versions match the app's package version.
    enabled: false,
  });

  const data = fetchData ? { ...fetchData, hasUpdates: false } : placeholder;

  return { data, placeholder, status, isFetching, isError, refetch };
}
