/**
 * CustomizeSheet.tsx
 * Bottom-sheet modal for selecting variant + addons before adding to cart.
 */

import React, { useRef, useState } from 'react';
import {
  Animated,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import type { SelectedAddon } from '../../context/CartContext';
import { theme } from '../../theme/tokens';

// ── Types (mirrors Item model) ─────────────────────────────────────────────────
export interface AddonDef { name: string; price: number; maxQuantity?: number; }
export interface VariantDef { name: string; price: number; isDefault?: boolean; addOns?: AddonDef[]; }

export interface CustomizableItem {
  _id: string;
  name: string;
  price: number;
  isVeg: boolean;
  category?: string;
  hasVariants?: boolean;
  variants?: VariantDef[];
  globalAddOns?: AddonDef[];
  images?: string[];
}

interface Props {
  item: CustomizableItem | null;
  restaurantId: string;
  restaurantName: string;
  onConfirm: (opts: {
    variantName?: string;
    finalPrice: number;
    addons: SelectedAddon[];
    addonTotal: number;
  }) => void;
  onClose: () => void;
}

// ── Addon row ──────────────────────────────────────────────────────────────────
function AddonRow({ addon, qty, onInc, onDec }: {
  addon: AddonDef; qty: number;
  onInc: () => void; onDec: () => void;
}) {
  const isSelected = qty > 0;
  return (
    <TouchableOpacity
      style={[st.optionRow, isSelected && st.optionRowActive]}
      onPress={isSelected ? onDec : onInc}
      activeOpacity={0.8}
    >
      <View style={st.optionLeft}>
        <Text style={[st.optionName, isSelected && { color: theme.colors.ink900 }]}>
          {addon.name}
        </Text>
        {addon.price > 0 && (
          <Text style={st.optionPrice}>+ ₹{addon.price}</Text>
        )}
      </View>

      {isSelected ? (
        <View style={st.addonStepper}>
          <TouchableOpacity onPress={onDec} style={st.addonStepBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Text style={st.addonStepTxt}>−</Text>
          </TouchableOpacity>
          <Text style={st.addonStepQty}>{qty}</Text>
          <TouchableOpacity onPress={onInc} style={st.addonStepBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Text style={st.addonStepTxt}>+</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={st.checkbox}>
          <Text style={st.checkboxPlus}>+</Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

// ── Main ───────────────────────────────────────────────────────────────────────
export default function CustomizeSheet({ item, onConfirm, onClose }: Props) {
  const slideAnim = useRef(new Animated.Value(600)).current;

  const defaultVariantIdx = item?.variants?.findIndex(v => v.isDefault) ?? 0;
  const [selVariant, setSelVariant] = useState(Math.max(0, defaultVariantIdx));
  const [addonQty, setAddonQty] = useState<Record<string, number>>({});

  React.useEffect(() => {
    if (item) {
      setSelVariant(Math.max(0, item.variants?.findIndex(v => v.isDefault) ?? 0));
      setAddonQty({});
      Animated.spring(slideAnim, { toValue: 0, useNativeDriver: true, tension: 75, friction: 12 }).start();
    } else {
      Animated.timing(slideAnim, { toValue: 600, duration: 220, useNativeDriver: true }).start();
    }
  }, [item, slideAnim]);

  if (!item) return null;

  const variant = item.variants?.[selVariant];
  const variantPrice = variant?.price ?? item.price;

  const allAddons: AddonDef[] = [
    ...(item.globalAddOns ?? []),
    ...(variant?.addOns ?? []),
  ].filter((a, idx, arr) => arr.findIndex(x => x.name === a.name) === idx);

  const selectedAddons: SelectedAddon[] = allAddons
    .filter(a => (addonQty[a.name] ?? 0) > 0)
    .map(a => ({ name: a.name, price: a.price, quantity: addonQty[a.name] }));
  const addonTotal = selectedAddons.reduce((s, a) => s + a.price * a.quantity, 0);
  const finalPrice = variantPrice + addonTotal;

  const setAddon = (name: string, qty: number) =>
    setAddonQty(prev => ({ ...prev, [name]: Math.max(0, qty) }));

  const handleConfirm = () => {
    onConfirm({
      variantName: variant?.name,
      finalPrice,
      addons: selectedAddons,
      addonTotal,
    });
    onClose();
  };

  const hasCustomization = (item.hasVariants && (item.variants?.length ?? 0) > 0) || allAddons.length > 0;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity style={st.overlay} activeOpacity={1} onPress={onClose}>
        <Animated.View
          style={[st.sheet, { transform: [{ translateY: slideAnim }] }]}
          onStartShouldSetResponder={() => true}
        >
          {/* Hero Image Section */}
          <View style={st.heroBg}>
            <TouchableOpacity style={st.closeHeroBtn} onPress={onClose} activeOpacity={0.85}>
              <Text style={st.closeHeroText}>✕</Text>
            </TouchableOpacity>
            {item.images && item.images.length > 0 ? (
              <Image source={{ uri: item.images[0] }} style={st.heroImg} resizeMode="cover" />
            ) : (
              <LinearGradient
                colors={[theme.colors.dark, theme.colors.darkElevated]}
                style={st.heroImgPlaceholder}
              >
                <Text style={st.heroFallbackLetter}>{(item.name || 'D')[0].toUpperCase()}</Text>
              </LinearGradient>
            )}
            <LinearGradient
              colors={['transparent', 'rgba(24,24,27,0.72)']}
              style={st.heroScrim}
            />
          </View>

          {/* White Sheet Content */}
          <View style={st.sheetContent}>
            <View style={st.header}>
              <View style={[st.vegBox, { borderColor: item.isVeg ? '#16A34A' : theme.colors.brandPrimary }]}>
                <View style={[st.vegDot, { backgroundColor: item.isVeg ? '#16A34A' : theme.colors.brandPrimary }]} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={st.headerTitle} numberOfLines={1}>{item.name}</Text>
                <Text style={st.headerSub}>Customise as per your taste</Text>
              </View>
              <View style={st.basePricePill}>
                <Text style={st.basePriceText}>₹{variantPrice}</Text>
              </View>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 360 }}>
              {/* Variants */}
              {item.hasVariants && (item.variants?.length ?? 0) > 0 && (
                <View style={st.section}>
                  <View style={st.sectionHeaderRow}>
                    <Text style={st.sectionTitle}>Choose Variant</Text>
                    <View style={st.requiredPill}>
                      <Text style={st.requiredText}>Required</Text>
                    </View>
                  </View>
                  {item.variants!.map((v, idx) => {
                    const active = selVariant === idx;
                    return (
                      <TouchableOpacity
                        key={v.name}
                        style={[st.optionRow, active && st.optionRowActive]}
                        onPress={() => { setSelVariant(idx); setAddonQty({}); }}
                        activeOpacity={0.8}
                      >
                        <View style={st.optionLeft}>
                          <Text style={st.optionName}>{v.name}</Text>
                          <Text style={st.optionPrice}>₹{v.price}</Text>
                        </View>
                        <View style={[st.radioOuter, active && st.radioOuterActive]}>
                          {active && <View style={st.radioInner} />}
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              {/* Add-ons */}
              {allAddons.length > 0 && (
                <View style={st.section}>
                  <View style={st.sectionHeaderRow}>
                    <Text style={st.sectionTitle}>Add-ons & Toppings</Text>
                    <Text style={st.optionalText}>Optional</Text>
                  </View>
                  {allAddons.map(a => (
                    <AddonRow
                      key={a.name}
                      addon={a}
                      qty={addonQty[a.name] ?? 0}
                      onInc={() => setAddon(a.name, (addonQty[a.name] ?? 0) + 1)}
                      onDec={() => setAddon(a.name, (addonQty[a.name] ?? 0) - 1)}
                    />
                  ))}
                </View>
              )}

              {!hasCustomization && (
                <View style={st.noCustom}>
                  <Text style={st.noCustomText}>No customizations available for this item.</Text>
                </View>
              )}
            </ScrollView>

            {/* Confirm CTA */}
            <View style={st.footer}>
              <TouchableOpacity style={st.confirmBtn} onPress={handleConfirm} activeOpacity={0.88}>
                <Text style={st.confirmText}>Add Item</Text>
                <View style={st.confirmPricePill}>
                  <Text style={st.confirmPriceText}>₹{finalPrice}</Text>
                </View>
              </TouchableOpacity>
            </View>
          </View>
        </Animated.View>
      </TouchableOpacity>
    </Modal>
  );
}

const st = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(24,24,27,0.6)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: 'transparent',
  },
  heroBg: {
    backgroundColor: theme.colors.dark,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    height: 190,
    overflow: 'hidden',
    position: 'relative',
  },
  heroImg: { width: '100%', height: '100%' },
  heroImgPlaceholder: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  heroFallbackLetter: {
    fontSize: 56,
    fontWeight: '900',
    color: 'rgba(255,255,255,0.22)',
  },
  heroScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 70,
  },
  closeHeroBtn: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.92)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },
  closeHeroText: {
    fontSize: 14,
    color: theme.colors.ink900,
    fontWeight: '900',
  },

  sheetContent: {
    backgroundColor: theme.colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    marginTop: -22,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineLight,
  },
  vegBox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  vegDot: { width: 8, height: 8, borderRadius: 4 },
  headerTitle: { fontSize: 17, fontWeight: '900', color: theme.colors.ink900 },
  headerSub: { fontSize: 11.5, color: theme.colors.ink500, fontWeight: '500', marginTop: 1 },
  basePricePill: {
    backgroundColor: theme.colors.dark,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  basePriceText: { color: '#FFF', fontSize: 13, fontWeight: '800' },

  section: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineLight,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  sectionTitle: { fontSize: 13, fontWeight: '900', color: theme.colors.ink900, textTransform: 'uppercase', letterSpacing: 0.4 },
  requiredPill: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  requiredText: { color: theme.colors.brandPrimary, fontSize: 10, fontWeight: '800' },
  optionalText: { color: theme.colors.ink500, fontSize: 11, fontWeight: '600' },

  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    marginBottom: 8,
    backgroundColor: theme.colors.brandCanvasDark,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
  },
  optionRowActive: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderColor: theme.colors.brandRedBorder,
  },
  optionLeft: { flex: 1, marginRight: 10 },
  optionName: { color: theme.colors.ink900, fontWeight: '700', fontSize: 14 },
  optionPrice: { fontSize: 12.5, fontWeight: '700', color: theme.colors.ink500, marginTop: 2 },

  radioOuter: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#D4D4D8',
    justifyContent: 'center',
    alignItems: 'center',
  },
  radioOuterActive: { borderColor: theme.colors.brandPrimary },
  radioInner: {
    width: 11,
    height: 11,
    borderRadius: 5.5,
    backgroundColor: theme.colors.brandPrimary,
  },

  checkbox: {
    width: 26,
    height: 26,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: theme.colors.brandPrimary,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkboxPlus: { color: theme.colors.brandPrimary, fontSize: 16, fontWeight: '800', marginTop: -1 },
  addonStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.brandPrimary,
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 4,
    gap: 8,
  },
  addonStepBtn: { paddingHorizontal: 4 },
  addonStepTxt: { color: '#FFF', fontSize: 15, fontWeight: '900' },
  addonStepQty: { color: '#FFF', fontSize: 13, fontWeight: '900', minWidth: 14, textAlign: 'center' },

  noCustom: { padding: 24, alignItems: 'center' },
  noCustomText: { color: theme.colors.ink500, fontSize: 13 },

  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 24,
    backgroundColor: theme.colors.white,
    borderTopWidth: 1,
    borderTopColor: theme.colors.lineLight,
  },
  confirmBtn: {
    backgroundColor: theme.colors.brandPrimary,
    borderRadius: 14,
    paddingVertical: 15,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    ...theme.shadow.heavy,
  },
  confirmText: { color: '#FFF', fontWeight: '900', fontSize: 16 },
  confirmPricePill: {
    backgroundColor: theme.colors.dark,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 9,
  },
  confirmPriceText: { color: '#FFF', fontWeight: '900', fontSize: 14 },
});
