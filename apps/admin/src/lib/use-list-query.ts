'use client';

import { useCallback, useEffect, useRef, useState, type SetStateAction } from 'react';
import { createListRequestCoordinator } from './list-request-coordinator';

type QueryState<F> = { search: string; debouncedSearch: string; page: number; filters: F };

export function useListQuery<F extends object>(
  initialSearch: string,
  initialPage: number,
  initialFilters: F,
) {
  const [state, setState] = useState<QueryState<F>>({
    search: initialSearch,
    debouncedSearch: initialSearch,
    page: initialPage,
    filters: initialFilters,
  });
  const setSearch = useCallback((value: SetStateAction<string>) => {
    setState((prev) => ({
      ...prev,
      search: typeof value === 'function' ? value(prev.search) : value,
    }));
  }, []);
  const setPage = useCallback((value: SetStateAction<number>) => {
    setState((prev) => ({ ...prev, page: typeof value === 'function' ? value(prev.page) : value }));
  }, []);
  const setFilter = useCallback(<K extends keyof F>(key: K, value: F[K]) => {
    setState((prev) => ({ ...prev, filters: { ...prev.filters, [key]: value } }));
  }, []);
  const restore = useCallback((search: string, page: number, filters: F) => {
    // Navigation restores an exact query, without treating its search as a new edit.
    setState({ search, debouncedSearch: search, page, filters });
  }, []);
  useEffect(() => {
    if (state.search === state.debouncedSearch) return;
    const timer = setTimeout(() => {
      setState((prev) => ({ ...prev, debouncedSearch: prev.search, page: 1 }));
    }, 350);
    return () => clearTimeout(timer);
  }, [state.search, state.debouncedSearch]);

  return { ...state, setSearch, setPage, setFilter, restore };
}

export function useListUrlSync(options: {
  pathname: string;
  currentQuery: string;
  nextQuery: string;
  restore: () => void;
  replace: (url: string, options: { scroll: boolean }) => void;
}) {
  const { pathname, currentQuery, nextQuery, replace } = options;
  const restoreRef = useRef(options.restore);
  restoreRef.current = options.restore;
  const previousUrl = useRef(currentQuery);
  const pendingUrl = useRef<string | null>(null);
  useEffect(() => {
    if (previousUrl.current !== currentQuery) {
      previousUrl.current = currentQuery;
      if (pendingUrl.current !== currentQuery) {
        pendingUrl.current = null;
        restoreRef.current();
        return;
      }
      pendingUrl.current = null;
    }
    // Serialize replacements so an older acknowledgement cannot look like navigation.
    if (nextQuery === currentQuery || pendingUrl.current !== null) return;
    pendingUrl.current = nextQuery;
    replace(nextQuery ? `${pathname}?${nextQuery}` : pathname, { scroll: false });
  }, [pathname, currentQuery, nextQuery, replace]);
}

/** Each list owns a stable request scope, including manual refreshes. */
export function useListRequest() {
  const [requests] = useState(createListRequestCoordinator);
  useEffect(() => () => requests.abort(), [requests]);
  return requests;
}
