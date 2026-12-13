import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000, // don't refetch the same data more than every 30s
      retry: 2,
    },
  },
});
