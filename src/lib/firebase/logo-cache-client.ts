'use client';

import { useEffect, useState } from 'react';

const STORAGE_KEY = 'shelfmark:domain-logos-v1';
const memoryMap = new Map<string, string>();
const listeners = new Set<() => void>();
let hydratedFromStorage = false;

function normalizeDomainKey(domain: string): string {
  return domain
    .trim()
    .toLowerCase()
    .replace(/^www\./, '');
}

function isCacheableLogoSrc(src: unknown): src is string {
  return typeof src === 'string' && (/^https?:\/\//i.test(src) || src.startsWith('/api/logos'));
}

function hydrateOnce() {
  if (hydratedFromStorage || typeof window === 'undefined') return;
  hydratedFromStorage = true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    for (const [k, v] of Object.entries(parsed)) {
      if (isCacheableLogoSrc(v)) {
        memoryMap.set(normalizeDomainKey(k), v);
      }
    }
  } catch {
    // Ignore storage quota or JSON parse failures
  }
}

function flushToStorage() {
  if (typeof window === 'undefined') return;
  try {
    const entries = Array.from(memoryMap.entries()).slice(-400);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Ignore storage quota errors
  }
}

function notify() {
  for (const listener of listeners) {
    listener();
  }
}

export function getCachedDomainLogo(domain: string): string | null {
  hydrateOnce();
  if (!domain) return null;
  return memoryMap.get(normalizeDomainKey(domain)) ?? null;
}

export function cacheResolvedDomainLogo(domain: string, iconUrl: string | null | undefined): void {
  if (!domain || !isCacheableLogoSrc(iconUrl)) return;
  hydrateOnce();
  const key = normalizeDomainKey(domain);
  if (memoryMap.get(key) === iconUrl) return;
  memoryMap.set(key, iconUrl);
  flushToStorage();
  notify();
}

export function mergeResolvedDomainLogos(pairs: Array<{ domain: string; iconUrl: string }>): void {
  if (pairs.length === 0) return;
  hydrateOnce();
  let changed = false;
  for (const item of pairs) {
    if (!item.domain || !isCacheableLogoSrc(item.iconUrl)) continue;
    const key = normalizeDomainKey(item.domain);
    if (memoryMap.get(key) !== item.iconUrl) {
      memoryMap.set(key, item.iconUrl);
      changed = true;
    }
  }
  if (changed) {
    flushToStorage();
    notify();
  }
}

export function useCachedDomainLogo(domain: string): string | null {
  const [cached, setCached] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => {
      setCached(getCachedDomainLogo(domain));
    };
    sync();
    listeners.add(sync);
    return () => {
      listeners.delete(sync);
    };
  }, [domain]);

  return cached;
}
