import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  FlatList,
  Image,
  Linking,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { checkDeliveryArea, getCoupons, getHomeBanners, getRestaurants, searchItems } from '../../services/userApi';
import { appConfig } from '../../config/appConfig';
import { useRestaurantSocket } from '../../hooks/useRestaurantSocket';
import { warmCache } from '../../services/searchCache';
import SearchScreen from './SearchScreen';
import { fetchLiveLocation, type LocationResult } from '../../services/locationService';
import {
  ArrowRightIcon,
  CartIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  LocationPinIcon,
  StarIcon,
} from '../../components/SvgIcons';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { LocationSelectorModal } from './LocationSelectorModal';
import { resolveItemPricing } from '../../utils/itemPricing';
import {
  CategoryFolderCard,
  CategoryFolderGrid,
  type CategoryFolder,
} from './components/CategoryFolderGrid';
import { CategoryFolderModal } from './components/CategoryFolderModal';
import { DiamondRestaurantCarousel } from './components/DiamondRestaurantCarousel';
import { NearbyRestaurantsMapModal } from './components/NearbyRestaurantsMapModal';
import { PopularItemsGrid } from './components/PopularItemsGrid';

const { width: SCREEN_W } = Dimensions.get('window');
const BANNER_W = SCREEN_W - 40;
const GRID_CARD_W = (SCREEN_W - 40 - 12) / 2;
const ITEM_CARD_W = Math.min(176, Math.max(148, (SCREEN_W - 40) * 0.56));

// Light Red & Light Black Theme Palette (matching new TownPulse logo)
const THEME = {
  bg: '#FAFAFA',
  card: '#FFFFFF',
  dark: '#18181B',
  darkElevated: '#27272A',
  ink: '#18181B',
  inkMuted: '#71717A',
  inkSubtle: '#A1A1AA',
  red: '#E11D48',
  redLight: '#FB7185',
  redSoft: '#FFF1F2',
  redBorder: '#FFE4E6',
  border: '#F4F4F5',
};

type Props = {
  idToken: string;
  userName: string;
  cartItemCount?: number;
  onScrollDirection?: (dir: 'up' | 'down') => void;
  onOpenRestaurant: (id: string, itemId?: string) => void;
  onOpenCart?: () => void;
  onOpenProfile?: () => void;
  onOpenOrders?: () => void;
  onOpenTracking?: (order: any) => void;
};

type SeeAllMode = null | 'restaurants' | 'items' | 'categories';
type AvailabilityState = 'checking' | 'available' | 'outside' | 'location_required' | 'error';

export function UserHomeTab({
  idToken,
  cartItemCount = 0,
  onScrollDirection,
  onOpenRestaurant,
  onOpenCart,
  onOpenTracking,
}: Props) {
  const { setDeliveryAddress, cart, isHydrated, addItem } = useCart();
  const { showToast } = useToast();
  const [banners, setBanners] = useState<any[]>([]);
  const [restaurants, setRestaurants] = useState<any[]>([]);
  const [popularItems, setPopularItems] = useState<any[]>([]);
  const [coupons, setCoupons] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [availability, setAvailability] = useState<AvailabilityState>('checking');

  const [searchVisible, setSearchVisible] = useState(false);
  const [locationSelectorVisible, setLocationSelectorVisible] = useState(false);
  const [locationAddress, setLocationAddress] = useState('Loading...');
  const [activeBannerIdx, setActiveBannerIdx] = useState(0);
  const [activeOrder, setActiveOrder] = useState<any>(null);
  const [activeFilter, setActiveFilter] = useState('All');
  const [selectedFolder, setSelectedFolder] = useState<CategoryFolder | null>(null);
  const [mapModalVisible, setMapModalVisible] = useState(false);

  // See All modal state
  const [seeAllMode, setSeeAllMode] = useState<SeeAllMode>(null);
  const [vegOnlyItems, setVegOnlyItems] = useState(false);
  const [openOnlyRest, setOpenOnlyRest] = useState(false);

  const { statusMap, onRestaurantUpdate } = useRestaurantSocket();
  const bannerRef = useRef<FlatList>(null);
  const scrollViewRef = useRef<ScrollView>(null);
  const lastScrollYRef = useRef(0);
  const loadRequestIdRef = useRef(0);
  const bannerLocationKeyRef = useRef<string | null>(null);

  const fetchActiveOrder = useCallback(async () => {
    try {
      const res = await fetch(`${appConfig.apiBaseUrl}/api/orders/my-orders?t=${Date.now()}`, {
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Cache-Control': 'no-cache',
          Pragma: 'no-cache',
        },
      });
      const json = await res.json();
      if (json.success && (json.orders || json.data)) {
        const orderList = json.orders ?? json.data ?? [];
        const active = orderList.find(
          (o: any) => !['DELIVERED', 'CANCELLED', 'CANCELED', 'REJECTED'].includes((o.status || '').toUpperCase()),
        );
        setActiveOrder(active || null);
      }
    } catch {
      /* silent */
    }
  }, [idToken]);

  useEffect(() => {
    fetchActiveOrder();
    const interval = setInterval(fetchActiveOrder, 30000);
    return () => clearInterval(interval);
  }, [fetchActiveOrder]);

  useEffect(() => {
    if (!isHydrated) return;

    if (cart.deliveryAddress) {
      setLocationAddress(
        cart.deliveryAddress.name === 'Current Location'
          ? cart.deliveryAddress.fullAddress
          : `${cart.deliveryAddress.name} - ${cart.deliveryAddress.fullAddress}`,
      );
    } else {
      fetchLiveLocation()
        .then((loc: LocationResult) => {
          setLocationAddress(loc.address);
          setDeliveryAddress({
            name: 'Current Location',
            fullAddress: loc.address,
            lat: loc.coords.latitude,
            lng: loc.coords.longitude,
          });
        })
        .catch(() => setLocationAddress('Enable location'));
    }
  }, [isHydrated, cart.deliveryAddress, setDeliveryAddress]);

  const loadData = useCallback(async () => {
    if (!isHydrated) return;

    const requestId = ++loadRequestIdRef.current;
    try {
      const lat = cart.deliveryAddress?.coordinates?.lat ?? cart.deliveryAddress?.lat;
      const lng = cart.deliveryAddress?.coordinates?.lng ?? cart.deliveryAddress?.lng;
      const city = cart.deliveryAddress?.city;

      const hasCoords = lat != null && lng != null;
      const locationKey = hasCoords
        ? `coords:${lat},${lng}`
        : `no-coordinates:${city || ''}`;
      if (bannerLocationKeyRef.current !== locationKey) {
        bannerLocationKeyRef.current = locationKey;
        setBanners([]);
        setRestaurants([]);
        setPopularItems([]);
        setCoupons([]);
        setActiveBannerIdx(0);
        setAvailability('checking');
        setLoading(true);
      }

      if (!hasCoords) {
        setAvailability('location_required');
        setLoading(false);
        return;
      }

      const areaRes = await checkDeliveryArea(Number(lat), Number(lng));
      if (requestId !== loadRequestIdRef.current) return;
      if (!areaRes?.success || !areaRes?.data?._id) {
        setBanners([]);
        setRestaurants([]);
        setPopularItems([]);
        setCoupons([]);
        setAvailability('outside');
        setLoading(false);
        return;
      }

      const restParams: any = { limit: 50, ...(hasCoords ? { lat, lng } : {}) };
      const bannerParams: { lat?: number; lng?: number; city?: string } = {
        ...(hasCoords ? { lat, lng } : {}),
        ...(city ? { city } : {}),
      };
      const itemParams: any = {
        sortBy: 'popular',
        limit: 60,
        isAvailable: true,
        ...(hasCoords ? { lat, lng } : {}),
      };

      warmCache(false, hasCoords ? { lat, lng } : undefined).catch(() => {});

      const [bannerRes, restRes, itemRes, couponRes] = await Promise.all([
        getHomeBanners(bannerParams).catch(() => ({ banners: [] })),
        getRestaurants(restParams).catch(() => ({ restaurants: [] })),
        searchItems(itemParams).catch(() => ({ items: [] })),
        getCoupons(idToken).catch(() => ({ coupons: [] })),
      ]);

      if (requestId !== loadRequestIdRef.current) return;

      const loadedBanners = (bannerRes as any)?.banners || (bannerRes as any)?.data;
      setBanners(Array.isArray(loadedBanners) ? loadedBanners : []);
      setRestaurants(restRes?.restaurants ?? []);
      setPopularItems(itemRes?.items ?? (itemRes as any)?.data ?? []);
      setCoupons(couponRes?.coupons ?? (couponRes as any)?.data ?? []);
      setAvailability('available');
    } catch {
      if (requestId === loadRequestIdRef.current) {
        setBanners([]);
        setRestaurants([]);
        setPopularItems([]);
        setCoupons([]);
        setAvailability('error');
      }
    } finally {
      if (requestId === loadRequestIdRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [idToken, cart.deliveryAddress, isHydrated]);

  useEffect(() => {
    onRestaurantUpdate.current = () => {
      warmCache(true);
      loadData();
    };
  }, [loadData, onRestaurantUpdate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Auto-scroll banner carousel reliably
  useEffect(() => {
    if (banners.length < 2) return;
    const timer = setInterval(() => {
      setActiveBannerIdx(prev => {
        const next = (prev + 1) % banners.length;
        bannerRef.current?.scrollToIndex({ index: next, animated: true });
        return next;
      });
    }, 4500);
    return () => clearInterval(timer);
  }, [banners.length]);

  const getIsOpen = useCallback(
    (r: any) =>
      statusMap[r.restaurantId] !== undefined ? statusMap[r.restaurantId] : r.isOpen !== false,
    [statusMap],
  );

  const filteredRestaurants = useMemo(() => {
    let list = [...restaurants];
    switch (activeFilter) {
      case 'Open now':
        list = list.filter(r => getIsOpen(r));
        break;
      case 'Top rated':
        list = list.sort((a, b) => (b.rating || 0) - (a.rating || 0));
        break;
      case 'Fast delivery':
        list = list.sort((a, b) => (a.distanceKm ?? 99) - (b.distanceKm ?? 99));
        break;
      case 'Pure veg':
        list = list.filter(r => r.isPureVeg === true);
        break;
      default:
        break;
    }
    return list;
  }, [restaurants, activeFilter, getIsOpen]);

  const modalRestaurants = useMemo(() => {
    if (!openOnlyRest) return filteredRestaurants;
    return filteredRestaurants.filter(r => getIsOpen(r));
  }, [filteredRestaurants, openOnlyRest, getIsOpen]);

  const modalItems = useMemo(() => {
    if (!vegOnlyItems) return popularItems;
    return popularItems.filter(it => it.isVeg === true);
  }, [popularItems, vegOnlyItems]);

  const topRatedRestaurants = useMemo(() => {
    const rated = restaurants.filter(r => Number(r.rating || 0) > 0);
    const source = rated.length > 0 ? rated : restaurants;
    return [...source].sort((a, b) => Number(b.rating || 0) - Number(a.rating || 0));
  }, [restaurants]);

  const categoryFolders = useMemo<CategoryFolder[]>(() => {
    const groups = new Map<string, any[]>();
    for (const item of popularItems) {
      const rawCat = typeof item.category === 'string' ? item.category.trim() : '';
      const catName = rawCat || 'Popular';
      const existing = groups.get(catName);
      if (existing) {
        existing.push(item);
      } else {
        groups.set(catName, [item]);
      }
    }
    return Array.from(groups.entries())
      .map(([name, items]) => ({
        name,
        items,
        thumbnails: items
          .map(it => it.images?.[0] || it.image)
          .filter((url): url is string => typeof url === 'string' && url.length > 0)
          .slice(0, 4),
      }))
      .sort((a, b) => b.items.length - a.items.length);
  }, [popularItems]);

  const handleQuickAdd = useCallback(
    (item: any) => {
      const rId = item.restaurant?.restaurantId || item.restaurant?._id || item.restaurantId;
      const rName = item.restaurant?.name || item.restaurantName || 'Restaurant';
      if (!rId) return;
      const { displayPrice } = resolveItemPricing(item);
      addItem(rId, rName, {
        itemId: item._id,
        name: item.name,
        price: displayPrice,
        isVeg: Boolean(item.isVeg),
        category: item.category,
        image: item.images?.[0] || item.image,
      });
      showToast({
        type: 'success',
        title: 'Added to cart',
        body: `${item.name} added from ${rName}`,
      });
    },
    [addItem, showToast],
  );

  const handleBannerPress = (item: any) => {
    if (item.linkType === 'RESTAURANT' && item.linkId) {
      onOpenRestaurant(item.linkId);
    } else if (item.linkType === 'ITEM' && item.restaurantId && item.linkId) {
      onOpenRestaurant(item.restaurantId, item.linkId);
    } else if (item.linkType === 'EXTERNAL' && item.linkId) {
      Linking.openURL(item.linkId).catch(() => {});
    }
  };

  const renderRestaurantGridCard = (r: any, idx: number, fullWidth = false) => {
    const restaurantImg = r.logo || (Array.isArray(r.banner) ? r.banner[0] : r.banner);
    const isOpen = getIsOpen(r);
    const rId = r.restaurantId || r._id;
    const distLabel = r.distanceKm != null ? `${Number(r.distanceKm).toFixed(1)} km` : null;
    const etaLabel = r.estimatedDeliveryTime || r.avgDeliveryTime || null;

    return (
      <TouchableOpacity
        key={`rest-${rId}-${idx}`}
        style={[s.gridCard, fullWidth && s.restaurantFeatureCard]}
        onPress={() => onOpenRestaurant(rId)}
        activeOpacity={0.88}
      >
        <View style={[s.gridImageWrap, fullWidth && s.restaurantFeatureImageWrap]}>
          {restaurantImg ? (
            <Image source={{ uri: restaurantImg }} style={s.gridImage} resizeMode="cover" />
          ) : (
            <LinearGradient colors={[THEME.dark, THEME.darkElevated]} style={s.gridImageFallback}>
              <Text style={s.gridImageLetter}>{(r.name ?? 'R')[0]}</Text>
            </LinearGradient>
          )}

          {!isOpen ? (
            <View style={s.closedOverlay}>
              <View style={s.closedPill}>
                <Text style={s.closedPillText}>CLOSED</Text>
              </View>
            </View>
          ) : etaLabel ? (
            <View style={s.etaBadge}>
              <Text style={s.etaBadgeText}>{etaLabel}</Text>
            </View>
          ) : null}

          {r.rating != null && Number(r.rating) > 0 && (
            <View style={s.ratingBadge}>
              <StarIcon size={11} color="#FFFFFF" />
              <Text style={s.ratingBadgeText}>{Number(r.rating).toFixed(1)}</Text>
            </View>
          )}
        </View>

        <View style={[s.gridCardBody, fullWidth && s.restaurantFeatureBody]}>
          <Text
            style={[
              s.gridCardTitle,
              fullWidth && s.restaurantFeatureTitle,
              !isOpen && { color: THEME.inkMuted },
            ]}
            numberOfLines={1}
          >
            {r.name}
          </Text>
          <Text style={[s.gridCardSub, fullWidth && s.restaurantFeatureSub]} numberOfLines={1}>
            {(r.cuisine ?? []).slice(0, 2).join(' · ') || 'Restaurant'}
          </Text>
          <View style={s.gridCardFooter}>
            {distLabel ? (
              <Text style={s.gridMetaText}>{distLabel}</Text>
            ) : (
              <Text style={s.gridMetaText}>{r.numReviews ? `${r.numReviews} reviews` : 'Nearby'}</Text>
            )}
            <Text style={[s.gridStatusText, { color: isOpen ? THEME.red : THEME.inkMuted }]}>
              {isOpen ? 'Order now' : 'View menu'}
            </Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const renderItemGridCard = (it: any, idx: number, compact = false) => {
    const imgUrl = it.images?.[0] || it.image;
    const rId = it.restaurant?.restaurantId || it.restaurant?._id || it.restaurantId;
    const rName = it.restaurant?.name || it.restaurantName || 'Restaurant';
    const { displayPrice, originalPrice } = resolveItemPricing(it);

    return (
      <TouchableOpacity
        key={`item-${it._id || idx}`}
        style={[s.gridCard, compact && s.compactItemCard]}
        onPress={() => rId && onOpenRestaurant(rId, it._id)}
        activeOpacity={0.88}
      >
        <View style={[s.gridImageWrap, compact && s.compactItemImageWrap]}>
          {imgUrl ? (
            <Image source={{ uri: imgUrl }} style={s.gridImage} resizeMode="cover" />
          ) : (
            <LinearGradient colors={[THEME.redSoft, '#FFE4E6']} style={s.gridImageFallback}>
              <Text style={{ fontSize: compact ? 24 : 30 }}>🍽️</Text>
            </LinearGradient>
          )}
          <View style={s.vegBadge}>
            <View style={[s.vegDot, { backgroundColor: it.isVeg ? '#16A34A' : THEME.red }]} />
          </View>
          {(it.freebie?.name || it.isCombo || it.isBestSeller) && (
            <View style={[s.itemPromoBadge, it.freebie?.name ? s.itemPromoGreen : it.isCombo ? s.itemPromoBlue : s.itemPromoGold]}>
              <Text style={s.itemPromoText}>
                {it.freebie?.name ? 'FREEBIE' : it.isCombo ? 'COMBO' : 'BEST'}
              </Text>
            </View>
          )}
          <View style={[s.priceTag, { flexDirection: 'row', alignItems: 'center', gap: 4 }]}>
            {originalPrice != null && originalPrice > displayPrice ? (
              <Text style={s.origPriceTagText}>₹{originalPrice}</Text>
            ) : null}
            <Text style={s.priceTagText}>₹{displayPrice}</Text>
          </View>
        </View>

        <View style={[s.gridCardBody, compact && s.compactItemBody]}>
          <Text style={[s.gridCardTitle, compact && s.compactItemTitle]} numberOfLines={1}>
            {it.name}
          </Text>
          <Text style={[s.gridCardSub, compact && s.compactItemSub]} numberOfLines={1}>
            {rName}
          </Text>
          <View style={[s.gridCardFooter, compact && s.compactItemFooter]}>
            <Text style={s.gridMetaText} numberOfLines={1}>
              {it.category || 'Popular'}
            </Text>
            <Text style={[s.gridStatusText, { color: THEME.red }]}>Add +</Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={s.root}>
      {searchVisible && (
        <SearchScreen
          onClose={() => setSearchVisible(false)}
          onSelectRestaurant={(id, itemId) => {
            setSearchVisible(false);
            onOpenRestaurant(id, itemId);
          }}
        />
      )}

      {/* ── Clean Light Header ───────────────────────────────────── */}
      <View style={s.header}>
        <View style={s.headerLeft}>
          <Image
            source={require('../../../assets/images/logo.png')}
            style={s.brandLogo}
            resizeMode="contain"
          />
          <LocationPinIcon size={22} color={THEME.red} />
          <View style={s.headerLocationCol}>
            <Text style={s.deliveryLabel}>DELIVERING TO</Text>
            <TouchableOpacity
              style={s.locationRow}
              activeOpacity={0.75}
              onPress={() => setLocationSelectorVisible(true)}
            >
              <Text style={s.locationText} numberOfLines={1}>
                {locationAddress}
              </Text>
              <ChevronDownIcon size={15} color={THEME.red} />
            </TouchableOpacity>
          </View>
        </View>

        <View style={s.headerRight}>
          <TouchableOpacity style={s.iconBtn} onPress={onOpenCart} activeOpacity={0.75}>
            <CartIcon size={20} color={THEME.dark} />
            {cartItemCount > 0 ? (
              <View style={s.cartBadge}>
                <Text style={s.cartBadgeText}>{cartItemCount}</Text>
              </View>
            ) : null}
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        ref={scrollViewRef}
        style={s.scroll}
        contentContainerStyle={s.scrollContent}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={e => {
          if (!onScrollDirection) return;
          const y = e.nativeEvent.contentOffset.y;
          const delta = y - lastScrollYRef.current;
          if (y <= 16) {
            onScrollDirection('up');
          } else if (delta > 14) {
            onScrollDirection('down');
          } else if (delta < -14) {
            onScrollDirection('up');
          }
          lastScrollYRef.current = y;
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadData();
            }}
            tintColor={THEME.red}
          />
        }
      >
        {availability === 'checking' || loading ? (
          <View style={s.loadingBox}>
            <ActivityIndicator color={THEME.red} size="large" />
          </View>
        ) : availability === 'outside' ? (
          <View style={s.availabilityState}>
            <Text style={s.availabilityIcon}>📍</Text>
            <Text style={s.availabilityTitle}>We’re not delivering in your area</Text>
            <Text style={s.availabilityMessage}>
              We haven’t reached this location yet. Try another delivery address to see what’s available.
            </Text>
            <TouchableOpacity
              style={s.availabilityButton}
              onPress={() => setLocationSelectorVisible(true)}
              activeOpacity={0.85}
            >
              <Text style={s.availabilityButtonText}>Change delivery location</Text>
            </TouchableOpacity>
          </View>
        ) : availability === 'location_required' ? (
          <View style={s.availabilityState}>
            <Text style={s.availabilityIcon}>📍</Text>
            <Text style={s.availabilityTitle}>Choose a delivery location</Text>
            <Text style={s.availabilityMessage}>
              Select an address so we can check whether delivery is available there.
            </Text>
            <TouchableOpacity
              style={s.availabilityButton}
              onPress={() => setLocationSelectorVisible(true)}
              activeOpacity={0.85}
            >
              <Text style={s.availabilityButtonText}>Select delivery location</Text>
            </TouchableOpacity>
          </View>
        ) : availability === 'error' ? (
          <View style={s.availabilityState}>
            <Text style={s.availabilityIcon}>!</Text>
            <Text style={s.availabilityTitle}>Couldn’t check this location</Text>
            <Text style={s.availabilityMessage}>
              Please check your connection and try again.
            </Text>
            <TouchableOpacity
              style={s.availabilityButton}
              onPress={() => loadData()}
              activeOpacity={0.85}
            >
              <Text style={s.availabilityButtonText}>Try again</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {/* ── Interactive Banner Carousel / Promo Card ──────────── */}
            {banners.length > 0 ? (
              <View style={s.bannerSection}>
                <FlatList
                  ref={bannerRef}
                  data={banners}
                  keyExtractor={(item, idx) => item.id || item._id || String(idx)}
                  getItemLayout={(_, index) => ({
                    length: BANNER_W + 14,
                    offset: (BANNER_W + 14) * index,
                    index,
                  })}
                  renderItem={({ item }) => (
                    <TouchableOpacity
                      activeOpacity={0.92}
                      style={[s.bannerSlide, { width: BANNER_W }]}
                      onPress={() => handleBannerPress(item)}
                    >
                      {item.imageUrl ? (
                        <Image
                          source={{ uri: item.imageUrl }}
                          style={s.bannerImageFull}
                          resizeMode="cover"
                        />
                      ) : (
                        <LinearGradient
                          colors={item.gradient ?? [THEME.dark, THEME.red]}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 1 }}
                          style={s.bannerFallbackGrad}
                        >
                          <Text style={s.bannerTitle}>{item.title}</Text>
                          {item.subtitle ? <Text style={s.bannerSub}>{item.subtitle}</Text> : null}
                        </LinearGradient>
                      )}
                      {item.title && item.imageUrl ? (
                        <LinearGradient
                          colors={['transparent', 'rgba(24,24,27,0.78)']}
                          style={s.bannerOverlay}
                        >
                          <Text style={s.bannerOverlayTitle} numberOfLines={1}>
                            {item.title}
                          </Text>
                          {item.subtitle ? (
                            <Text style={s.bannerOverlaySub} numberOfLines={1}>
                              {item.subtitle}
                            </Text>
                          ) : null}
                        </LinearGradient>
                      ) : null}
                    </TouchableOpacity>
                  )}
                  horizontal
                  pagingEnabled
                  showsHorizontalScrollIndicator={false}
                  snapToInterval={BANNER_W + 14}
                  decelerationRate="fast"
                  ItemSeparatorComponent={() => <View style={{ width: 14 }} />}
                  onMomentumScrollEnd={e => {
                    const idx = Math.round(e.nativeEvent.contentOffset.x / (BANNER_W + 14));
                    setActiveBannerIdx(Math.max(0, Math.min(idx, banners.length - 1)));
                  }}
                />
                {banners.length > 1 && (
                  <View style={s.dotsRow}>
                    {banners.map((_, i) => (
                      <TouchableOpacity
                        key={i}
                        onPress={() => {
                          setActiveBannerIdx(i);
                          bannerRef.current?.scrollToIndex({ index: i, animated: true });
                        }}
                        style={[s.dot, i === activeBannerIdx && s.dotActive]}
                      />
                    ))}
                  </View>
                )}
              </View>
            ) : coupons.length > 0 ? (
              <View style={s.bannerSection}>
                <LinearGradient
                  colors={[THEME.dark, THEME.darkElevated]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={s.heroPromoCard}
                >
                  <View style={s.heroPromoLeft}>
                    <Text style={s.heroPromoEyebrow}>Craving Something Special?</Text>
                    <Text style={s.heroPromoHeadline}>
                      {coupons[0].discountType === 'PERCENTAGE' || coupons[0].type === 'percent'
                        ? `${Number(coupons[0].discountValue ?? coupons[0].discount ?? 0)}% OFF`
                        : `₹${Number(coupons[0].discountValue ?? coupons[0].discount ?? 0)} OFF`}
                    </Text>
                    <Text style={s.heroPromoCode} numberOfLines={1}>
                      Use Code: {coupons[0].code || 'CRAVE50'}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={s.heroPromoCta}
                    onPress={() => setSeeAllMode('restaurants')}
                    activeOpacity={0.85}
                  >
                    <Text style={s.heroPromoCtaText}>Order Now</Text>
                  </TouchableOpacity>
                </LinearGradient>
              </View>
            ) : null}

            {/* ── Explore Categories (Folder-Style 3×2 Grid) ───────── */}
            <CategoryFolderGrid
              folders={categoryFolders}
              totalCategoryCount={categoryFolders.length}
              onSelectCategory={folder => setSelectedFolder(folder)}
              onSeeAll={() => setSeeAllMode('categories')}
            />

            {/* ── Popular Items (4-Column × 2-Row Grid) ────────────── */}
            <PopularItemsGrid
              items={popularItems}
              onOpenRestaurant={onOpenRestaurant}
              onSeeAll={() => setSeeAllMode('items')}
            />

            {/* ── Top Restaurants Near You (Slidable Diamond Carousel) ─ */}
            <DiamondRestaurantCarousel
              restaurants={topRatedRestaurants}
              getIsOpen={getIsOpen}
              onOpenRestaurant={rId => onOpenRestaurant(rId)}
              onViewMap={() => setMapModalVisible(true)}
            />

            {/* ── Coupons / Vouchers Strip ─────────────────────────── */}
            {coupons.length > 0 && (
              <View style={s.section}>
                <View style={s.sectionHeader}>
                  <View>
                    <Text style={s.sectionTitle}>Active offers</Text>
                    <Text style={s.sectionSubtitle}>{coupons.length} promo codes available</Text>
                  </View>
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
                  {coupons.slice(0, 6).map((coupon, idx) => {
                    const used = coupon.usedCount ?? coupon.usageCount ?? 0;
                    const remaining = coupon.usageLimit
                      ? Math.max(0, coupon.usageLimit - used)
                      : null;
                    const isExhausted = remaining === 0;
                    const isPercent = coupon.discountType === 'PERCENTAGE' || coupon.type === 'percent';
                    const discountVal = Number(coupon.discountValue ?? coupon.discount ?? 0);

                    return (
                      <View
                        key={coupon._id || idx}
                        style={[s.voucherCard, isExhausted && s.voucherCardExhausted]}
                      >
                        <View style={s.voucherCardLeft}>
                          <Text style={[s.voucherDiscount, isExhausted && s.voucherDiscountExhausted]}>
                            {isPercent ? `${discountVal}% OFF` : `₹${discountVal} OFF`}
                          </Text>
                          <Text style={s.voucherCode} numberOfLines={1}>
                            Code: {coupon.code || 'PROMO'}
                          </Text>
                        </View>
                        {remaining !== null && (
                          <View style={[s.voucherBadge, isExhausted && s.voucherBadgeExhausted]}>
                            <Text style={s.voucherBadgeTxt}>{remaining} left</Text>
                          </View>
                        )}
                      </View>
                    );
                  })}
                </ScrollView>
              </View>
            )}

            {/* ── Nearby Restaurants (Filterable List) ─────────────── */}
            <View style={s.section}>
              <View style={s.sectionHeader}>
                <View>
                  <Text style={s.sectionTitle}>Browse all kitchens</Text>
                  <Text style={s.sectionSubtitle}>
                    {filteredRestaurants.length} places ready to serve
                  </Text>
                </View>
                {filteredRestaurants.length > 4 && (
                  <TouchableOpacity
                    style={s.seeAllBtn}
                    onPress={() => setSeeAllMode('restaurants')}
                    activeOpacity={0.75}
                  >
                    <Text style={s.seeAllText}>See all</Text>
                    <ArrowRightIcon size={14} color={THEME.red} />
                  </TouchableOpacity>
                )}
              </View>

              <View style={s.filterPillSection}>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={s.restaurantFilterPillRow}
                >
                  {['All', 'Open now', 'Top rated', 'Fast delivery', 'Pure veg'].map(filter => {
                    const isActive = activeFilter === filter;
                    return (
                      <TouchableOpacity
                        key={filter}
                        style={[s.filterPill, isActive && s.filterPillActive]}
                        onPress={() => setActiveFilter(filter)}
                        activeOpacity={0.8}
                      >
                        <Text style={[s.filterPillTxt, isActive && s.filterPillTxtActive]}>
                          {filter}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>

              {filteredRestaurants.length === 0 ? (
                <View style={s.empty}>
                  <Text style={{ fontSize: 34, marginBottom: 8 }}>📍</Text>
                  <Text style={s.emptyTitle}>No restaurants match this filter</Text>
                  <Text style={s.emptySubText}>Try switching filters or changing your delivery area</Text>
                </View>
              ) : (
                <View style={s.gridWrap}>
                  {filteredRestaurants.slice(0, 6).map((r, idx) => renderRestaurantGridCard(r, idx, false))}
                </View>
              )}
            </View>
          </>
        )}
      </ScrollView>

      {/* ── Active Order Floating Banner ─────────────────────────── */}
      {activeOrder && (
        <TouchableOpacity
          style={s.activeOrderBanner}
          onPress={() => onOpenTracking && onOpenTracking(activeOrder)}
          activeOpacity={0.9}
        >
          <View style={s.activeOrderContent}>
            <View style={s.activeOrderIconWrap}>
              <Text style={s.activeOrderIcon}>🛵</Text>
            </View>
            <View style={s.activeOrderTextWrap}>
              <Text style={s.activeOrderTitle}>
                {(() => {
                  const rId = activeOrder.restaurantId?._id || activeOrder.restaurantId;
                  const r = restaurants.find(x => x.restaurantId === rId || x._id === rId);
                  return r?.name ? `${r.name} Order` : 'Order in Progress';
                })()}
              </Text>
              <Text style={s.activeOrderDesc}>
                {activeOrder.status === 'PREPARING'
                  ? 'Kitchen is preparing your food'
                  : activeOrder.status === 'OUT_FOR_DELIVERY'
                  ? 'Partner is on the way!'
                  : 'Waiting for confirmation'}
              </Text>
            </View>
            <ArrowRightIcon size={20} color="#FFF" />
          </View>
        </TouchableOpacity>
      )}

      {/* ── "See All" Modal (Restaurants / Items) ────────────────── */}
      <Modal
        visible={seeAllMode !== null}
        animationType="slide"
        onRequestClose={() => setSeeAllMode(null)}
      >
        <View style={s.modalRoot}>
          <View style={s.modalHeader}>
            <TouchableOpacity style={s.modalBackBtn} onPress={() => setSeeAllMode(null)}>
              <ChevronLeftIcon size={20} color={THEME.ink} />
            </TouchableOpacity>
            <Text style={s.modalTitle}>
              {seeAllMode === 'categories'
                ? 'All Categories'
                : seeAllMode === 'restaurants'
                ? 'All Restaurants'
                : 'Popular Dishes'}
            </Text>
            {seeAllMode !== 'categories' && (
              <TouchableOpacity
                style={[
                  s.modalFilterPill,
                  ((seeAllMode === 'restaurants' && openOnlyRest) ||
                    (seeAllMode === 'items' && vegOnlyItems)) &&
                    s.modalFilterPillActive,
                ]}
                onPress={() => {
                  if (seeAllMode === 'restaurants') setOpenOnlyRest(v => !v);
                  else setVegOnlyItems(v => !v);
                }}
              >
                <Text
                  style={[
                    s.modalFilterText,
                    ((seeAllMode === 'restaurants' && openOnlyRest) ||
                      (seeAllMode === 'items' && vegOnlyItems)) &&
                      { color: '#FFF' },
                  ]}
                >
                  {seeAllMode === 'restaurants' ? 'Open Only' : 'Veg Only'}
                </Text>
              </TouchableOpacity>
            )}
          </View>

          <ScrollView contentContainerStyle={s.modalScroll} showsVerticalScrollIndicator={false}>
            {seeAllMode === 'categories' ? (
              <View style={s.allCategoriesGrid}>
                {categoryFolders.map((folder, idx) => (
                  <CategoryFolderCard
                    key={`all-cat-${folder.name}-${idx}`}
                    folder={folder}
                    onPress={() => {
                      setSeeAllMode(null);
                      setSelectedFolder(folder);
                    }}
                  />
                ))}
              </View>
            ) : seeAllMode === 'restaurants' ? (
              <View style={s.modalRestaurantList}>
                {modalRestaurants.map((r, idx) => renderRestaurantGridCard(r, idx, true))}
              </View>
            ) : (
              <View style={s.gridWrap}>
                {modalItems.map((it, idx) => renderItemGridCard(it, idx))}
              </View>
            )}
          </ScrollView>
        </View>
      </Modal>

      <CategoryFolderModal
        folder={selectedFolder}
        onClose={() => setSelectedFolder(null)}
        onOpenRestaurant={onOpenRestaurant}
        onQuickAdd={handleQuickAdd}
      />

      <NearbyRestaurantsMapModal
        visible={mapModalVisible}
        restaurants={filteredRestaurants}
        userLat={cart.deliveryAddress?.coordinates?.lat ?? cart.deliveryAddress?.lat}
        userLng={cart.deliveryAddress?.coordinates?.lng ?? cart.deliveryAddress?.lng}
        getIsOpen={getIsOpen}
        onClose={() => setMapModalVisible(false)}
        onOpenRestaurant={rId => onOpenRestaurant(rId)}
      />

      <LocationSelectorModal
        visible={locationSelectorVisible}
        idToken={idToken}
        onClose={() => setLocationSelectorVisible(false)}
        onSelect={addr => {
          setLocationAddress(
            addr.name === 'Current Location' ? addr.fullAddress : `${addr.name} - ${addr.fullAddress}`,
          );
          setDeliveryAddress(addr);
          setLocationSelectorVisible(false);
        }}
      />
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: THEME.bg },

  // Header
  header: {
    backgroundColor: '#FFFFFF',
    paddingTop: 48,
    paddingHorizontal: 20,
    paddingBottom: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#F4F4F5',
  },
  brandLogo: { width: 42, height: 42 },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  headerLocationCol: { flex: 1 },
  deliveryLabel: { fontSize: 9, color: THEME.red, fontWeight: '800', letterSpacing: 0.7 },
  locationRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 1 },
  locationText: { fontSize: 13, fontWeight: '800', color: THEME.ink, maxWidth: 185 },
  headerRight: { flexDirection: 'row', gap: 8 },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#F4F4F5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  cartBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    backgroundColor: THEME.red,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  cartBadgeText: { color: '#FFF', fontSize: 10, fontWeight: '900' },

  scroll: { flex: 1 },
  scrollContent: { paddingBottom: 112 },
  loadingBox: { paddingVertical: 80, alignItems: 'center' },
  availabilityState: {
    flex: 1,
    minHeight: 420,
    paddingHorizontal: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  availabilityIcon: {
    fontSize: 44,
    color: THEME.red,
    fontWeight: '900',
    marginBottom: 16,
  },
  availabilityTitle: {
    color: THEME.ink,
    fontSize: 21,
    fontWeight: '900',
    textAlign: 'center',
    marginBottom: 8,
  },
  availabilityMessage: {
    color: THEME.inkMuted,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    marginBottom: 22,
  },
  availabilityButton: {
    backgroundColor: THEME.red,
    paddingHorizontal: 20,
    paddingVertical: 13,
    borderRadius: 12,
  },
  availabilityButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },

  // Search
  searchContainer: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 10 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: THEME.card,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 10,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  searchPlaceholder: { color: THEME.inkMuted, fontSize: 14, fontWeight: '500' },

  // Banner
  bannerSection: { marginTop: 14, marginBottom: 4, paddingHorizontal: 20 },
  heroPromoCard: {
    borderRadius: 18,
    paddingHorizontal: 18,
    paddingVertical: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderWidth: 1,
    borderColor: 'rgba(225,29,72,0.35)',
  },
  heroPromoLeft: { flex: 1 },
  heroPromoEyebrow: { color: '#E4E4E7', fontSize: 12, fontWeight: '600' },
  heroPromoHeadline: { color: '#FFFFFF', fontSize: 24, fontWeight: '900', marginTop: 2 },
  heroPromoCode: { color: THEME.redLight, fontSize: 12, fontWeight: '700', marginTop: 4 },
  heroPromoCta: {
    backgroundColor: THEME.red,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
  },
  heroPromoCtaText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  bannerSlide: {
    height: 158,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: THEME.dark,
  },
  bannerImageFull: { width: '100%', height: '100%' },
  bannerFallbackGrad: { flex: 1, justifyContent: 'center', paddingHorizontal: 20 },
  bannerTitle: { fontSize: 20, fontWeight: '900', color: '#FFFFFF' },
  bannerSub: { fontSize: 13, color: '#FFE4E6', marginTop: 4, fontWeight: '600' },
  bannerOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  bannerOverlayTitle: { color: '#FFF', fontSize: 15, fontWeight: '800' },
  bannerOverlaySub: { color: '#E4E4E7', fontSize: 11, fontWeight: '500', marginTop: 2 },
  dotsRow: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 10 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#D4D4D8' },
  dotActive: { width: 20, backgroundColor: THEME.red },

  // Filter Pills
  filterPillSection: { marginTop: 2, marginBottom: 14 },
  restaurantFilterPillRow: { gap: 8 },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: THEME.card,
    borderWidth: 1,
    borderColor: '#E4E4E7',
  },
  filterPillActive: { backgroundColor: THEME.red, borderColor: THEME.red },
  filterPillTxt: { fontSize: 12, fontWeight: '700', color: THEME.inkMuted },
  filterPillTxtActive: { color: '#FFFFFF' },

  // Sections
  section: { marginTop: 20, paddingHorizontal: 20 },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 18, fontWeight: '900', color: THEME.ink },
  sectionSubtitle: { fontSize: 12, color: THEME.inkMuted, marginTop: 2, fontWeight: '500' },
  seeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: THEME.redSoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: THEME.redBorder,
  },
  seeAllText: { fontSize: 12, fontWeight: '800', color: THEME.red },

  // 2-Column Modern Grid
  gridWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  itemCarousel: { gap: 10, paddingRight: 20, paddingBottom: 2 },
  gridCard: {
    width: GRID_CARD_W,
    backgroundColor: THEME.card,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#F4F4F5',
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  restaurantFeatureCard: {
    width: '100%',
    borderRadius: 18,
    elevation: 3,
    shadowOpacity: 0.07,
  },
  restaurantFeatureImageWrap: { height: 166 },
  restaurantFeatureBody: { padding: 13 },
  restaurantFeatureTitle: { fontSize: 16 },
  restaurantFeatureSub: { fontSize: 12 },
  compactItemCard: { width: ITEM_CARD_W, borderRadius: 14, elevation: 1 },
  compactItemImageWrap: { height: 98 },
  compactItemBody: { padding: 8 },
  compactItemTitle: { fontSize: 12.5 },
  compactItemSub: { fontSize: 10 },
  compactItemFooter: { marginTop: 6, paddingTop: 5 },
  gridImageWrap: { width: '100%', height: 118, backgroundColor: '#F4F4F5', position: 'relative' },
  gridImage: { width: '100%', height: '100%' },
  gridImageFallback: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  gridImageLetter: { fontSize: 32, fontWeight: '900', color: '#FFFFFF' },
  closedOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(24,24,27,0.62)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  closedPill: {
    backgroundColor: THEME.red,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  closedPillText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  etaBadge: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    backgroundColor: 'rgba(24,24,27,0.84)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  etaBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  ratingBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: THEME.dark,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
  },
  ratingBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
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
  priceTag: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    backgroundColor: THEME.dark,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  priceTagText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900' },
  origPriceTagText: { color: '#A1A1AA', fontSize: 9.5, fontWeight: '700', textDecorationLine: 'line-through' },
  itemPromoBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  itemPromoGreen: { backgroundColor: '#16A34A' },
  itemPromoBlue: { backgroundColor: '#2563EB' },
  itemPromoGold: { backgroundColor: '#D97706' },
  itemPromoText: { color: '#FFFFFF', fontSize: 9, fontWeight: '900', letterSpacing: 0.3 },
  gridCardBody: { padding: 10 },
  gridCardTitle: { fontSize: 14, fontWeight: '800', color: THEME.ink },
  gridCardSub: { fontSize: 11, color: THEME.inkMuted, marginTop: 2, fontWeight: '500' },
  gridCardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#F4F4F5',
  },
  gridMetaText: { fontSize: 11, color: THEME.inkMuted, fontWeight: '600', flex: 1 },
  gridStatusText: { fontSize: 11, fontWeight: '800' },

  // Vouchers
  voucherCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: THEME.dark,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    minWidth: 180,
    gap: 12,
  },
  voucherCardExhausted: { opacity: 0.5 },
  voucherCardLeft: { flex: 1 },
  voucherDiscount: { fontSize: 15, fontWeight: '900', color: THEME.redLight },
  voucherDiscountExhausted: { color: '#A1A1AA' },
  voucherCode: { fontSize: 11, color: '#E4E4E7', marginTop: 2, fontWeight: '600' },
  voucherBadge: {
    backgroundColor: THEME.red,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  voucherBadgeExhausted: { backgroundColor: '#52525B' },
  voucherBadgeTxt: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },

  // Empty
  empty: {
    alignItems: 'center',
    paddingVertical: 36,
    paddingHorizontal: 20,
    backgroundColor: THEME.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#F4F4F5',
  },
  emptyTitle: { color: THEME.ink, fontSize: 15, fontWeight: '800', textAlign: 'center', marginBottom: 4 },
  emptySubText: { color: THEME.inkMuted, fontSize: 12, textAlign: 'center' },

  // Active order banner
  activeOrderBanner: {
    position: 'absolute',
    bottom: 94,
    left: 16,
    right: 16,
    backgroundColor: THEME.dark,
    borderRadius: 16,
    padding: 14,
    elevation: 10,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    borderWidth: 1,
    borderColor: 'rgba(225,29,72,0.45)',
  },
  activeOrderContent: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  activeOrderIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: THEME.red,
    justifyContent: 'center',
    alignItems: 'center',
  },
  activeOrderIcon: { fontSize: 20 },
  activeOrderTextWrap: { flex: 1 },
  activeOrderTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  activeOrderDesc: { color: '#D4D4D8', fontSize: 12, marginTop: 2 },

  // See All Modal
  modalRoot: { flex: 1, backgroundColor: THEME.bg },
  modalHeader: {
    backgroundColor: '#FFFFFF',
    paddingTop: 48,
    paddingHorizontal: 16,
    paddingBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F4F4F5',
  },
  modalBackBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#F4F4F5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalTitle: { flex: 1, color: THEME.ink, fontSize: 17, fontWeight: '900' },
  modalFilterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#F4F4F5',
  },
  modalFilterPillActive: { backgroundColor: THEME.red },
  modalFilterText: { color: THEME.ink, fontSize: 12, fontWeight: '700' },
  modalScroll: { padding: 20, paddingBottom: 40 },
  modalRestaurantList: { width: '100%', gap: 12 },
  allCategoriesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 16,
  },
});
