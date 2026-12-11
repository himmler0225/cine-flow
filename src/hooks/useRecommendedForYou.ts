import { useMemo } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { moviesApi } from "@/services/movies";
import { queryKeys } from "@/constants/queryKeys";
import { CACHE_TTL } from "@/constants/timing";
import { useWatchHistory } from "@/hooks/user/useWatchHistory";
import type { MovieListItem } from "@/types/movie";

const SEED_COUNT = 3;

const RECOMMEND_COUNT = 12;

export function useRecommendedForYou() {
  const { history, isLoading: isHistoryLoading } = useWatchHistory();

  const seedSlugs = useMemo(() => {
    const seen = new Set<string>();

    const slugs: string[] = [];

    for (const h of history) {
      if (seen.has(h.movie_slug)) continue;

      seen.add(h.movie_slug);

      slugs.push(h.movie_slug);

      if (slugs.length >= SEED_COUNT) break;
    }

    return slugs;
  }, [history]);

  const detailQueries = useQueries({
    queries: seedSlugs.map((slug) => ({
      queryKey: queryKeys.movies.detail(slug),
      queryFn: () => moviesApi.getMovieDetail(slug),
      staleTime: CACHE_TTL.tenMinutes,
      gcTime: CACHE_TTL.thirtyMinutes,
      retry: false,
    })),
  });

  const topGenre = useMemo<{ slug: string; name: string; count: number } | null>(() => {
    const tally = new Map<string, { name: string; count: number }>();

    detailQueries.forEach((q) => {
      const categories = q.data?.movie.category ?? [];

      categories.forEach((c) => {
        if (!c.slug) return;

        const entry = tally.get(c.slug);

        if (entry) entry.count += 1;
        else tally.set(c.slug, { name: c.name, count: 1 });
      });
    });

    let best: { slug: string; name: string; count: number } | null = null;

    tally.forEach((v, slug) => {
      if (!best || v.count > best.count) best = { slug, name: v.name, count: v.count };
    });

    return best;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailQueries.map((q) => q.dataUpdatedAt).join(",")]);

  const genreQuery = useQuery({
    queryKey: queryKeys.movies.byGenre(topGenre?.slug ?? ""),
    queryFn: () => moviesApi.getByGenre(topGenre!.slug, 1),
    enabled: !!topGenre,
    staleTime: CACHE_TTL.tenMinutes,
    gcTime: CACHE_TTL.thirtyMinutes,
  });

  const watchedSlugs = useMemo(() => new Set(history.map((h) => h.movie_slug)), [history]);

  const movies = useMemo<MovieListItem[]>(() => {
    const items = genreQuery.data?.items ?? [];

    return items.filter((m) => !watchedSlugs.has(m.slug)).slice(0, RECOMMEND_COUNT);
  }, [genreQuery.data, watchedSlugs]);

  const isLoading =
    isHistoryLoading ||
    (seedSlugs.length > 0 && detailQueries.some((q) => q.isLoading)) ||
    (!!topGenre && genreQuery.isLoading);

  return {
    movies,
    genreName: topGenre?.name ?? null,
    isLoading,
    hasSeed: seedSlugs.length > 0,
  };
}
