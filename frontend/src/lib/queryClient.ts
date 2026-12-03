import { keepPreviousData, QueryClient } from "@tanstack/react-query";

// Exported so lib/session can wipe it at session boundaries — cached data outlives logout.
// Defaults tuned for a snappy panel: going back to a screen shows the cached numbers at once
// (refreshing quietly behind), and changing a filter keeps the old numbers on screen until the
// new ones arrive instead of flashing skeletons.
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 10 * 60_000,
      placeholderData: keepPreviousData,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});
