/**
 * searchCache.ts — Warm and persist the local search index
 *
 * On app launch (or after restaurant_updated WS event) call warmCache().
 * getCachedData() returns the latest data synchronously from memory,
 * falling back to AsyncStorage, then network.
 *
 * Cache key: tp_search_cache_v3
 * TTL: 30 minutes
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { appConfig } from '../config/appConfig';
import type { SearchCache, CachedItem } from '../utils/fuzzy';

const CACHE_KEY = 'tp_search_cache_v3';
const TTL_MS = 30 * 60 * 1000; // 30 minutes

let _memCache: SearchCache | null = null;
let _warming = false;
let _cachedCoordKey = '';

interface StoredCache {
  ts: number;
  coordKey?: string;
  data: SearchCache;
}

function buildCoordKey(coords?: { lat?: number; lng?: number }): string {
  if (coords?.lat == null || coords?.lng == null) return 'global';
  return `${coords.lat.toFixed(3)},${coords.lng.toFixed(3)}`;
}

async function fetchFromNetwork(coords?: { lat?: number; lng?: number }): Promise<SearchCache> {
  const BASE = appConfig.apiBaseUrl;
  const locQs =
    coords?.lat != null && coords?.lng != null
      ? `&lat=${encodeURIComponent(String(coords.lat))}&lng=${encodeURIComponent(String(coords.lng))}`
      : '';

  try {
    const [restRes, itemsRes] = await Promise.all([
      fetch(`${BASE}/api/restaurants?limit=100${locQs}`)
        .then(r => r.json())
        .catch(() => ({ restaurants: [] })),
      fetch(`${BASE}/api/items/search?limit=50${locQs}`)
        .then(r => r.json())
        .catch(() => ({ items: [] })),
    ]);

    const rawItems = itemsRes?.items ?? [];
    const formattedItems: CachedItem[] = rawItems.map((it: any) => ({
      _id: it._id || '',
      name: it.name || '',
      category: it.category || 'General',
      description: it.description,
      isVeg: Boolean(it.isVeg),
      price: Number(it.price || 0),
      restaurantId: it.restaurant?.restaurantId || it.restaurant?._id || it.restaurantId || '',
      restaurantName: it.restaurant?.name || 'Restaurant',
    }));

    return {
      restaurants: restRes?.restaurants ?? [],
      items: formattedItems,
    };
  } catch (err) {
    console.warn('[searchCache] Failed to fetch network data:', err);
    return {
      restaurants: [],
      items: [],
    };
  }
}

/** Call on app mount, location changes, and after restaurant_updated WebSocket events */
export async function warmCache(
  force = false,
  coords?: { lat?: number; lng?: number },
): Promise<SearchCache> {
  if (_warming) return _memCache ?? { restaurants: [], items: [] };
  const coordKey = buildCoordKey(coords);
  _warming = true;
  try {
    // Try AsyncStorage first when cached coordinates match
    if (!force) {
      const raw = await AsyncStorage.getItem(CACHE_KEY);
      if (raw) {
        const stored: StoredCache = JSON.parse(raw);
        if (Date.now() - stored.ts < TTL_MS && stored.coordKey === coordKey) {
          _memCache = stored.data;
          _cachedCoordKey = coordKey;
          return _memCache;
        }
      }
    }
    // Fetch from network
    const fresh = await fetchFromNetwork(coords);
    _memCache = fresh;
    _cachedCoordKey = coordKey;
    const stored: StoredCache = { ts: Date.now(), coordKey, data: fresh };
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(stored));
    return fresh;
  } catch (err) {
    // Network failure — only reuse cache if location scope matches or no cache exists
    if (_memCache && _cachedCoordKey === coordKey) return _memCache;
    try {
      const raw = await AsyncStorage.getItem(CACHE_KEY);
      if (raw) {
        const stored = JSON.parse(raw) as StoredCache;
        if (stored.coordKey === coordKey) {
          _memCache = stored.data;
          return _memCache;
        }
      }
    } catch {}
    return { restaurants: [], items: [] };
  } finally {
    _warming = false;
  }
}

/** Returns cached data synchronously (may be null before first warm) */
export function getCachedData(): SearchCache {
  return _memCache ?? { restaurants: [], items: [] };
}

// ── Recent Searches ────────────────────────────────────────────────────────────
const RECENT_KEY = 'tp_recent_searches_v1';
const MAX_RECENT = 10;

export async function getRecentSearches(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(RECENT_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

export async function addRecentSearch(query: string): Promise<void> {
  if (!query.trim()) return;
  try {
    const q = query.trim();
    const prev = await getRecentSearches();
    const next = [q, ...prev.filter(p => p.toLowerCase() !== q.toLowerCase())].slice(0, MAX_RECENT);
    await AsyncStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {}
}

export async function clearRecentSearches(): Promise<void> {
  try { await AsyncStorage.removeItem(RECENT_KEY); } catch {}
}
