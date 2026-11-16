'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  defaultCatalogQuery,
  parseCatalogQuery,
  serializeCatalogQuery,
  type CatalogQueryState,
} from './catalog-query';

/** Restore URL atomically before issuing requests; history navigation never creates a new entry. */
export function useCatalogQuery() {
  const [query, setQuery] = useState(defaultCatalogQuery);
  const [search, setSearch] = useState('');
  const [ready, setReady] = useState(false);
  const navigation = useRef(false);
  useEffect(() => {
    const restore = () => {
      navigation.current = true;
      const restored = parseCatalogQuery(window.location.search);
      setQuery(restored);
      setSearch(restored.search);
      setReady(true);
    };
    restore();
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);
  useEffect(() => {
    if (!ready) return;
    const serialized = serializeCatalogQuery(query);
    const url =
      window.location.pathname + (serialized ? `?${serialized}` : '') + window.location.hash;
    const current = window.location.pathname + window.location.search + window.location.hash;
    if (navigation.current) {
      navigation.current = false;
      if (url !== current) window.history.replaceState(window.history.state, '', url);
    } else if (url !== current) {
      window.history.pushState(window.history.state, '', url);
    }
  }, [query, ready]);
  useEffect(() => {
    if (!ready || search === query.search) return;
    const timer = setTimeout(() => setQuery((q) => ({ ...q, search, page: 1 })), 350);
    return () => clearTimeout(timer);
  }, [ready, search, query.search]);
  const reset = useCallback(() => {
    setSearch('');
    setQuery(defaultCatalogQuery);
  }, []);
  const update = useCallback(
    (patch: Partial<CatalogQueryState>) => setQuery((q) => ({ ...q, ...patch })),
    [],
  );
  return { query, search, setSearch, update, reset, ready };
}
