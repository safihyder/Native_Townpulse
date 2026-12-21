import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  FlatList,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { searchAll, SearchResult } from '../../utils/fuzzy';
import {
  addRecentSearch,
  clearRecentSearches,
  getCachedData,
  getRecentSearches,
  warmCache,
} from '../../services/searchCache';
import { searchItems, searchRestaurants } from '../../services/userApi';
import { useCart } from '../../context/CartContext';
import { useRestaurantSocket } from '../../hooks/useRestaurantSocket';
import { theme } from '../../theme/tokens';
import { ClockIcon, SearchIcon, StarIcon } from '../../components/SvgIcons';

interface Props {
  onClose: () => void;
  onSelectRestaurant: (restaurantId: string, itemId?: string) => void;
}

type FilterTab = 'All' | 'Restaurants' | 'Dishes' | 'Cuisines';

const TABS: FilterTab[] = ['All', 'Restaurants', 'Dishes', 'Cuisines'];

interface SearchRestaurant {
  _id?: string;
  restaurantId?: string;
  name?: string;
  cuisine?: string[];
  description?: string;
  type?: string;
  isOpen?: boolean;
  banner?: string[];
  logo?: string;
  rating?: number;
  estimatedDeliveryTime?: string;
}

interface SearchItem {
  _id?: string;
  name?: string;
  category?: string;
  description?: string;
  isVeg?: boolean;
  effectivePrice?: number;
  price?: number;
  originalPrice?: number;
  isBestSeller?: boolean;
  isCombo?: boolean;
  freebie?: { name?: string; variantName?: string; quantity?: number } | null;
  restaurant?: { restaurantId?: string; _id?: string; name?: string } | null;
  restaurantId?: string;
}

interface SearchPagination {
  restaurantPage: number;
  restaurantTotalPages: number;
  itemPage: number;
  itemTotalPages: number;
}

const INITIAL_PAGINATION: SearchPagination = {
  restaurantPage: 1,
  restaurantTotalPages: 1,
  itemPage: 1,
  itemTotalPages: 1,
};

function getTotalPages(value: unknown): number {
  const totalPages = Number(value);
  return Number.isFinite(totalPages) && totalPages > 0 ? totalPages : 1;
}

function mergeServerResults(
  current: SearchResult[],
  restaurants: SearchRestaurant[],
  items: SearchItem[],
): SearchResult[] {
  const merged = [...current];
  const existingRestaurantIds = new Set(
    current
      .filter((result): result is Extract<SearchResult, { kind: 'restaurant' }> => result.kind === 'restaurant')
      .map(result => result.restaurant.restaurantId || result.restaurant._id),
  );
  const existingItemIds = new Set(
    current
      .filter((result): result is Extract<SearchResult, { kind: 'dish' }> => result.kind === 'dish')
      .map(result => result.item._id),
  );

  for (const restaurant of restaurants) {
    const id = restaurant.restaurantId || restaurant._id;
    if (id && !existingRestaurantIds.has(id)) {
      existingRestaurantIds.add(id);
      merged.push({
        kind: 'restaurant',
        score: 0.9,
        restaurant: {
          _id: restaurant._id || id,
          restaurantId: id,
          name: restaurant.name || 'Restaurant',
          cuisine: restaurant.cuisine || [],
          description: restaurant.description,
          type: restaurant.type,
          isOpen: restaurant.isOpen,
          banner: restaurant.banner,
          logo: restaurant.logo,
          rating: restaurant.rating,
          avgDeliveryTime: restaurant.estimatedDeliveryTime,
        },
      });
    }
  }

  for (const item of items) {
    const id = item._id;
    if (id && !existingItemIds.has(id)) {
      existingItemIds.add(id);
      merged.push({
        kind: 'dish',
        score: 0.9,
        item: {
          _id: id,
          name: item.name || 'Dish',
          category: item.category || 'General',
          description: item.description,
          isVeg: Boolean(item.isVeg),
          price: Number(item.effectivePrice ?? item.price ?? 0),
          originalPrice: item.originalPrice ? Number(item.originalPrice) : undefined,
          isBestSeller: Boolean(item.isBestSeller),
          isCombo: Boolean(item.isCombo),
          freebie: item.freebie?.name
            ? {
                name: item.freebie.name,
                variantName: item.freebie.variantName,
                quantity: item.freebie.quantity,
              }
            : null,
          restaurantId: item.restaurant?.restaurantId || item.restaurant?._id || item.restaurantId || '',
          restaurantName: item.restaurant?.name || 'Restaurant',
        },
      });
    }
  }

  return merged;
}

export default function SearchScreen({ onClose, onSelectRestaurant }: Props) {
  const { cart } = useCart();
  const { statusMap } = useRestaurantSocket();
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<FilterTab>('All');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [pagination, setPagination] = useState<SearchPagination>(INITIAL_PAGINATION);
  const [recent, setRecent] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchingServer, setSearchingServer] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [cacheReady, setCacheReady] = useState(false);

  const inputRef = useRef<TextInput>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchRequestIdRef = useRef(0);
  const slideAnim = useRef(new Animated.Value(40)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(slideAnim, { toValue: 0, useNativeDriver: true, tension: 90, friction: 11 }),
      Animated.timing(opacityAnim, { toValue: 1, duration: 180, useNativeDriver: true }),
    ]).start();
    const t = setTimeout(() => inputRef.current?.focus(), 160);
    return () => clearTimeout(t);
  }, [opacityAnim, slideAnim]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  const deliveryLat = cart.deliveryAddress?.coordinates?.lat ?? cart.deliveryAddress?.lat;
  const deliveryLng = cart.deliveryAddress?.coordinates?.lng ?? cart.deliveryAddress?.lng;
  const deliveryCoords = useMemo(
    () =>
      deliveryLat != null && deliveryLng != null
        ? { lat: Number(deliveryLat), lng: Number(deliveryLng) }
        : undefined,
    [deliveryLat, deliveryLng],
  );

  useEffect(() => {
    getRecentSearches().then(setRecent);
    const cache = getCachedData();
    if (cache.restaurants.length > 0 && !deliveryCoords) {
      setCacheReady(true);
    } else {
      setLoading(cache.restaurants.length === 0);
      warmCache(false, deliveryCoords).then(() => {
        setCacheReady(true);
        setLoading(false);
      });
    }
  }, [deliveryCoords]);

  // Dynamic cuisines & popular dishes derived from real warmed cache (no hardcoded items)
  const { dynamicCuisines, dynamicQuickItems } = useMemo(() => {
    const cache = getCachedData();
    const cuisineCounts = new Map<string, number>();
    for (const r of cache.restaurants) {
      for (const c of r.cuisine || []) {
        const clean = String(c).trim();
        if (clean) cuisineCounts.set(clean, (cuisineCounts.get(clean) || 0) + 1);
      }
    }
    const sortedCuisines = Array.from(cuisineCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([name]) => name);

    const quickItems = cache.items.slice(0, 6);
    return { dynamicCuisines: sortedCuisines, dynamicQuickItems: quickItems };
  }, [cacheReady]);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const requestId = ++searchRequestIdRef.current;
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setPagination(INITIAL_PAGINATION);
      setSearchingServer(false);
      setLoadingMore(false);
      setLoadMoreError(false);
      return;
    }

    const cache = getCachedData();
    const localMatches = searchAll(trimmed, cache);
    setResults(localMatches);
    setPagination(INITIAL_PAGINATION);
    setLoadingMore(false);
    setLoadMoreError(false);
    setSearchingServer(true);

    debounceRef.current = setTimeout(async () => {
      try {
        const [serverRestRes, serverItemsRes] = await Promise.all([
          searchRestaurants({ q: trimmed, ...(deliveryCoords || {}), page: 1, limit: 20 }).catch(() => ({
            restaurants: [],
          })),
          searchItems({ q: trimmed, ...(deliveryCoords || {}), page: 1, limit: 30 }).catch(() => ({
            items: [],
          })),
        ]);

        if (requestId !== searchRequestIdRef.current) return;
        setResults(
          mergeServerResults(
            localMatches,
            serverRestRes?.restaurants ?? [],
            serverItemsRes?.items ?? [],
          ),
        );
        setPagination({
          restaurantPage: 1,
          restaurantTotalPages: getTotalPages(serverRestRes?.totalPages),
          itemPage: 1,
          itemTotalPages: getTotalPages(serverItemsRes?.totalPages),
        });
      } catch {
        // Keep local matches
      } finally {
        if (requestId === searchRequestIdRef.current) setSearchingServer(false);
      }
    }, 250);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query, cacheReady, deliveryCoords]);

  const hasMoreRestaurants = pagination.restaurantPage < pagination.restaurantTotalPages;
  const hasMoreItems = pagination.itemPage < pagination.itemTotalPages;
  const hasMoreForTab =
    tab === 'All'
      ? hasMoreRestaurants || hasMoreItems
      : tab === 'Restaurants'
        ? hasMoreRestaurants
        : tab === 'Dishes' && hasMoreItems;

  const loadMore = useCallback(async () => {
    const trimmed = query.trim();
    const shouldLoadRestaurants =
      (tab === 'All' || tab === 'Restaurants') &&
      pagination.restaurantPage < pagination.restaurantTotalPages;
    const shouldLoadItems =
      (tab === 'All' || tab === 'Dishes') && pagination.itemPage < pagination.itemTotalPages;

    if (!trimmed || loadingMore || (!shouldLoadRestaurants && !shouldLoadItems)) return;

    const requestId = searchRequestIdRef.current;
    const nextRestaurantPage = pagination.restaurantPage + 1;
    const nextItemPage = pagination.itemPage + 1;
    setLoadingMore(true);
    setLoadMoreError(false);

    try {
      const [restaurantResult, itemResult] = await Promise.all([
        shouldLoadRestaurants
          ? searchRestaurants({
              q: trimmed,
              ...(deliveryCoords || {}),
              page: nextRestaurantPage,
              limit: 20,
            })
              .then(response => ({ response, failed: false }))
              .catch(() => ({ response: null, failed: true }))
          : Promise.resolve({ response: null, failed: false }),
        shouldLoadItems
          ? searchItems({
              q: trimmed,
              ...(deliveryCoords || {}),
              page: nextItemPage,
              limit: 30,
            })
              .then(response => ({ response, failed: false }))
              .catch(() => ({ response: null, failed: true }))
          : Promise.resolve({ response: null, failed: false }),
      ]);

      if (requestId !== searchRequestIdRef.current) return;

      const serverRestaurants = restaurantResult.response?.restaurants ?? [];
      const serverItems = itemResult.response?.items ?? [];
      setResults(current => mergeServerResults(current, serverRestaurants, serverItems));
      setPagination(current => ({
        restaurantPage: restaurantResult.failed ? current.restaurantPage : nextRestaurantPage,
        restaurantTotalPages: restaurantResult.response
          ? getTotalPages(restaurantResult.response.totalPages)
          : current.restaurantTotalPages,
        itemPage: itemResult.failed ? current.itemPage : nextItemPage,
        itemTotalPages: itemResult.response
          ? getTotalPages(itemResult.response.totalPages)
          : current.itemTotalPages,
      }));
      setLoadMoreError(restaurantResult.failed || itemResult.failed);
    } catch {
      if (requestId === searchRequestIdRef.current) setLoadMoreError(true);
    } finally {
      if (requestId === searchRequestIdRef.current) setLoadingMore(false);
    }
  }, [deliveryCoords, loadingMore, pagination, query, tab]);

  const handleSelect = useCallback(
    async (q: string, restaurantId?: string, itemId?: string) => {
      await addRecentSearch(q);
      if (restaurantId) onSelectRestaurant(restaurantId, itemId);
      else setQuery(q);
    },
    [onSelectRestaurant],
  );

  const filteredResults = results.filter(r => {
    if (tab === 'All') return true;
    if (tab === 'Restaurants') return r.kind === 'restaurant';
    if (tab === 'Dishes') return r.kind === 'dish';
    if (tab === 'Cuisines') return r.kind === 'cuisine';
    return true;
  });

  const counts = {
    All: results.length,
    Restaurants: results.filter(r => r.kind === 'restaurant').length,
    Dishes: results.filter(r => r.kind === 'dish').length,
    Cuisines: results.filter(r => r.kind === 'cuisine').length,
  };

  const renderResult = ({ item: res }: { item: SearchResult }) => {
    if (res.kind === 'restaurant') {
      const r = res.restaurant;
      const isOpen =
        statusMap[r.restaurantId] !== undefined ? statusMap[r.restaurantId] : r.isOpen !== false;
      const thumb = r.logo || (Array.isArray(r.banner) ? r.banner[0] : r.banner);

      return (
        <TouchableOpacity
          style={st.resultCard}
          onPress={() => handleSelect(r.name, r.restaurantId)}
          activeOpacity={0.82}
        >
          <View style={st.thumbWrap}>
            {thumb ? (
              <Image source={{ uri: thumb }} style={st.thumbImg} resizeMode="cover" />
            ) : (
              <View style={[st.thumbFallback, { backgroundColor: theme.colors.dark }]}>
                <Text style={st.thumbLetter}>{(r.name || 'R')[0]}</Text>
              </View>
            )}
          </View>
          <View style={st.resultText}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={st.resultTitle} numberOfLines={1}>
                {r.name}
              </Text>
              {r.rating != null && Number(r.rating) > 0 && (
                <View style={st.ratingPill}>
                  <StarIcon size={10} color="#FFF" />
                  <Text style={st.ratingText}>{Number(r.rating).toFixed(1)}</Text>
                </View>
              )}
            </View>
            <Text style={st.resultSub} numberOfLines={1}>
              {(r.cuisine ?? []).slice(0, 3).join(' · ') || 'Restaurant'}
            </Text>
          </View>
          <View style={[st.statusBadge, !isOpen && st.statusBadgeClosed]}>
            <Text style={[st.statusBadgeText, !isOpen && st.statusBadgeTextClosed]}>
              {isOpen ? 'OPEN' : 'CLOSED'}
            </Text>
          </View>
        </TouchableOpacity>
      );
    }

    if (res.kind === 'dish') {
      const d = res.item;
      return (
        <TouchableOpacity
          style={st.resultCard}
          onPress={() => handleSelect(d.name, d.restaurantId, d._id)}
          activeOpacity={0.82}
        >
          <View style={[st.thumbWrap, { backgroundColor: theme.colors.brandPrimarySoft }]}>
            <View style={st.vegBox}>
              <View style={[st.vegDot, { backgroundColor: d.isVeg ? '#16A34A' : theme.colors.brandPrimary }]} />
            </View>
          </View>
          <View style={st.resultText}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={st.resultTitle} numberOfLines={1}>
                {d.name}
              </Text>
              {d.isBestSeller && (
                <View style={st.dishTagGold}>
                  <Text style={st.dishTagGoldText}>BEST</Text>
                </View>
              )}
              {d.freebie?.name ? (
                <View style={st.dishTagGreen}>
                  <Text style={st.dishTagGreenText}>FREEBIE</Text>
                </View>
              ) : d.isCombo ? (
                <View style={st.dishTagBlue}>
                  <Text style={st.dishTagBlueText}>COMBO</Text>
                </View>
              ) : null}
            </View>
            <Text style={st.resultSub} numberOfLines={1}>
              {d.restaurantName || 'Restaurant'} · {d.category}
            </Text>
          </View>
          <View style={[st.pricePill, { flexDirection: 'row', alignItems: 'center', gap: 5 }]}>
            {d.originalPrice && d.originalPrice > d.price ? (
              <Text style={st.origPriceText}>₹{d.originalPrice}</Text>
            ) : null}
            <Text style={st.pricePillText}>₹{d.price}</Text>
          </View>
        </TouchableOpacity>
      );
    }

    if (res.kind === 'cuisine') {
      return (
        <TouchableOpacity
          style={st.resultCard}
          onPress={() => handleSelect(res.cuisine)}
          activeOpacity={0.82}
        >
          <View style={[st.thumbWrap, { backgroundColor: theme.colors.dark }]}>
            <Text style={st.thumbLetter}>{res.cuisine[0]?.toUpperCase() || 'C'}</Text>
          </View>
          <View style={st.resultText}>
            <Text style={st.resultTitle}>{res.cuisine}</Text>
            <Text style={st.resultSub}>
              {res.count} restaurant{res.count !== 1 ? 's' : ''}
            </Text>
          </View>
          <View style={st.cuisinePill}>
            <Text style={st.cuisinePillText}>Cuisine</Text>
          </View>
        </TouchableOpacity>
      );
    }

    return null;
  };

  return (
    <Animated.View style={[st.container, { opacity: opacityAnim, transform: [{ translateY: slideAnim }] }]}>
      {/* Header */}
      <View style={st.header}>
        <View style={st.inputRow}>
          <SearchIcon size={18} color={theme.colors.brandPrimary} />
          <TextInput
            ref={inputRef}
            style={st.input}
            placeholder="Search dishes, restaurants, cuisines..."
            placeholderTextColor={theme.colors.ink500}
            value={query}
            onChangeText={setQuery}
            returnKeyType="search"
            autoCorrect={false}
            selectionColor={theme.colors.brandPrimary}
            onSubmitEditing={() => {
              if (query.trim()) addRecentSearch(query.trim());
            }}
          />
          {query.length > 0 && (
            <TouchableOpacity onPress={() => setQuery('')} style={st.clearBtn}>
              <View style={st.clearCircle}>
                <Text style={st.clearX}>✕</Text>
              </View>
            </TouchableOpacity>
          )}
        </View>
        <TouchableOpacity onPress={onClose} style={st.cancelBtn} activeOpacity={0.7}>
          <Text style={st.cancelText}>Cancel</Text>
        </TouchableOpacity>
      </View>

      {/* Filter Tabs */}
      {query.length > 0 && (
        <View style={st.tabsContainer}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.tabsRow}>
            {TABS.map(t => {
              const active = tab === t;
              const count = counts[t];
              return (
                <TouchableOpacity
                  key={t}
                  style={[st.tabBtn, active && st.tabBtnActive]}
                  onPress={() => setTab(t)}
                  activeOpacity={0.8}
                >
                  <Text style={[st.tabLabel, active && st.tabLabelActive]}>{t}</Text>
                  {count > 0 && (
                    <View style={[st.tabBadge, active && st.tabBadgeActive]}>
                      <Text style={[st.tabBadgeText, active && { color: '#FFF' }]}>
                        {count > 99 ? '99+' : count}
                      </Text>
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
            {searchingServer && (
              <ActivityIndicator size="small" color={theme.colors.brandPrimary} style={{ marginLeft: 6 }} />
            )}
          </ScrollView>
        </View>
      )}

      {/* Loading */}
      {loading && (
        <View style={st.centered}>
          <ActivityIndicator color={theme.colors.brandPrimary} size="large" />
          <Text style={st.loadingText}>Loading search index…</Text>
        </View>
      )}

      {/* Empty Query: Recent + Dynamic Cuisines + Popular Picks */}
      {!loading && !query && (
        <ScrollView contentContainerStyle={st.recentSection} keyboardShouldPersistTaps="handled">
          {recent.length > 0 && (
            <View style={{ marginBottom: 24 }}>
              <View style={st.recentHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <ClockIcon size={17} color={theme.colors.ink900} />
                  <Text style={st.recentTitle}>Recent Searches</Text>
                </View>
                <TouchableOpacity
                  onPress={async () => {
                    await clearRecentSearches();
                    setRecent([]);
                  }}
                >
                  <Text style={st.clearAllText}>Clear all</Text>
                </TouchableOpacity>
              </View>
              <View style={st.chipsWrap}>
                {recent.map(r => (
                  <TouchableOpacity key={r} style={st.chip} onPress={() => setQuery(r)} activeOpacity={0.75}>
                    <Text style={st.chipText}>{r}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}

          {dynamicCuisines.length > 0 && (
            <View style={{ marginBottom: 24 }}>
              <Text style={[st.recentTitle, { marginBottom: 12 }]}>Explore Cuisines</Text>
              <View style={st.chipsWrap}>
                {dynamicCuisines.map(c => (
                  <TouchableOpacity key={c} style={st.cuisineChip} onPress={() => setQuery(c)} activeOpacity={0.75}>
                    <Text style={st.cuisineChipText}>{c}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}

          {dynamicQuickItems.length > 0 && (
            <View>
              <Text style={[st.recentTitle, { marginBottom: 12 }]}>Popular Picks</Text>
              {dynamicQuickItems.map(it => (
                <TouchableOpacity
                  key={it._id}
                  style={st.resultCard}
                  onPress={() => handleSelect(it.name, it.restaurantId, it._id)}
                  activeOpacity={0.82}
                >
                  <View style={[st.thumbWrap, { backgroundColor: theme.colors.brandPrimarySoft }]}>
                    <View style={st.vegBox}>
                      <View
                        style={[
                          st.vegDot,
                          { backgroundColor: it.isVeg ? '#16A34A' : theme.colors.brandPrimary },
                        ]}
                      />
                    </View>
                  </View>
                  <View style={st.resultText}>
                    <Text style={st.resultTitle} numberOfLines={1}>
                      {it.name}
                    </Text>
                    <Text style={st.resultSub} numberOfLines={1}>
                      {it.restaurantName}
                    </Text>
                  </View>
                  <View style={st.pricePill}>
                    <Text style={st.pricePillText}>₹{it.price}</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {recent.length === 0 && dynamicCuisines.length === 0 && dynamicQuickItems.length === 0 && (
            <View style={st.centered}>
              <Text style={st.emptyTitle}>Search TownPulse</Text>
              <Text style={st.emptySubtitle}>Find restaurants, dishes, and cuisines near you</Text>
            </View>
          )}
        </ScrollView>
      )}

      {/* Results */}
      {!loading && query.length > 0 && (
        <FlatList
          data={filteredResults}
          keyExtractor={(item, i) => `${item.kind}-${i}`}
          renderItem={renderResult}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={filteredResults.length === 0 ? st.emptyList : st.resultsList}
          ListEmptyComponent={
            <View style={st.centered}>
              <Text style={st.emptyTitle}>No results for "{query}"</Text>
              <Text style={st.emptySubtitle}>Try searching a different dish, restaurant, or cuisine</Text>
            </View>
          }
          ListFooterComponent={
            hasMoreForTab ? (
              <View style={st.loadMoreWrap}>
                {loadingMore ? (
                  <ActivityIndicator color={theme.colors.brandPrimary} />
                ) : (
                  <TouchableOpacity onPress={loadMore} style={st.loadMoreButton} activeOpacity={0.75}>
                    <Text style={st.loadMoreText}>
                      {loadMoreError ? 'Could not load more. Tap to retry' : 'Load more results'}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : null
          }
        />
      )}
    </Animated.View>
  );
}

const st = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
    backgroundColor: theme.colors.brandCanvasDark,
    zIndex: 100,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 50,
    paddingBottom: 14,
    paddingHorizontal: 16,
    backgroundColor: theme.colors.white,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineLight,
    gap: 10,
  },
  inputRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.brandCanvasDark,
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 46,
    borderWidth: 1,
    borderColor: theme.colors.line,
    gap: 8,
  },
  input: {
    flex: 1,
    fontSize: 14,
    color: theme.colors.ink900,
    fontWeight: '600',
    paddingVertical: 0,
  },
  clearBtn: { padding: 4 },
  clearCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: theme.colors.line,
    justifyContent: 'center',
    alignItems: 'center',
  },
  clearX: { fontSize: 11, color: theme.colors.ink700, fontWeight: '800' },
  cancelBtn: { paddingVertical: 6, paddingHorizontal: 4 },
  cancelText: { color: theme.colors.brandPrimary, fontSize: 14, fontWeight: '800' },

  tabsContainer: {
    backgroundColor: theme.colors.white,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineLight,
  },
  tabsRow: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
    alignItems: 'center',
  },
  tabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: theme.colors.lineLight,
    gap: 6,
  },
  tabBtnActive: {
    backgroundColor: theme.colors.dark,
  },
  tabLabel: { fontSize: 12.5, fontWeight: '700', color: theme.colors.ink500 },
  tabLabelActive: { color: '#FFFFFF' },
  tabBadge: {
    backgroundColor: '#E4E4E7',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
  },
  tabBadgeActive: {
    backgroundColor: theme.colors.brandPrimary,
  },
  tabBadgeText: { fontSize: 10, fontWeight: '800', color: theme.colors.ink900 },

  resultsList: { padding: 16, gap: 10, paddingBottom: 40 },
  loadMoreWrap: { alignItems: 'center', paddingVertical: 18 },
  loadMoreButton: { paddingHorizontal: 18, paddingVertical: 10 },
  loadMoreText: { color: theme.colors.brandPrimary, fontSize: 13, fontWeight: '700' },
  resultCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.white,
    padding: 12,
    borderRadius: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    gap: 12,
    ...theme.shadow.card,
  },
  thumbWrap: {
    width: 46,
    height: 46,
    borderRadius: 12,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  thumbImg: { width: '100%', height: '100%' },
  thumbFallback: { width: '100%', height: '100%', justifyContent: 'center', alignItems: 'center' },
  thumbLetter: { color: '#FFFFFF', fontSize: 18, fontWeight: '900' },
  vegBox: {
    width: 20,
    height: 20,
    borderRadius: 5,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.line,
  },
  vegDot: { width: 9, height: 9, borderRadius: 4.5 },
  resultText: { flex: 1 },
  resultTitle: { fontSize: 14.5, fontWeight: '800', color: theme.colors.ink900, flexShrink: 1 },
  resultSub: { fontSize: 12, color: theme.colors.ink500, marginTop: 2, fontWeight: '500' },
  ratingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: theme.colors.dark,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  ratingText: { color: '#FFF', fontSize: 10, fontWeight: '800' },
  statusBadge: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  statusBadgeClosed: {
    backgroundColor: theme.colors.brandPrimarySoft,
  },
  statusBadgeText: { color: '#16A34A', fontSize: 10, fontWeight: '900' },
  statusBadgeTextClosed: { color: theme.colors.brandPrimary },
  pricePill: {
    backgroundColor: theme.colors.dark,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  pricePillText: { color: '#FFF', fontSize: 12, fontWeight: '800' },
  origPriceText: { color: '#A1A1AA', fontSize: 10.5, fontWeight: '600', textDecorationLine: 'line-through' },
  dishTagGold: { backgroundColor: '#FEF3C7', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4 },
  dishTagGoldText: { color: '#B45309', fontSize: 9, fontWeight: '900' },
  dishTagGreen: { backgroundColor: '#DCFCE7', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4 },
  dishTagGreenText: { color: '#15803D', fontSize: 9, fontWeight: '900' },
  dishTagBlue: { backgroundColor: '#DBEAFE', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4 },
  dishTagBlueText: { color: '#1D4ED8', fontSize: 9, fontWeight: '900' },
  cuisinePill: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  cuisinePillText: { color: theme.colors.brandPrimary, fontSize: 11, fontWeight: '800' },

  recentSection: { padding: 20, paddingBottom: 40 },
  recentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  recentTitle: { fontSize: 16, fontWeight: '900', color: theme.colors.ink900 },
  clearAllText: { fontSize: 12.5, color: theme.colors.brandPrimary, fontWeight: '800' },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    backgroundColor: theme.colors.white,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.colors.line,
  },
  chipText: { fontSize: 13, color: theme.colors.ink700, fontWeight: '600' },
  cuisineChip: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  cuisineChipText: { fontSize: 13, color: theme.colors.brandPrimary, fontWeight: '700' },

  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 40, gap: 10 },
  loadingText: { color: theme.colors.ink500, fontSize: 13.5, fontWeight: '600' },
  emptyList: { flexGrow: 1 },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: theme.colors.ink900, textAlign: 'center' },
  emptySubtitle: { fontSize: 13, color: theme.colors.ink500, textAlign: 'center', paddingHorizontal: 20 },
});
