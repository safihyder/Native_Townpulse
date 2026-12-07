/**
 * RestaurantMenuScreen.tsx — Modern Light Red & Light Black restaurant menu
 * with overlapping hero card, horizontal signature picks, and 2-column item grid.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  FlatList,
  Image,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { appConfig } from '../../config/appConfig';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { useRestaurantSocket } from '../../hooks/useRestaurantSocket';
import { theme } from '../../theme/tokens';
import CustomizeSheet, { CustomizableItem } from './CustomizeSheet';
import {
  ChevronLeftIcon,
  ClockIcon,
  InfoIcon,
  LocationPinIcon,
  SearchIcon,
  StarIcon,
} from '../../components/SvgIcons';
import RestaurantInfoModal from './RestaurantInfoModal';

const { width: W } = Dimensions.get('window');
const HERO_H = 235;
const GRID_CARD_W = (W - 32 - 12) / 2;

// ── Types ──────────────────────────────────────────────────────────────────────
interface MenuItem {
  _id: string;
  name: string;
  description?: string;
  category: string;
  price: number;
  effectivePrice?: number;
  originalPrice?: number | null;
  isVeg: boolean;
  isAvailable: boolean;
  isBestSeller?: boolean;
  images?: string[];
  hasVariants?: boolean;
  variants?: { name: string; price: number; originalPrice?: number | null; isDefault?: boolean; addOns?: any[] }[];
  globalAddOns?: any[];
  prepTimeMinutes?: number;
  isCombo?: boolean;
  comboItems?: any[];
  freebie?: any;
}

interface Restaurant {
  _id: string;
  restaurantId: string;
  name: string;
  cuisine: string[];
  description?: string;
  banner?: string[];
  logo?: string;
  isOpen?: boolean;
  avgDeliveryTime?: string;
  deliveryFee?: number;
  rating?: number;
  numReviews?: number;
  type?: string;
  isServiceable?: boolean;
  serviceableMessage?: string | null;
  distanceKm?: number;
  estimatedDeliveryTime?: string;
}

interface Props {
  restaurantId: string;
  highlightItemId?: string;
  idToken?: string;
  currentUser?: { id?: string; name?: string; email?: string };
  onBack: () => void;
  onOpenCart: () => void;
}

async function apiFetch(path: string) {
  const res = await fetch(`${appConfig.apiBaseUrl}${path}`);
  const json = await res.json();
  if (!res.ok) throw new Error(json.message || 'Request failed');
  return json;
}

function effectivePrice(item: MenuItem): number {
  if (item.hasVariants && item.variants?.length) {
    const def = item.variants.find(v => v.isDefault) ?? item.variants[0];
    return def.price;
  }
  return item.effectivePrice ?? item.price;
}

function effectiveOriginalPrice(item: MenuItem): number | null {
  if (item.hasVariants && item.variants?.length) {
    const def = item.variants.find(v => v.isDefault) ?? item.variants[0];
    return def.originalPrice ?? null;
  }
  return item.originalPrice ?? null;
}

// ── Qty Control ────────────────────────────────────────────────────────────────
function QtyControl({
  item,
  restaurant,
  onCustomize,
  onBlockedAdd,
  fullWidth = false,
}: {
  item: MenuItem;
  restaurant: Restaurant;
  onCustomize: () => void;
  onBlockedAdd?: () => void;
  fullWidth?: boolean;
}) {
  const { addItem, removeItem, getQty } = useCart();
  const qty = getQty(item._id);
  const price = effectivePrice(item);
  const isCustomizable =
    (item.hasVariants && (item.variants?.length ?? 0) > 0) || (item.globalAddOns?.length ?? 0) > 0;
  const isUnserviceable = restaurant.isServiceable === false;
  const isClosed = restaurant.isOpen === false;
  const isBlocked = isClosed || isUnserviceable;

  const doAdd = () => {
    if (isBlocked) {
      onBlockedAdd?.();
      return;
    }
    if (isCustomizable) {
      onCustomize();
    } else {
      addItem(restaurant._id, restaurant.name, {
        itemId: item._id,
        name: item.name,
        price,
        isVeg: item.isVeg,
        category: item.category,
        image: item.images?.[0],
        freebie: item.freebie?.name ? item.freebie : null,
        comboItems: item.isCombo ? item.comboItems : undefined,
      });
    }
  };

  if (qty === 0) {
    return (
      <TouchableOpacity
        style={[
          ms.addBtn,
          fullWidth && { width: '100%', justifyContent: 'center' },
          isBlocked && ms.addBtnDisabled,
        ]}
        onPress={doAdd}
        activeOpacity={0.82}
      >
        <Text style={[ms.addBtnText, isBlocked && ms.addBtnTextDisabled]}>
          {isClosed ? '🔒 CLOSED' : 'ADD +'}
        </Text>
      </TouchableOpacity>
    );
  }

  return (
    <View style={[ms.stepper, fullWidth && { width: '100%', justifyContent: 'space-between' }]}>
      <TouchableOpacity style={ms.stepBtn} onPress={() => removeItem(item._id)}>
        <Text style={ms.stepIcon}>−</Text>
      </TouchableOpacity>
      <Text style={ms.stepCount}>{qty}</Text>
      <TouchableOpacity style={[ms.stepBtn, isBlocked && { opacity: 0.45 }]} onPress={doAdd}>
        <Text style={ms.stepIcon}>+</Text>
      </TouchableOpacity>
    </View>
  );
}

// ── 2-Column Grid Menu Item Card ───────────────────────────────────────────────
function MenuGridCard({
  item,
  restaurant,
  highlighted = false,
  onCustomize,
  onBlockedAdd,
}: {
  item: MenuItem;
  restaurant: Restaurant;
  highlighted?: boolean;
  onCustomize: () => void;
  onBlockedAdd?: () => void;
}) {
  const price = effectivePrice(item);
  const orig = effectiveOriginalPrice(item);
  const img = item.images?.[0];
  const isCustomizable =
    (item.hasVariants && (item.variants?.length ?? 0) > 0) || (item.globalAddOns?.length ?? 0) > 0;

  return (
    <TouchableOpacity
      activeOpacity={0.9}
      onPress={onCustomize}
      style={[
        ms.gridCard,
        highlighted && ms.gridCardHighlighted,
        !item.isAvailable && { opacity: 0.72 },
      ]}
    >
      {/* Image */}
      <View style={ms.gridImgWrap}>
        {img ? (
          <Image source={{ uri: img }} style={ms.gridImg} resizeMode="cover" />
        ) : (
          <LinearGradient colors={[theme.colors.brandPrimarySoft, '#FFE4E6']} style={ms.gridImgPlaceholder}>
            <Text style={ms.gridFallbackLetter}>{(item.name || 'F')[0].toUpperCase()}</Text>
          </LinearGradient>
        )}

        {/* Veg / Non-Veg Badge */}
        <View style={ms.vegBadge}>
          <View style={[ms.vegDot, { backgroundColor: item.isVeg ? '#16A34A' : theme.colors.brandPrimary }]} />
        </View>

        {/* Customisable pill */}
        {isCustomizable && (
          <View style={ms.customPill}>
            <Text style={ms.customPillText}>Custom</Text>
          </View>
        )}

        {/* Price tag */}
        <View style={ms.pricePill}>
          <Text style={ms.pricePillText}>₹{price}</Text>
          {orig != null && orig > price && <Text style={ms.priceStrike}>₹{orig}</Text>}
        </View>

        {/* Unavailable overlay */}
        {!item.isAvailable && (
          <View style={ms.unavailOverlay}>
            <View style={ms.unavailPill}>
              <Text style={ms.unavailPillText}>UNAVAILABLE</Text>
            </View>
          </View>
        )}
      </View>

      {/* Body */}
      <View style={ms.gridBody}>
        <Text style={ms.gridTitle} numberOfLines={1}>
          {item.name}
        </Text>
        {item.freebie?.name ? (
          <View style={ms.promoTag}>
            <Text style={ms.promoTagText} numberOfLines={1}>
              🎁 Free {item.freebie.quantity && item.freebie.quantity > 1 ? `${item.freebie.quantity}× ` : ''}{item.freebie.name}{item.freebie.variantName ? ` (${item.freebie.variantName})` : ''}
            </Text>
          </View>
        ) : item.isCombo && item.comboItems?.length ? (
          <>
            <View style={ms.promoTag}>
              <Text style={ms.promoTagText} numberOfLines={1}>
                Combo · {item.comboItems.length} items
              </Text>
            </View>
            <Text style={ms.gridDesc} numberOfLines={1}>
              {item.comboItems
                .map(c => `${c.quantity && c.quantity > 1 ? `${c.quantity}× ` : ''}${c.name}`)
                .join(', ')}
            </Text>
          </>
        ) : (
          <Text style={ms.gridDesc} numberOfLines={1}>
            {item.description || item.category}
          </Text>
        )}

        <View style={{ marginTop: 10 }}>
          {item.isAvailable ? (
            <QtyControl
              item={item}
              restaurant={restaurant}
              onCustomize={onCustomize}
              onBlockedAdd={onBlockedAdd}
              fullWidth
            />
          ) : (
            <View style={ms.unavailBtn}>
              <Text style={ms.unavailBtnText}>Out of stock</Text>
            </View>
          )}
        </View>
      </View>
    </TouchableOpacity>
  );
}

// ── Main Screen ────────────────────────────────────────────────────────────────
export default function RestaurantMenuScreen({
  restaurantId,
  highlightItemId,
  idToken,
  currentUser,
  onBack,
  onOpenCart,
}: Props) {
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [sections, setSections] = useState<{ title: string; data: MenuItem[] }[]>([]);
  const [bestSellers, setBestSellers] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeCategory, setActive] = useState('');
  const [activeBannerIdx, setActiveBannerIdx] = useState(0);
  const [infoVisible, setInfoVisible] = useState(false);
  const [infoInitialTab, setInfoInitialTab] = useState<'info' | 'comment'>('info');
  const openInfoModal = useCallback((tab: 'info' | 'comment') => {
    setInfoInitialTab(tab);
    setInfoVisible(true);
  }, []);
  const [menuQuery, setMenuQuery] = useState('');
  const [vegOnly, setVegOnly] = useState(false);

  const { cart, itemCount, subtotal, addItem } = useCart();
  const { showToast } = useToast();
  const { statusMap, onRestaurantUpdate } = useRestaurantSocket();

  const userLat = cart.deliveryAddress?.coordinates?.lat ?? cart.deliveryAddress?.lat;
  const userLng = cart.deliveryAddress?.coordinates?.lng ?? cart.deliveryAddress?.lng;

  const liveIsOpen = useMemo(() => {
    if (!restaurant) return true;
    const mapped = statusMap[restaurant.restaurantId];
    return mapped !== undefined ? mapped : restaurant.isOpen !== false;
  }, [restaurant, statusMap]);

  const effectiveRestaurant = useMemo(
    () => (restaurant ? { ...restaurant, isOpen: liveIsOpen } : null),
    [restaurant, liveIsOpen],
  );

  const notifyBlockedAdd = useCallback(() => {
    if (!liveIsOpen) {
      showToast({
        type: 'warning',
        title: 'Restaurant Closed',
        body: 'This restaurant is currently closed. You can browse the menu, but ordering is paused until it reopens.',
      });
      return;
    }
    showToast({
      type: 'warning',
      title: 'Out of Delivery Area',
      body:
        restaurant?.serviceableMessage ||
        'This restaurant does not deliver to your selected address.',
    });
  }, [liveIsOpen, restaurant?.serviceableMessage, showToast]);

  const [customizeItem, setCustomizeItem] = useState<CustomizableItem | null>(null);

  const scrollRef = useRef<ScrollView>(null);
  const sectionYRef = useRef<Record<string, number>>({});
  const bannerRef = useRef<FlatList>(null);
  const cartBarSlide = useRef(new Animated.Value(100)).current;

  // ── Load data ────────────────────────────────────────────────────────────────
  const loadMenu = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true);
      const coordQs =
        userLat != null && userLng != null
          ? `?lat=${encodeURIComponent(String(userLat))}&lng=${encodeURIComponent(String(userLng))}`
          : '';
      const restDoc = await apiFetch(`/api/restaurants/${restaurantId}${coordQs}`);
      const r: Restaurant = restDoc;
      setRestaurant(r);

      const itemsJson = await apiFetch(`/api/items/restaurant/${r._id}${coordQs}`);
      const items: MenuItem[] = itemsJson.items ?? [];

      const bs = items.filter(i => i.isBestSeller && i.isAvailable);
      const fallbackBs = bs.length > 0 ? bs : items.filter(i => i.images?.[0] && i.isAvailable).slice(0, 4);
      setBestSellers(fallbackBs.slice(0, 6));

      const map = new Map<string, MenuItem[]>();
      for (const item of items) {
        const cat = item.category || 'Other';
        if (!map.has(cat)) map.set(cat, []);
        map.get(cat)!.push(item);
      }
      const secs = Array.from(map.entries()).map(([title, data]) => ({ title, data }));

      let finalSecs = secs;
      if (highlightItemId) {
        let searchedItem: MenuItem | null = null;
        for (const sec of secs) {
          const found = sec.data.find(i => i._id === highlightItemId);
          if (found) {
            searchedItem = found;
            break;
          }
        }
        if (searchedItem) {
          finalSecs = [{ title: 'Searched Item', data: [searchedItem] }, ...secs];
        }
      }

      setSections(finalSecs);
      if (finalSecs.length) setActive(finalSecs[0].title);
    } catch (e: any) {
      console.error('[Menu]', e.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [restaurantId, userLat, userLng, highlightItemId]);

  useEffect(() => {
    loadMenu();
  }, [loadMenu]);

  useEffect(() => {
    onRestaurantUpdate.current = data => {
      if (data.restaurantId === restaurantId || data.restaurantId === restaurant?._id) {
        loadMenu();
      }
    };
  }, [loadMenu, onRestaurantUpdate, restaurantId, restaurant?._id]);

  const filteredSections = useMemo(() => {
    const q = menuQuery.trim().toLowerCase();
    return sections
      .map(sec => ({
        title: sec.title,
        data: sec.data.filter(it => {
          if (vegOnly && !it.isVeg) return false;
          if (q && !it.name.toLowerCase().includes(q) && !(it.description || '').toLowerCase().includes(q)) {
            return false;
          }
          return true;
        }),
      }))
      .filter(sec => sec.data.length > 0);
  }, [sections, menuQuery, vegOnly]);

  useEffect(() => {
    Animated.spring(cartBarSlide, {
      toValue: itemCount > 0 ? 0 : 100,
      useNativeDriver: true,
      tension: 80,
      friction: 10,
    }).start();
  }, [itemCount, cartBarSlide]);

  const banners: string[] = Array.isArray(restaurant?.banner)
    ? (restaurant!.banner as string[]).filter(Boolean)
    : [];

  useEffect(() => {
    if (banners.length <= 1) return;
    const timer = setInterval(() => {
      setActiveBannerIdx(prev => {
        const next = (prev + 1) % banners.length;
        bannerRef.current?.scrollToIndex({ index: next, animated: true });
        return next;
      });
    }, 3500);
    return () => clearInterval(timer);
  }, [banners.length]);

  const scrollToSection = useCallback((title: string) => {
    setActive(title);
    const y = sectionYRef.current[title];
    if (y != null) {
      scrollRef.current?.scrollTo({ y: Math.max(0, y - 16), animated: true });
    }
  }, []);

  const menuItemsById = useMemo(() => {
    const map: Record<string, CustomizableItem> = {};
    for (const sec of sections) {
      for (const it of sec.data) {
        map[it._id] = it as any;
      }
    }
    for (const it of bestSellers) {
      if (!map[it._id]) map[it._id] = it as any;
    }
    return map;
  }, [sections, bestSellers]);

  if (loading) {
    return (
      <View style={ms.loaderWrap}>
        <StatusBar barStyle="dark-content" backgroundColor={theme.colors.white} />
        <ActivityIndicator color={theme.colors.brandPrimary} size="large" />
        <Text style={ms.loaderText}>Loading menu…</Text>
      </View>
    );
  }

  const categories = filteredSections.map(s => s.title);

  return (
    <View style={ms.root}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ paddingBottom: 120 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadMenu(true)}
            tintColor={theme.colors.brandPrimary}
          />
        }
      >
        {/* ── Hero Banner ──────────────────────────────────────────────── */}
        <View style={ms.heroBanner}>
          <TouchableOpacity style={ms.backBtn} onPress={onBack} activeOpacity={0.85}>
            <ChevronLeftIcon size={20} color={theme.colors.ink900} />
          </TouchableOpacity>
          <TouchableOpacity style={ms.infoBtn} onPress={() => openInfoModal('info')} activeOpacity={0.85}>
            <InfoIcon size={20} color={theme.colors.ink900} />
          </TouchableOpacity>

          {banners.length > 0 ? (
            <>
              <FlatList
                ref={bannerRef}
                data={banners}
                keyExtractor={(_, i) => `banner-${i}`}
                getItemLayout={(_, index) => ({ length: W, offset: W * index, index })}
                renderItem={({ item: uri }) => (
                  <Image source={{ uri }} style={ms.bannerSlide} resizeMode="cover" />
                )}
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                onMomentumScrollEnd={e => {
                  const idx = Math.round(e.nativeEvent.contentOffset.x / W);
                  setActiveBannerIdx(idx);
                }}
              />
              {banners.length > 1 && (
                <View style={ms.dotsRow}>
                  {banners.map((_, i) => (
                    <View key={i} style={[ms.dot, i === activeBannerIdx && ms.dotActive]} />
                  ))}
                </View>
              )}
              <LinearGradient
                colors={['transparent', 'rgba(24,24,27,0.65)']}
                style={ms.bannerGradient}
                pointerEvents="none"
              />
            </>
          ) : (
            <LinearGradient
              colors={[theme.colors.dark, theme.colors.darkElevated]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={ms.bannerFallback}
            >
              <Text style={ms.bannerFallbackLetter}>{(restaurant?.name || 'R')[0].toUpperCase()}</Text>
            </LinearGradient>
          )}
        </View>

        {/* ── Overlapping Restaurant Info Card ─────────────────────────── */}
        <View style={ms.infoCard}>
          <View style={ms.infoTopRow}>
            {restaurant?.logo ? (
              <Image source={{ uri: restaurant.logo }} style={ms.restLogo} resizeMode="cover" />
            ) : null}
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                {liveIsOpen ? (
                  <View style={ms.openBadge}>
                    <Text style={ms.openBadgeText}>OPEN NOW</Text>
                  </View>
                ) : (
                  <View style={ms.closedStatusBadge}>
                    <Text style={ms.closedStatusBadgeText}>CLOSED</Text>
                  </View>
                )}
                <TouchableOpacity onPress={() => openInfoModal('info')} activeOpacity={0.75}>
                  <Text style={ms.moreInfoLink}>Info & Reviews ›</Text>
                </TouchableOpacity>
              </View>

              <Text style={ms.restaurantName} numberOfLines={2}>
                {restaurant?.name}
              </Text>
            </View>
          </View>

          {restaurant?.description ? (
            <Text style={ms.restaurantDesc} numberOfLines={2}>
              {restaurant.description}
            </Text>
          ) : (
            <Text style={ms.restaurantDesc} numberOfLines={1}>
              {(restaurant?.cuisine ?? []).join(' • ')}
            </Text>
          )}

          {/* Meta chips row (real backend values only) */}
          <View style={ms.metaRow}>
            {restaurant?.rating != null && Number(restaurant.rating) > 0 && (
              <TouchableOpacity
                style={[ms.metaChip, { backgroundColor: theme.colors.dark }]}
                onPress={() => openInfoModal('comment')}
                activeOpacity={0.8}
              >
                <StarIcon size={12} color="#FFFFFF" />
                <Text style={[ms.metaChipText, { color: '#FFFFFF' }]}>
                  {Number(restaurant.rating).toFixed(1)}
                  {restaurant.numReviews ? ` (${restaurant.numReviews})` : ''}
                </Text>
              </TouchableOpacity>
            )}
            {restaurant?.deliveryFee != null && (
              <View style={ms.metaChip}>
                <Text style={ms.metaChipText}>
                  {restaurant.deliveryFee === 0 ? 'Free delivery' : `₹${restaurant.deliveryFee} delivery`}
                </Text>
              </View>
            )}
            {(restaurant?.estimatedDeliveryTime || restaurant?.avgDeliveryTime) && (
              <View style={ms.metaChip}>
                <ClockIcon size={13} color={theme.colors.ink500} />
                <Text style={ms.metaChipText}>
                  {restaurant.estimatedDeliveryTime ?? restaurant.avgDeliveryTime}
                </Text>
              </View>
            )}
            {restaurant?.distanceKm != null && (
              <View style={ms.metaChip}>
                <LocationPinIcon size={13} color={theme.colors.brandPrimary} />
                <Text style={ms.metaChipText}>{Number(restaurant.distanceKm).toFixed(1)} km</Text>
              </View>
            )}
          </View>

          {!liveIsOpen && (
            <View style={ms.closedBanner}>
              <View style={ms.closedBannerIcon}>
                <Text style={{ fontSize: 16 }}>🔒</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={ms.closedBannerTitle}>Currently Closed · Browsing Only</Text>
                <Text style={ms.closedBannerMsg}>
                  You can explore all menu items, but selecting items and placing orders is locked until the restaurant reopens.
                </Text>
              </View>
            </View>
          )}

          {restaurant?.isServiceable === false && (
            <View style={ms.unserviceableBanner}>
              <Text style={ms.unserviceableTitle}>Out of Delivery Area</Text>
              <Text style={ms.unserviceableMsg}>
                {restaurant.serviceableMessage || 'This restaurant does not deliver to your selected address.'}
              </Text>
            </View>
          )}
        </View>

        {/* ── Signature Picks Horizontal ───────────────────────────────── */}
        {bestSellers.length > 0 && effectiveRestaurant && (
          <View style={ms.bsSection}>
            <View style={ms.bsSectionHeader}>
              <Text style={ms.bsSectionTitle}>Signature Picks</Text>
              <Text style={ms.bsSectionSub}>Chef favorites</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}>
              {bestSellers.map(item => (
                <MenuGridCard
                  key={`bs-${item._id}`}
                  item={item}
                  restaurant={effectiveRestaurant}
                  highlighted={highlightItemId === item._id}
                  onCustomize={() => setCustomizeItem(item as any)}
                  onBlockedAdd={notifyBlockedAdd}
                />
              ))}
            </ScrollView>
          </View>
        )}

        {/* ── In-Menu Search & Veg Filter ──────────────────────────────── */}
        <View style={ms.menuFilterBar}>
          <View style={ms.menuSearchBox}>
            <SearchIcon size={16} color={theme.colors.brandPrimary} />
            <TextInput
              style={ms.menuSearchInput}
              placeholder="Search in menu..."
              placeholderTextColor={theme.colors.ink500}
              value={menuQuery}
              onChangeText={setMenuQuery}
              autoCorrect={false}
            />
            {menuQuery.length > 0 && (
              <TouchableOpacity onPress={() => setMenuQuery('')}>
                <Text style={{ color: theme.colors.ink500, fontWeight: '800', fontSize: 13 }}>✕</Text>
              </TouchableOpacity>
            )}
          </View>
          <TouchableOpacity
            style={[ms.vegFilterBtn, vegOnly && ms.vegFilterBtnActive]}
            onPress={() => setVegOnly(v => !v)}
            activeOpacity={0.8}
          >
            <View style={[ms.vegFilterDot, { backgroundColor: vegOnly ? '#FFF' : '#16A34A' }]} />
            <Text style={[ms.vegFilterText, vegOnly && { color: '#FFF' }]}>Veg</Text>
          </TouchableOpacity>
        </View>

        {/* ── Category Pills ───────────────────────────────────────────── */}
        {categories.length > 1 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={ms.catScroll}>
            {categories.map(cat => {
              const active = activeCategory === cat;
              return (
                <TouchableOpacity
                  key={cat}
                  style={[ms.catPill, active && ms.catPillActive]}
                  onPress={() => scrollToSection(cat)}
                  activeOpacity={0.78}
                >
                  <Text style={[ms.catPillText, active && ms.catPillTextActive]}>{cat}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}

        {/* ── 2-Column Category Grid Sections ──────────────────────────── */}
        {filteredSections.length === 0 ? (
          <View style={ms.emptyWrap}>
            <Text style={ms.emptyTitle}>No matching items</Text>
            <Text style={ms.emptySubtitle}>
              {menuQuery || vegOnly
                ? 'Try clearing your menu search or Veg filter.'
                : 'This restaurant has not added menu items yet.'}
            </Text>
          </View>
        ) : (
          filteredSections.map(sec => (
            <View
              key={sec.title}
              style={ms.sectionWrap}
              onLayout={e => {
                sectionYRef.current[sec.title] = e.nativeEvent.layout.y;
              }}
            >
              <View style={ms.sectionHeader}>
                <Text style={ms.sectionTitle}>{sec.title}</Text>
                <View style={ms.sectionCountPill}>
                  <Text style={ms.sectionCount}>{sec.data.length}</Text>
                </View>
              </View>

              <View style={ms.gridWrap}>
                {sec.data.map(item =>
                  effectiveRestaurant ? (
                    <MenuGridCard
                      key={item._id}
                      item={item}
                      restaurant={effectiveRestaurant}
                      highlighted={highlightItemId === item._id}
                      onCustomize={() => setCustomizeItem(item as any)}
                      onBlockedAdd={notifyBlockedAdd}
                    />
                  ) : null,
                )}
              </View>
            </View>
          ))
        )}
      </ScrollView>

      {/* ── Floating Cart Bar ──────────────────────────────────────────── */}
      <Animated.View style={[ms.cartBar, { transform: [{ translateY: cartBarSlide }] }]}>
        <TouchableOpacity style={ms.cartBarInner} onPress={onOpenCart} activeOpacity={0.9}>
          <View style={ms.cartCountBadge}>
            <Text style={ms.cartCountText}>{itemCount}</Text>
          </View>
          <Text style={ms.cartBarLabel}>View Cart</Text>
          <Text style={ms.cartBarTotal}>₹{subtotal.toLocaleString('en-IN')}</Text>
          <Text style={ms.cartArrow}>→</Text>
        </TouchableOpacity>
      </Animated.View>

      <CustomizeSheet
        item={customizeItem}
        restaurantId={restaurant?._id || ''}
        restaurantName={restaurant?.name || ''}
        menuItemsById={menuItemsById}
        onConfirm={({ variantName, finalPrice, addons, addonTotal, freebie, comboItems }) => {
          if (!customizeItem || !effectiveRestaurant) return;
          if (effectiveRestaurant.isOpen === false || effectiveRestaurant.isServiceable === false) {
            notifyBlockedAdd();
            return;
          }
          addItem(effectiveRestaurant._id, effectiveRestaurant.name, {
            itemId: customizeItem._id,
            name: customizeItem.name,
            price: finalPrice - addonTotal,
            isVeg: customizeItem.isVeg,
            category: customizeItem.category,
            variantName,
            addons,
            addonTotal,
            image: customizeItem.images?.[0],
            freebie,
            comboItems,
          });
        }}
        onClose={() => setCustomizeItem(null)}
      />

      {effectiveRestaurant && (
        <RestaurantInfoModal
          visible={infoVisible}
          restaurant={effectiveRestaurant}
          idToken={idToken}
          currentUser={currentUser}
          initialTab={infoInitialTab}
          onReviewSubmitted={() => loadMenu(true)}
          onClose={() => setInfoVisible(false)}
        />
      )}
    </View>
  );
}

const ms = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.brandCanvasDark },
  loaderWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 14,
    backgroundColor: theme.colors.white,
  },
  loaderText: { color: theme.colors.ink500, fontSize: 14, fontWeight: '600' },

  // Hero
  heroBanner: {
    width: W,
    height: HERO_H,
    backgroundColor: theme.colors.dark,
  },
  bannerSlide: { width: W, height: HERO_H },
  bannerGradient: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 90 },
  bannerFallback: { width: W, height: HERO_H, justifyContent: 'center', alignItems: 'center' },
  bannerFallbackLetter: { fontSize: 64, fontWeight: '900', color: 'rgba(255,255,255,0.22)' },
  dotsRow: {
    position: 'absolute',
    bottom: 36,
    flexDirection: 'row',
    alignSelf: 'center',
    gap: 6,
  },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.45)' },
  dotActive: { backgroundColor: theme.colors.brandPrimary, width: 20 },
  backBtn: {
    position: 'absolute',
    top: 46,
    left: 16,
    zIndex: 20,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.92)',
    justifyContent: 'center',
    alignItems: 'center',
    ...theme.shadow.card,
  },
  infoBtn: {
    position: 'absolute',
    top: 46,
    right: 16,
    zIndex: 20,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.92)',
    justifyContent: 'center',
    alignItems: 'center',
    ...theme.shadow.card,
  },

  // Overlapping Info Card
  infoCard: {
    marginHorizontal: 16,
    marginTop: -26,
    padding: 18,
    backgroundColor: theme.colors.white,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    ...theme.shadow.card,
  },
  infoTopRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 4 },
  restLogo: {
    width: 50,
    height: 50,
    borderRadius: 12,
    backgroundColor: theme.colors.lineLight,
    borderWidth: 1,
    borderColor: theme.colors.line,
  },
  openBadge: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  openBadgeText: { fontSize: 10, fontWeight: '900', color: '#16A34A', letterSpacing: 0.5 },
  closedStatusBadge: {
    backgroundColor: theme.colors.brandPrimarySoft,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  closedStatusBadgeText: { color: theme.colors.brandPrimary, fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  moreInfoLink: { color: theme.colors.brandPrimary, fontSize: 12, fontWeight: '800' },
  restaurantName: { fontSize: 21, fontWeight: '900', color: theme.colors.ink900, lineHeight: 26 },
  restaurantDesc: { fontSize: 13, color: theme.colors.ink500, lineHeight: 18, marginTop: 6, marginBottom: 12 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.colors.lineLight,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  metaChipText: { fontSize: 11.5, color: theme.colors.ink700, fontWeight: '700' },

  closedBanner: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: theme.colors.dark,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: 'rgba(225,29,72,0.4)',
  },
  closedBannerIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(225,29,72,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closedBannerTitle: { color: '#FFFFFF', fontSize: 13, fontWeight: '800', marginBottom: 2 },
  closedBannerMsg: { color: '#D4D4D8', fontSize: 11.5, lineHeight: 16, fontWeight: '500' },

  unserviceableBanner: {
    marginTop: 12,
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  unserviceableTitle: { color: theme.colors.brandPrimaryDark, fontSize: 13, fontWeight: '800', marginBottom: 2 },
  unserviceableMsg: { color: theme.colors.brandPrimary, fontSize: 12, lineHeight: 17, fontWeight: '500' },

  // Signature Picks
  bsSection: { marginTop: 22 },
  bsSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  bsSectionTitle: { fontSize: 18, fontWeight: '900', color: theme.colors.ink900 },
  bsSectionSub: { fontSize: 12, color: theme.colors.ink500, fontWeight: '600' },

  // Filter & Search
  menuFilterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    marginTop: 20,
  },
  menuSearchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: theme.colors.white,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
    borderWidth: 1,
    borderColor: theme.colors.line,
  },
  menuSearchInput: {
    flex: 1,
    fontSize: 13.5,
    color: theme.colors.ink900,
    fontWeight: '600',
    paddingVertical: 0,
  },
  vegFilterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.line,
  },
  vegFilterBtnActive: { backgroundColor: '#16A34A', borderColor: '#16A34A' },
  vegFilterDot: { width: 8, height: 8, borderRadius: 4 },
  vegFilterText: { fontSize: 13, fontWeight: '800', color: theme.colors.ink900 },

  catScroll: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4, gap: 8 },
  catPill: {
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.line,
  },
  catPillActive: { backgroundColor: theme.colors.brandPrimary, borderColor: theme.colors.brandPrimary },
  catPillText: { fontSize: 12.5, fontWeight: '700', color: theme.colors.ink500 },
  catPillTextActive: { color: '#FFF', fontWeight: '800' },

  // Sections & 2-Column Grid
  sectionWrap: { marginTop: 20, paddingHorizontal: 16 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 18, fontWeight: '900', color: theme.colors.ink900 },
  sectionCountPill: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  sectionCount: { fontSize: 11, color: theme.colors.brandPrimary, fontWeight: '800' },
  gridWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },

  gridCard: {
    width: GRID_CARD_W,
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    ...theme.shadow.card,
  },
  gridCardHighlighted: {
    borderColor: theme.colors.brandPrimary,
    borderWidth: 1.5,
  },
  gridImgWrap: {
    width: '100%',
    height: 112,
    backgroundColor: theme.colors.brandPrimarySoft,
    position: 'relative',
  },
  gridImg: { width: '100%', height: '100%' },
  gridImgPlaceholder: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  gridFallbackLetter: { fontSize: 32, fontWeight: '900', color: theme.colors.brandPrimary },
  vegBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    width: 18,
    height: 18,
    borderRadius: 4,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  vegDot: { width: 8, height: 8, borderRadius: 4 },
  customPill: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  customPillText: { fontSize: 9.5, fontWeight: '800', color: theme.colors.brandPrimary },
  pricePill: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    backgroundColor: theme.colors.dark,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  pricePillText: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '900' },
  priceStrike: { color: '#A1A1AA', fontSize: 10, textDecorationLine: 'line-through', fontWeight: '600' },
  unavailOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(24,24,27,0.58)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  unavailPill: {
    backgroundColor: theme.colors.dark,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  unavailPillText: { color: '#FFFFFF', fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },

  gridBody: { padding: 10 },
  gridTitle: { fontSize: 14, fontWeight: '800', color: theme.colors.ink900 },
  gridDesc: { fontSize: 11, color: theme.colors.ink500, marginTop: 2, fontWeight: '500' },
  promoTag: {
    alignSelf: 'flex-start',
    backgroundColor: theme.colors.brandPrimarySoft,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
    marginTop: 4,
  },
  promoTagText: { fontSize: 10, color: theme.colors.brandPrimary, fontWeight: '800' },

  // Buttons & Stepper
  addBtn: {
    borderWidth: 1.5,
    borderColor: theme.colors.brandPrimary,
    borderRadius: 10,
    paddingVertical: 7,
    alignItems: 'center',
    backgroundColor: theme.colors.white,
  },
  addBtnDisabled: { borderColor: theme.colors.line, backgroundColor: theme.colors.lineLight },
  addBtnText: { color: theme.colors.brandPrimary, fontSize: 12.5, fontWeight: '900' },
  addBtnTextDisabled: { color: theme.colors.ink500 },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.brandPrimary,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  stepBtn: { paddingHorizontal: 6 },
  stepIcon: { color: '#FFF', fontSize: 17, fontWeight: '800', lineHeight: 19 },
  stepCount: { color: '#FFF', fontWeight: '900', fontSize: 14, minWidth: 18, textAlign: 'center' },
  unavailBtn: {
    borderRadius: 10,
    paddingVertical: 7,
    alignItems: 'center',
    backgroundColor: theme.colors.lineLight,
  },
  unavailBtnText: { color: theme.colors.ink500, fontSize: 11.5, fontWeight: '700' },

  // Cart bar
  cartBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 20,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 14,
    elevation: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  cartBarInner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.dark,
    borderRadius: 16,
    paddingHorizontal: 18,
    paddingVertical: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: 'rgba(225,29,72,0.45)',
  },
  cartCountBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: theme.colors.brandPrimary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cartCountText: { color: '#FFF', fontWeight: '900', fontSize: 13 },
  cartBarLabel: { flex: 1, color: '#FFF', fontWeight: '800', fontSize: 15 },
  cartBarTotal: { color: '#FFF', fontWeight: '900', fontSize: 15 },
  cartArrow: { color: theme.colors.brandRedLight, fontSize: 17, fontWeight: '800' },

  emptyWrap: { paddingVertical: 50, alignItems: 'center', gap: 8 },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: theme.colors.ink900 },
  emptySubtitle: { fontSize: 13, color: theme.colors.ink500, textAlign: 'center', paddingHorizontal: 32 },
});
