'use client';

import { useEffect, useState } from 'react';

export interface SuggestLinkItem {
  id: string;
  title: string;
  domain: string;
  category: string;
  categoryLabel: string;
  iconUrl: string | null;
  fallbackColor: string;
}

export interface SuggestCollectionItem {
  id: string;
  slug: string;
  title: string;
  coverColor: string;
  linkCount: number;
}

export interface SearchSuggestionsData {
  links: SuggestLinkItem[];
  collections: SuggestCollectionItem[];
  tags: string[];
}

const EMPTY_SUGGESTIONS: SearchSuggestionsData = {
  links: [],
  collections: [],
  tags: [],
};

export function useSearchSuggestions(query: string, enabled = true, delayMs = 110) {
  const [data, setData] = useState<SearchSuggestionsData>(EMPTY_SUGGESTIONS);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const trimmed = query.trim();
    if (!enabled || !trimmed) {
      setData(EMPTY_SUGGESTIONS);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);

    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/search/suggest?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        if (!res.ok) {
          if (!controller.signal.aborted) {
            setData(EMPTY_SUGGESTIONS);
            setLoading(false);
          }
          return;
        }
        const json = (await res.json()) as Partial<SearchSuggestionsData>;
        if (!controller.signal.aborted) {
          setData({
            links: Array.isArray(json.links) ? json.links : [],
            collections: Array.isArray(json.collections) ? json.collections : [],
            tags: Array.isArray(json.tags) ? json.tags : [],
          });
          setLoading(false);
        }
      } catch {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, enabled, delayMs]);

  return { suggestions: data, loading };
}
