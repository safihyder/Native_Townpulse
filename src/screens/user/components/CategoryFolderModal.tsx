import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Dimensions,
  FlatList,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { StarIcon } from '../../../components/SvgIcons';
import { theme } from '../../../theme/tokens';
import { resolveItemPricing } from '../../../utils/itemPricing';
import type { CategoryFolder } from './CategoryFolderGrid';

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');
const MODAL_W = Math.min(SCREEN_W - 32, 420);
const ITEM_COL_W = (MODAL_W - 32 - 12) / 2;

type Props = {
  folder: CategoryFolder | null;
  onClose: () => void;
  onOpenRestaurant: (restaurantId: string, itemId?: string) => void;
  onQuickAdd: (item: any) => void;
};

export function CategoryFolderModal({
  folder,
  onClose,
  onOpenRestaurant,
  onQuickAdd,
}: Props) {
  const scaleAnim = useRef(new Animated.Value(0.9)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (folder) {
      scaleAnim.setValue(0.9);
      opacityAnim.setValue(0);
      Animated.parallel([
        Animated.spring(scaleAnim, {
          toValue: 1,
          friction: 7,
          tension: 70,
          useNativeDriver: true,
        }),
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [folder, opacityAnim, scaleAnim]);

  if (!folder) return null;

  const renderItem = ({ item }: { item: any }) => {
    const imgUrl = item.images?.[0] || item.image;
    const rId = item.restaurant?.restaurantId || item.restaurant?._id || item.restaurantId;
    const rName = item.restaurant?.name || item.restaurantName || 'Restaurant';
    const { displayPrice } = resolveItemPricing(item);
    const hasCustomization =
      (Array.isArray(item.variants) && item.variants.length > 0) ||
      (Array.isArray(item.addons) && item.addons.length > 0);
    const ratingVal = item.rating ?? item.restaurant?.rating;

    return (
      <TouchableOpacity
        style={s.itemCard}
        activeOpacity={0.88}
        onPress={() => {
          onClose();
          if (rId) onOpenRestaurant(rId, item._id);
        }}
      >
        <View style={s.itemImageWrap}>
          {imgUrl ? (
            <Image source={{ uri: imgUrl }} style={s.itemImage} resizeMode="cover" />
          ) : (
            <LinearGradient
              colors={[theme.colors.brandPrimarySoft, theme.colors.brandRedBorder]}
              style={s.itemImageFallback}
            >
              <Text style={s.itemFallbackEmoji}>🍽️</Text>
            </LinearGradient>
          )}
          <View style={s.vegBadge}>
            <View
              style={[
                s.vegDot,
                { backgroundColor: item.isVeg ? theme.colors.success : theme.colors.brandPrimary },
              ]}
            />
          </View>
        </View>

        <View style={s.itemBody}>
          <Text style={s.itemTitle} numberOfLines={1}>
            {item.name}
          </Text>
          <Text style={s.itemRestaurant} numberOfLines={1}>
            {rName}
          </Text>

          <View style={s.itemFooter}>
            <View style={s.priceRatingRow}>
              <Text style={s.priceText}>₹{displayPrice}</Text>
              {ratingVal != null && Number(ratingVal) > 0 && (
                <View style={s.ratingInline}>
                  <StarIcon size={10} color={theme.colors.brandPrimary} />
                  <Text style={s.ratingInlineText}>{Number(ratingVal).toFixed(1)}</Text>
                </View>
              )}
            </View>

            <TouchableOpacity
              style={s.addPill}
              activeOpacity={0.8}
              onPress={() => {
                if (hasCustomization && rId) {
                  onClose();
                  onOpenRestaurant(rId, item._id);
                } else {
                  onQuickAdd(item);
                }
              }}
            >
              <Text style={s.addPillText}>+ Add</Text>
            </TouchableOpacity>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <Modal
      visible={Boolean(folder)}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <Pressable style={s.backdrop} onPress={onClose}>
        <Animated.View
          style={[
            s.folderSheet,
            {
              opacity: opacityAnim,
              transform: [{ scale: scaleAnim }],
            },
          ]}
        >
          {/* Stop press propagation inside the card */}
          <Pressable onPress={() => {}} style={s.folderSheetInner}>
            <View style={s.handleBar} />
            <Text style={s.folderTitle} numberOfLines={1}>
              {folder.name}
            </Text>

            <FlatList
              data={folder.items}
              keyExtractor={(it, idx) => `${it._id || it.name}-${idx}`}
              numColumns={2}
              columnWrapperStyle={s.columnWrap}
              contentContainerStyle={s.listContent}
              showsVerticalScrollIndicator={false}
              renderItem={renderItem}
            />

            <TouchableOpacity style={s.footerCloseRow} onPress={onClose} activeOpacity={0.75}>
              <Text style={s.footerText}>
                {folder.items.length} {folder.items.length === 1 ? 'item' : 'items'} inside · Tap outside to close
              </Text>
            </TouchableOpacity>
          </Pressable>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(24,24,27,0.62)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  folderSheet: {
    width: MODAL_W,
    maxHeight: SCREEN_H * 0.74,
    backgroundColor: theme.colors.brandCard,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    elevation: 14,
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    overflow: 'hidden',
  },
  folderSheetInner: {
    maxHeight: SCREEN_H * 0.74,
  },
  handleBar: {
    width: 40,
    height: 4,
    borderRadius: 999,
    backgroundColor: theme.colors.line,
    alignSelf: 'center',
    marginTop: 12,
  },
  folderTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: theme.colors.ink900,
    textAlign: 'center',
    marginTop: 10,
    marginBottom: 14,
    paddingHorizontal: 16,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  columnWrap: {
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  itemCard: {
    width: ITEM_COL_W,
    backgroundColor: theme.colors.brandCanvasDark,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    overflow: 'hidden',
  },
  itemImageWrap: {
    height: 92,
    position: 'relative',
    backgroundColor: theme.colors.brandPrimarySoft,
  },
  itemImage: {
    width: '100%',
    height: '100%',
  },
  itemImageFallback: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemFallbackEmoji: {
    fontSize: 26,
  },
  vegBadge: {
    position: 'absolute',
    top: 7,
    left: 7,
    width: 16,
    height: 16,
    borderRadius: 4,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  vegDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  itemBody: {
    padding: 9,
  },
  itemTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: theme.colors.ink900,
  },
  itemRestaurant: {
    fontSize: 11,
    fontWeight: '500',
    color: theme.colors.ink500,
    marginTop: 2,
  },
  itemFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    gap: 4,
  },
  priceRatingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
  },
  priceText: {
    fontSize: 13,
    fontWeight: '800',
    color: theme.colors.ink900,
  },
  ratingInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  ratingInlineText: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.colors.ink700,
  },
  addPill: {
    backgroundColor: theme.colors.brandPrimary,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  addPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  footerCloseRow: {
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: theme.colors.lineLight,
    alignItems: 'center',
  },
  footerText: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.ink500,
  },
});
