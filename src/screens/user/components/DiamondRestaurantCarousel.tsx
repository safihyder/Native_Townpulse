import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  Image,
  PanResponder,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { ArrowRightIcon, StarIcon } from '../../../components/SvgIcons';
import { theme } from '../../../theme/tokens';

const { width: SCREEN_W } = Dimensions.get('window');

const CLUSTER_H = Math.round(Math.min(316, Math.max(280, SCREEN_W * 0.78)));
const HERO_SIZE = Math.min(162, Math.round(SCREEN_W * 0.42));
const HERO_INNER = Math.ceil(HERO_SIZE * 1.44);
const SAT_SIZE = Math.min(98, Math.round(SCREEN_W * 0.255));
const SAT_INNER = Math.ceil(SAT_SIZE * 1.44);

type Props = {
  restaurants: any[];
  getIsOpen: (r: any) => boolean;
  onOpenRestaurant: (restaurantId: string) => void;
  onViewMap: () => void;
};

function formatCompactEta(raw: string): string {
  return raw.replace(/\s*mins?/gi, 'm').trim();
}

export function DiamondRestaurantCarousel({
  restaurants,
  getIsOpen,
  onOpenRestaurant,
  onViewMap,
}: Props) {
  const [activeIndex, setActiveIndex] = useState(0);

  const dragX = useRef(new Animated.Value(0)).current;
  const heroScale = useRef(new Animated.Value(1)).current;
  const heroOpacity = useRef(new Animated.Value(1)).current;
  const heroSlide = useRef(new Animated.Value(0)).current;
  const satScale = useRef(new Animated.Value(1)).current;
  const satOpacity = useRef(new Animated.Value(1)).current;
  const isAnimatingRef = useRef(false);

  const count = restaurants.length;

  useEffect(() => {
    if (count > 0 && activeIndex >= count) {
      setActiveIndex(0);
    }
  }, [count, activeIndex]);

  const animateSwap = useCallback(
    (nextIndex: number, direction: 1 | -1) => {
      if (isAnimatingRef.current) return;
      isAnimatingRef.current = true;

      // Phase 1: smooth ease-out of outgoing state
      Animated.parallel([
        Animated.timing(heroOpacity, {
          toValue: 0.45,
          duration: 110,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(heroScale, {
          toValue: 0.9,
          duration: 110,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(heroSlide, {
          toValue: -direction * 22,
          duration: 110,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(satOpacity, {
          toValue: 0.65,
          duration: 110,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
      ]).start(() => {
        setActiveIndex(((nextIndex % count) + count) % count);
        heroSlide.setValue(direction * 26);

        // Phase 2: smooth eased settle-in of incoming state
        Animated.parallel([
          Animated.timing(heroOpacity, {
            toValue: 1,
            duration: 240,
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            useNativeDriver: true,
          }),
          Animated.spring(heroScale, {
            toValue: 1,
            friction: 8,
            tension: 70,
            useNativeDriver: true,
          }),
          Animated.timing(heroSlide, {
            toValue: 0,
            duration: 240,
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            useNativeDriver: true,
          }),
          Animated.timing(satOpacity, {
            toValue: 1,
            duration: 260,
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            useNativeDriver: true,
          }),
          Animated.spring(satScale, {
            toValue: 1,
            friction: 8,
            tension: 65,
            useNativeDriver: true,
          }),
        ]).start(() => {
          isAnimatingRef.current = false;
        });
      });
    },
    [count, heroOpacity, heroScale, heroSlide, satOpacity, satScale],
  );

  const stepCarousel = useCallback(
    (delta: 1 | -1) => {
      if (count <= 1) return;
      animateSwap(activeIndex + delta, delta);
    },
    [activeIndex, animateSwap, count],
  );

  const jumpToIndex = useCallback(
    (targetIdx: number) => {
      if (count <= 1 || targetIdx === activeIndex) return;
      const direction: 1 | -1 = targetIdx > activeIndex ? 1 : -1;
      animateSwap(targetIdx, direction);
    },
    [activeIndex, animateSwap, count],
  );

  const stepRef = useRef(stepCarousel);
  stepRef.current = stepCarousel;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) =>
          Math.abs(gesture.dx) > 10 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.15,
        onPanResponderMove: (_, gesture) => {
          const clamped = Math.max(-56, Math.min(56, gesture.dx * 0.42));
          dragX.setValue(clamped);
        },
        onPanResponderRelease: (_, gesture) => {
          Animated.spring(dragX, {
            toValue: 0,
            friction: 8,
            tension: 85,
            useNativeDriver: true,
          }).start();

          if (gesture.dx < -28 || gesture.vx < -0.3) {
            stepRef.current(1);
          } else if (gesture.dx > 28 || gesture.vx > 0.3) {
            stepRef.current(-1);
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(dragX, {
            toValue: 0,
            useNativeDriver: true,
          }).start();
        },
      }),
    [dragX],
  );

  if (count === 0) return null;

  const getAt = (offset: number) => {
    const idx = ((activeIndex + offset) % count + count) % count;
    return { item: restaurants[idx], index: idx };
  };

  const centerSlot = getAt(0);
  const satSlots = [
    count > 1 ? { ...getAt(1), pos: s.posTopLeft } : null,
    count > 2 ? { ...getAt(2), pos: s.posTopRight } : null,
    count > 3 ? { ...getAt(3), pos: s.posBottomLeft } : null,
    count > 4 ? { ...getAt(4), pos: s.posBottomRight } : null,
  ];

  const dragScale = dragX.interpolate({
    inputRange: [-56, 0, 56],
    outputRange: [0.94, 1, 0.94],
    extrapolate: 'clamp',
  });

  const renderDiamondCard = (
    r: any,
    variant: 'hero' | 'sat',
    slotIdx: number,
    positionStyle?: object,
  ) => {
    if (!r) return null;
    const isHero = variant === 'hero';
    const size = isHero ? HERO_SIZE : SAT_SIZE;
    const innerSize = isHero ? HERO_INNER : SAT_INNER;
    const rId = r.restaurantId || r._id;
    const bannerImg = Array.isArray(r.banner) ? r.banner[0] : r.banner;
    const bgImg = r.logo || bannerImg;
    const isOpen = getIsOpen(r);
    const distLabel = r.distanceKm != null ? `${Number(r.distanceKm).toFixed(1)}km` : null;
    const rawEta = r.estimatedDeliveryTime || r.avgDeliveryTime || distLabel || 'Nearby';
    const etaLabel = isHero ? rawEta : formatCompactEta(String(rawEta));

    const animStyle = isHero
      ? {
          opacity: heroOpacity,
          transform: [
            { translateX: Animated.add(heroSlide, dragX) },
            { scale: Animated.multiply(heroScale, dragScale) },
          ],
        }
      : {
          opacity: satOpacity,
          transform: [
            { translateX: Animated.multiply(dragX, 0.35) },
            { scale: satScale },
          ],
        };

    const safeTextWidth = Math.round(size * (isHero ? 0.92 : 0.88));
    const safeBottomOffset = Math.round(innerSize * 0.27);
    const safeClosedTop = Math.round(innerSize * 0.22);

    return (
      <Animated.View
        key={`${variant}-${slotIdx}`}
        style={[
          s.diamondWrap,
          { width: size, height: size },
          isHero ? s.heroZ : s.satZ,
          positionStyle,
          animStyle,
        ]}
      >
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={() => {
            if (isHero) {
              if (rId) onOpenRestaurant(rId);
            } else {
              jumpToIndex(slotIdx);
            }
          }}
          style={[
            s.diamondFrame,
            {
              width: size,
              height: size,
              borderRadius: isHero ? 24 : 18,
              borderWidth: isHero ? 2.5 : 2,
            },
          ]}
        >
          <View style={[s.uprightBox, { width: innerSize, height: innerSize }]}>
            {bgImg ? (
              <Image source={{ uri: bgImg }} style={s.bgImage} resizeMode="cover" />
            ) : (
              <LinearGradient
                colors={[theme.colors.dark, theme.colors.darkElevated]}
                style={s.bgImage}
              />
            )}

            <LinearGradient
              colors={['rgba(24,24,27,0.14)', 'rgba(24,24,27,0.9)']}
              style={s.scrim}
            />

            {!isOpen && (
              <View style={[s.closedOverlay, { paddingTop: safeClosedTop }]}>
                <View style={[s.closedPill, !isHero && s.satClosedPill]}>
                  <Text style={[s.closedPillText, !isHero && s.satClosedPillText]}>CLOSED</Text>
                </View>
              </View>
            )}

            <View
              style={[
                s.infoBand,
                {
                  width: safeTextWidth,
                  bottom: safeBottomOffset,
                },
              ]}
            >
              <Text
                style={[s.restName, isHero ? s.heroName : s.satName]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {r.name}
              </Text>
              <View style={s.metaRow}>
                {r.rating != null && Number(r.rating) > 0 && (
                  <View style={s.ratingInline}>
                    <Text
                      style={isHero ? s.heroMetaText : s.satMetaText}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                    >
                      {Number(r.rating).toFixed(1)}
                    </Text>
                    <StarIcon size={isHero ? 10 : 8} color={theme.colors.brandRedLight} />
                  </View>
                )}
                <Text
                  style={[s.metaEta, isHero ? s.heroMetaText : s.satMetaText]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.78}
                >
                  {r.rating != null && Number(r.rating) > 0 ? `· ${etaLabel}` : etaLabel}
                </Text>
              </View>
            </View>
          </View>
        </TouchableOpacity>
      </Animated.View>
    );
  };

  const dotCount = Math.min(count, 8);
  const activeDot = activeIndex % dotCount;

  return (
    <View style={s.section}>
      <View style={s.sectionHeader}>
        <View style={s.headerTextCol}>
          <Text style={s.sectionTitle}>Top Restaurants Near You</Text>
          <Text style={s.sectionSubtitle}>Swipe or tap any diamond to focus · Tap center to open</Text>
        </View>
        <TouchableOpacity style={s.viewMapBtn} onPress={onViewMap} activeOpacity={0.75}>
          <Text style={s.viewMapText}>View Map</Text>
          <ArrowRightIcon size={14} color={theme.colors.brandPrimary} />
        </TouchableOpacity>
      </View>

      <View style={s.clusterPage} {...panResponder.panHandlers}>
        {satSlots.map((slot, i) =>
          slot ? renderDiamondCard(slot.item, 'sat', slot.index, slot.pos) : null,
        )}
        {renderDiamondCard(centerSlot.item, 'hero', centerSlot.index, s.posCenter)}
      </View>

      {count > 1 && (
        <View style={s.dotsRow}>
          {Array.from({ length: dotCount }).map((_, i) => (
            <TouchableOpacity
              key={i}
              onPress={() => jumpToIndex(i)}
              style={[s.dot, i === activeDot && s.dotActive]}
            />
          ))}
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  section: {
    marginTop: 22,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 20,
    marginBottom: 8,
  },
  headerTextCol: {
    flex: 1,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: theme.colors.ink900,
    letterSpacing: -0.2,
  },
  sectionSubtitle: {
    fontSize: 11,
    fontWeight: '500',
    color: theme.colors.ink500,
    marginTop: 2,
  },
  viewMapBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  viewMapText: {
    fontSize: 12,
    fontWeight: '800',
    color: theme.colors.brandPrimary,
  },
  clusterPage: {
    width: SCREEN_W,
    height: CLUSTER_H,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  diamondWrap: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroZ: {
    zIndex: 3,
  },
  satZ: {
    zIndex: 2,
  },
  posCenter: {
    top: (CLUSTER_H - HERO_SIZE) / 2,
    left: (SCREEN_W - HERO_SIZE) / 2,
  },
  posTopLeft: {
    top: 20,
    left: 22,
  },
  posTopRight: {
    top: 20,
    right: 22,
  },
  posBottomLeft: {
    bottom: 20,
    left: 22,
  },
  posBottomRight: {
    bottom: 20,
    right: 22,
  },
  diamondFrame: {
    borderColor: '#FFFFFF',
    overflow: 'hidden',
    transform: [{ rotate: '45deg' }],
    backgroundColor: theme.colors.dark,
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    alignItems: 'center',
    justifyContent: 'center',
  },
  uprightBox: {
    transform: [{ rotate: '-45deg' }],
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  bgImage: {
    ...StyleSheet.absoluteFill,
    width: '100%',
    height: '100%',
  },
  scrim: {
    ...StyleSheet.absoluteFill,
  },
  closedOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(24,24,27,0.58)',
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  closedPill: {
    backgroundColor: theme.colors.brandPrimary,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  satClosedPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  closedPillText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  satClosedPillText: {
    fontSize: 7.5,
  },
  infoBand: {
    position: 'absolute',
    alignSelf: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  restName: {
    color: '#FFFFFF',
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
    width: '100%',
  },
  heroName: {
    fontSize: 13,
    fontWeight: '900',
  },
  satName: {
    fontSize: 10,
    fontWeight: '800',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    marginTop: 2,
    maxWidth: '100%',
  },
  ratingInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  metaEta: {
    flexShrink: 1,
  },
  heroMetaText: {
    color: '#F4F4F5',
    fontSize: 10,
    fontWeight: '700',
  },
  satMetaText: {
    color: '#E4E4E7',
    fontSize: 8.5,
    fontWeight: '700',
  },
  dotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#D4D4D8',
  },
  dotActive: {
    width: 18,
    backgroundColor: theme.colors.brandPrimary,
  },
});
