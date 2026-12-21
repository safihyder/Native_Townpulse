import React, { useMemo } from 'react';
import {
  Dimensions,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { ArrowRightIcon } from '../../../components/SvgIcons';
import { theme } from '../../../theme/tokens';
import { resolveItemPricing } from '../../../utils/itemPricing';

const { width: SCREEN_W } = Dimensions.get('window');
const GRID_GAP = 8;
const CARD_W = Math.floor((SCREEN_W - 40 - GRID_GAP * 3) / 4);

type Props = {
  items: any[];
  onOpenRestaurant: (restaurantId: string, itemId?: string) => void;
  onSeeAll: () => void;
};

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function PopularItemsGrid({ items, onOpenRestaurant, onSeeAll }: Props) {
  const featured = useMemo(() => {
    if (!items || items.length === 0) return [];

    const freebies = shuffle(items.filter(it => Boolean(it.freebie?.name)));
    const combos = shuffle(items.filter(it => !it.freebie?.name && Boolean(it.isCombo)));
    const bestsellers = shuffle(
      items.filter(it => !it.freebie?.name && !it.isCombo && Boolean(it.isBestSeller)),
    );
    const others = shuffle(
      items.filter(it => !it.freebie?.name && !it.isCombo && !it.isBestSeller),
    );

    const mixed: any[] = [];
    const buckets = [freebies, combos, bestsellers];
    let idx = 0;

    // Interleave freebies, combos, and bestsellers, then shuffle the 8-item showcase
    while (mixed.length < 8) {
      let added = false;
      for (const bucket of buckets) {
        if (idx < bucket.length && mixed.length < 8) {
          mixed.push(bucket[idx]);
          added = true;
        }
      }
      if (!added) break;
      idx++;
    }

    for (const item of others) {
      if (mixed.length >= 8) break;
      mixed.push(item);
    }

    return shuffle(mixed);
  }, [items]);

  if (featured.length === 0) return null;

  return (
    <View style={s.section}>
      <View style={s.sectionHeader}>
        <View style={s.headerTextCol}>
          <Text style={s.sectionTitle}>Popular Items</Text>
          <Text style={s.sectionSubtitle}>Bestsellers, combos & freebies near you</Text>
        </View>
        <TouchableOpacity style={s.seeAllBtn} onPress={onSeeAll} activeOpacity={0.75}>
          <Text style={s.seeAllText}>See All</Text>
          <ArrowRightIcon size={14} color={theme.colors.brandPrimary} />
        </TouchableOpacity>
      </View>

      <View style={s.grid}>
        {featured.map((it, idx) => {
          const imgUrl = it.images?.[0] || it.image;
          const rId = it.restaurant?.restaurantId || it.restaurant?._id || it.restaurantId;
          const rName = it.restaurant?.name || it.restaurantName || it.category || 'Popular';
          const { displayPrice } = resolveItemPricing(it);
          const badgeLabel = it.freebie?.name
            ? 'FREEBIE'
            : it.isCombo
            ? 'COMBO'
            : it.isBestSeller
            ? 'BEST'
            : null;
          const badgeStyle = it.freebie?.name
            ? s.badgeGreen
            : it.isCombo
            ? s.badgeBlue
            : s.badgeAmber;

          return (
            <TouchableOpacity
              key={`pop4x2-${it._id || idx}`}
              style={s.card}
              activeOpacity={0.86}
              onPress={() => rId && onOpenRestaurant(rId, it._id)}
            >
              <View style={s.imageWrap}>
                {imgUrl ? (
                  <Image source={{ uri: imgUrl }} style={s.image} resizeMode="cover" />
                ) : (
                  <LinearGradient
                    colors={[theme.colors.brandPrimarySoft, theme.colors.brandRedBorder]}
                    style={s.imageFallback}
                  >
                    <Text style={s.fallbackEmoji}>🍽️</Text>
                  </LinearGradient>
                )}

                <View style={s.vegBadge}>
                  <View
                    style={[
                      s.vegDot,
                      {
                        backgroundColor: it.isVeg
                          ? theme.colors.success
                          : theme.colors.brandPrimary,
                      },
                    ]}
                  />
                </View>

                {badgeLabel ? (
                  <View style={[s.promoBadge, badgeStyle]}>
                    <Text style={s.promoText}>{badgeLabel}</Text>
                  </View>
                ) : null}

                <View style={s.priceTag}>
                  <Text style={s.priceText}>₹{displayPrice}</Text>
                </View>
              </View>

              <View style={s.body}>
                <Text style={s.title} numberOfLines={1}>
                  {it.name}
                </Text>
                <Text style={s.sub} numberOfLines={1}>
                  {rName}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  section: {
    marginTop: 22,
    paddingHorizontal: 20,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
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
  seeAllBtn: {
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
  seeAllText: {
    fontSize: 12,
    fontWeight: '800',
    color: theme.colors.brandPrimary,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-start',
    columnGap: GRID_GAP,
    rowGap: 10,
  },
  card: {
    width: CARD_W,
    backgroundColor: theme.colors.brandCard,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  imageWrap: {
    width: '100%',
    height: Math.round(CARD_W * 0.85),
    backgroundColor: theme.colors.lineLight,
    position: 'relative',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  imageFallback: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallbackEmoji: {
    fontSize: 20,
  },
  vegBadge: {
    position: 'absolute',
    top: 4,
    left: 4,
    width: 12,
    height: 12,
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  vegDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  promoBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    paddingHorizontal: 4,
    paddingVertical: 1.5,
    borderRadius: 4,
  },
  badgeGreen: {
    backgroundColor: '#16A34A',
  },
  badgeBlue: {
    backgroundColor: '#2563EB',
  },
  badgeAmber: {
    backgroundColor: '#D97706',
  },
  promoText: {
    color: '#FFFFFF',
    fontSize: 7,
    fontWeight: '900',
    letterSpacing: 0.2,
  },
  priceTag: {
    position: 'absolute',
    bottom: 4,
    right: 4,
    backgroundColor: theme.colors.dark,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 5,
  },
  priceText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '900',
  },
  body: {
    paddingHorizontal: 6,
    paddingVertical: 6,
  },
  title: {
    fontSize: 11,
    fontWeight: '800',
    color: theme.colors.ink900,
  },
  sub: {
    fontSize: 9.5,
    fontWeight: '500',
    color: theme.colors.ink500,
    marginTop: 1,
  },
});
