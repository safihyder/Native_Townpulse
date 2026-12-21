/**
 * RestaurantMenuTab.tsx — Modern Light Red & Light Black restaurant menu manager
 * Aligned with Item.js & itemValidation.js (docs/items.md)
 */
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useToast } from '../../context/ToastContext';
import { launchImageLibrary } from 'react-native-image-picker';
import ReactNativeBlobUtil from 'react-native-blob-util';
import {
  errorCodes,
  isErrorWithCode,
  pick,
  saveDocuments,
} from '@react-native-documents/picker';
import * as xlsx from 'xlsx';

import { appConfig } from '../../config/appConfig';
import { getFreshFirebaseIdToken } from '../../services/firebaseAuth';
import { SearchIcon } from '../../components/SvgIcons';
import { theme } from '../../theme/tokens';

type Addon = { name: string; price: string; maxQuantity: string };
type FreebieDraft = { enabled: boolean; itemId?: string; name: string; variantName?: string; quantity: string };
type Variant = {
  name: string;
  price: string;
  originalPrice: string;
  isDefault: boolean;
  addOns: Addon[];
  freebie: FreebieDraft;
};
type ComboItemDraft = { itemId?: string; name: string; variantName?: string; quantity: string };

type ItemFormState = {
  name: string;
  description: string;
  category: string;
  price: string;
  originalPrice: string;
  prepTimeMinutes: string;
  isVeg: boolean;
  isAvailable: boolean;
  isBestSeller: boolean;
  tagsText: string;
  allergensText: string;
  hasVariants: boolean;
  variants: Variant[];
  globalAddOns: Addon[];
  freebie: FreebieDraft;
  isCombo: boolean;
  comboItems: ComboItemDraft[];
};

type PickerConfig = {
  target: 'add' | 'edit';
  mode: 'combo-multi' | 'item-freebie' | 'variant-freebie';
  variantIndex?: number;
} | null;

type SubTab = 'menu' | 'add' | 'bulk';
type MenuFilter = 'All' | 'Available' | 'Hidden' | 'Veg';

type Props = {
  restaurant: any;
  myItems: any[];
  setMyItems: (items: any[]) => void;
  apiFetch: (path: string, opts?: any) => Promise<any>;
};

const emptyFreebie = (): FreebieDraft => ({ enabled: false, itemId: undefined, name: '', variantName: '', quantity: '1' });

const emptyVariant = (isDefault = false): Variant => ({
  name: '',
  price: '',
  originalPrice: '',
  isDefault,
  addOns: [],
  freebie: emptyFreebie(),
});

const createEmptyForm = (): ItemFormState => ({
  name: '',
  description: '',
  category: '',
  price: '',
  originalPrice: '',
  prepTimeMinutes: '15',
  isVeg: true,
  isAvailable: true,
  isBestSeller: false,
  tagsText: '',
  allergensText: '',
  hasVariants: false,
  variants: [emptyVariant(true)],
  globalAddOns: [],
  freebie: emptyFreebie(),
  isCombo: false,
  comboItems: [],
});

const freebieFromApi = (fb: any): FreebieDraft =>
  fb?.name
    ? {
        enabled: true,
        itemId: fb.itemId ? String(fb.itemId) : undefined,
        name: fb.name || '',
        variantName: fb.variantName || '',
        quantity: String(fb.quantity ?? 1),
      }
    : emptyFreebie();

const addonFromApi = (a: any): Addon => ({
  name: a.name || '',
  price: String(a.price ?? 0),
  maxQuantity: String(a.maxQuantity ?? 1),
});

const itemToForm = (item: any): ItemFormState => ({
  name: item.name || '',
  description: item.description || '',
  category: item.category || '',
  price: item.price != null ? String(item.price) : '',
  originalPrice: item.originalPrice != null ? String(item.originalPrice) : '',
  prepTimeMinutes: String(item.prepTimeMinutes ?? item.preparationTime ?? 15),
  isVeg: item.isVeg !== false,
  isAvailable: item.isAvailable !== false,
  isBestSeller: Boolean(item.isBestSeller),
  tagsText: Array.isArray(item.tags) ? item.tags.join(', ') : '',
  allergensText: Array.isArray(item.allergens) ? item.allergens.join(', ') : '',
  hasVariants: Boolean(item.hasVariants),
  variants:
    Array.isArray(item.variants) && item.variants.length > 0
      ? item.variants.map((v: any) => ({
          name: v.name || '',
          price: v.price != null ? String(v.price) : '',
          originalPrice: v.originalPrice != null ? String(v.originalPrice) : '',
          isDefault: Boolean(v.isDefault),
          addOns: Array.isArray(v.addOns) ? v.addOns.map(addonFromApi) : [],
          freebie: freebieFromApi(v.freebie),
        }))
      : [emptyVariant(true)],
  globalAddOns: Array.isArray(item.globalAddOns) ? item.globalAddOns.map(addonFromApi) : [],
  freebie: freebieFromApi(item.freebie),
  isCombo: Boolean(item.isCombo),
  comboItems: Array.isArray(item.comboItems)
    ? item.comboItems.map((c: any) => ({
        itemId: c.itemId ? String(c.itemId) : undefined,
        name: c.name || '',
        variantName: c.variantName || undefined,
        quantity: String(c.quantity ?? 1),
      }))
    : [],
});

const parseCsv = (text: string): string[] =>
  text
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);

const toNonNegInt = (val: string, fallback = 0): number => {
  const n = parseInt(val, 10);
  return Number.isNaN(n) ? fallback : Math.max(0, n);
};

const clampInt = (val: string, min: number, max: number, fallback: number): number => {
  const n = parseInt(val, 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
};

const serializeAddons = (list: Addon[]) =>
  list
    .filter(a => a.name.trim() && a.price.trim())
    .map(a => ({
      name: a.name.trim().slice(0, 50),
      price: toNonNegInt(a.price, 0),
      maxQuantity: clampInt(a.maxQuantity, 1, 10, 1),
    }));

const serializeFreebie = (fb: FreebieDraft) => {
  if (!fb.enabled || !fb.name.trim()) return null;
  const vName = fb.variantName?.trim().slice(0, 30);
  return {
    ...(fb.itemId ? { itemId: fb.itemId } : {}),
    name: fb.name.trim().slice(0, 100),
    ...(vName ? { variantName: vName } : {}),
    quantity: Math.max(1, toNonNegInt(fb.quantity, 1) || 1),
  };
};

function buildValidatedPayload(
  form: ItemFormState,
  opts: { isEdit: boolean; restaurantId?: string },
): { payload?: any; error?: string } {
  const name = form.name.trim();
  const category = form.category.trim();
  if (!name || name.length > 100) {
    return { error: 'Item name is required (max 100 characters).' };
  }
  if (!category || category.length > 30) {
    return { error: 'Category is required (max 30 characters).' };
  }
  if (form.description.trim().length > 500) {
    return { error: 'Description cannot exceed 500 characters.' };
  }

  const prepNum = parseInt(form.prepTimeMinutes || '15', 10);
  if (Number.isNaN(prepNum) || prepNum < 1 || prepNum > 120) {
    return { error: 'Prep time must be between 1 and 120 minutes.' };
  }

  if (!form.hasVariants && !form.price.trim()) {
    return { error: 'Please enter a base price or enable variants.' };
  }

  let normalizedVariants: any[] = [];
  if (form.hasVariants) {
    const valid = form.variants.filter(v => v.name.trim() && v.price.trim());
    if (valid.length === 0) {
      return { error: 'Add at least one variant with name and price.' };
    }
    for (const v of valid) {
      if (v.freebie.enabled && !v.freebie.name.trim()) {
        return { error: `Enter a freebie name for variant "${v.name.trim()}" or disable it.` };
      }
    }
    const defaultIdx = valid.findIndex(v => v.isDefault);
    const chosenDefault = defaultIdx >= 0 ? defaultIdx : 0;
    normalizedVariants = valid.map((v, idx) => ({
      name: v.name.trim().slice(0, 30),
      price: toNonNegInt(v.price, 0),
      originalPrice: v.originalPrice.trim() ? toNonNegInt(v.originalPrice, 0) : null,
      isDefault: idx === chosenDefault,
      addOns: serializeAddons(v.addOns),
      freebie: serializeFreebie(v.freebie),
    }));
  }

  if (form.freebie.enabled && !form.freebie.name.trim()) {
    return { error: 'Enter a freebie item name or disable Freebie.' };
  }

  const validComboItems = form.isCombo
    ? form.comboItems
        .filter(c => c.name.trim())
        .map(c => ({
          ...(c.itemId ? { itemId: c.itemId } : {}),
          name: c.name.trim(),
          ...(c.variantName?.trim() ? { variantName: c.variantName.trim() } : {}),
          quantity: Math.max(1, parseInt(c.quantity || '1', 10) || 1),
        }))
    : [];
  if (form.isCombo && validComboItems.length === 0) {
    return { error: 'Select at least one item for the combo or disable Combo.' };
  }

  const origPriceTrimmed = form.originalPrice.trim();
  const payload: any = {
    ...(opts.isEdit ? {} : { restaurantId: opts.restaurantId }),
    name,
    description: form.description.trim(),
    category,
    price: form.hasVariants ? 0 : toNonNegInt(form.price, 0),
    originalPrice: origPriceTrimmed ? toNonNegInt(origPriceTrimmed, 0) : null,
    isVeg: form.isVeg,
    isBestSeller: form.isBestSeller,
    prepTimeMinutes: prepNum,
    preparationTime: prepNum,
    hasVariants: form.hasVariants,
    variants: form.hasVariants ? normalizedVariants : [],
    globalAddOns: serializeAddons(form.globalAddOns),
    tags: parseCsv(form.tagsText),
    allergens: parseCsv(form.allergensText),
    freebie: serializeFreebie(form.freebie),
    isCombo: form.isCombo,
    comboItems: validComboItems,
  };

  if (opts.isEdit) {
    payload.isAvailable = form.isAvailable;
  }

  return { payload };
}

// ── Shared Form Fields Component (Add & Edit) ──────────────────────────────────
function ItemFormFields({
  form,
  onChange,
  isEdit,
  myItems,
  onOpenPicker,
}: {
  form: ItemFormState;
  onChange: React.Dispatch<React.SetStateAction<ItemFormState>>;
  isEdit: boolean;
  myItems: any[];
  onOpenPicker: (mode: 'combo-multi' | 'item-freebie' | 'variant-freebie', variantIndex?: number) => void;
}) {
  const setField = <K extends keyof ItemFormState>(key: K, val: ItemFormState[K]) =>
    onChange(prev => ({ ...prev, [key]: val }));

  const updateVariant = (idx: number, patch: Partial<Variant>) =>
    onChange(prev => ({
      ...prev,
      variants: prev.variants.map((v, i) => {
        if (i !== idx) return patch.isDefault ? { ...v, isDefault: false } : v;
        return { ...v, ...patch };
      }),
    }));

  const addVariantAddon = (vIdx: number) =>
    onChange(prev => ({
      ...prev,
      variants: prev.variants.map((v, i) =>
        i === vIdx ? { ...v, addOns: [...v.addOns, { name: '', price: '', maxQuantity: '1' }] } : v,
      ),
    }));

  const updateVariantAddon = (vIdx: number, aIdx: number, patch: Partial<Addon>) =>
    onChange(prev => ({
      ...prev,
      variants: prev.variants.map((v, i) =>
        i === vIdx
          ? { ...v, addOns: v.addOns.map((a, j) => (j === aIdx ? { ...a, ...patch } : a)) }
          : v,
      ),
    }));

  const removeVariantAddon = (vIdx: number, aIdx: number) =>
    onChange(prev => ({
      ...prev,
      variants: prev.variants.map((v, i) =>
        i === vIdx ? { ...v, addOns: v.addOns.filter((_, j) => j !== aIdx) } : v,
      ),
    }));

  return (
    <View style={{ gap: 2 }}>
      <Text style={styles.label}>Dish Name * (max 100)</Text>
      <TextInput
        style={styles.input}
        value={form.name}
        onChangeText={t => setField('name', t)}
        maxLength={100}
        placeholder="e.g. Chicken Biryani"
        placeholderTextColor={theme.colors.ink400}
      />

      <Text style={styles.label}>Description (max 500)</Text>
      <TextInput
        style={[styles.input, { minHeight: 68, textAlignVertical: 'top' }]}
        value={form.description}
        onChangeText={t => setField('description', t)}
        maxLength={500}
        placeholder="Describe this dish..."
        placeholderTextColor={theme.colors.ink400}
        multiline
      />

      <View style={styles.twoColRow}>
        <View style={{ flex: 1.5 }}>
          <Text style={styles.label}>Category * (max 30)</Text>
          <TextInput
            style={styles.input}
            value={form.category}
            onChangeText={t => setField('category', t)}
            maxLength={30}
            placeholder="Main Course"
            placeholderTextColor={theme.colors.ink400}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>Prep Time (min)</Text>
          <TextInput
            style={styles.input}
            value={form.prepTimeMinutes}
            onChangeText={t => setField('prepTimeMinutes', t.replace(/[^0-9]/g, ''))}
            keyboardType="numeric"
            maxLength={3}
            placeholder="15"
            placeholderTextColor={theme.colors.ink400}
          />
        </View>
      </View>

      <Text style={styles.label}>Dietary Type *</Text>
      <View style={styles.dietRow}>
        <TouchableOpacity
          style={[styles.dietBtn, form.isVeg && styles.dietBtnVegActive]}
          onPress={() => setField('isVeg', true)}
          activeOpacity={0.8}
        >
          <Text style={[styles.dietText, form.isVeg && { color: '#16A34A' }]}>Veg</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.dietBtn, !form.isVeg && styles.dietBtnNonVegActive]}
          onPress={() => setField('isVeg', false)}
          activeOpacity={0.8}
        >
          <Text style={[styles.dietText, !form.isVeg && { color: theme.colors.brandPrimary }]}>
            Non-Veg
          </Text>
        </TouchableOpacity>
      </View>

      {isEdit && (
        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>Available for ordering</Text>
          <Switch
            value={form.isAvailable}
            onValueChange={v => setField('isAvailable', v)}
            trackColor={{ false: theme.colors.brandPrimarySoft, true: '#BBF7D0' }}
            thumbColor={form.isAvailable ? '#16A34A' : theme.colors.brandPrimary}
          />
        </View>
      )}

      <View style={styles.switchRow}>
        <Text style={styles.switchLabel}>Mark as Best Seller</Text>
        <Switch
          value={form.isBestSeller}
          onValueChange={v => setField('isBestSeller', v)}
          trackColor={{ false: theme.colors.line, true: theme.colors.brandRedBorder }}
          thumbColor={form.isBestSeller ? theme.colors.brandPrimary : theme.colors.ink400}
        />
      </View>

      <View style={styles.switchRow}>
        <Text style={styles.switchLabel}>Has Size / Variants?</Text>
        <Switch
          value={form.hasVariants}
          onValueChange={v => setField('hasVariants', v)}
          trackColor={{ false: theme.colors.line, true: theme.colors.brandRedBorder }}
          thumbColor={form.hasVariants ? theme.colors.brandPrimary : theme.colors.ink400}
        />
      </View>

      {!form.hasVariants ? (
        <View style={styles.twoColRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Base Price (₹) *</Text>
            <TextInput
              style={styles.input}
              value={form.price}
              onChangeText={t => setField('price', t.replace(/[^0-9]/g, ''))}
              placeholder="250"
              placeholderTextColor={theme.colors.ink400}
              keyboardType="numeric"
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>MRP / Original (₹)</Text>
            <TextInput
              style={styles.input}
              value={form.originalPrice}
              onChangeText={t => setField('originalPrice', t.replace(/[^0-9]/g, ''))}
              placeholder="300 (optional)"
              placeholderTextColor={theme.colors.ink400}
              keyboardType="numeric"
            />
          </View>
        </View>
      ) : (
        <View style={{ marginTop: 4 }}>
          <Text style={styles.subTitle}>Variants / Sizes (1 default ★ required)</Text>
          {form.variants.map((v, vi) => (
            <View key={vi} style={styles.variantBox}>
              <View style={styles.variantRow}>
                <TextInput
                  style={[styles.input, { flex: 1.8 }]}
                  value={v.name}
                  onChangeText={val => updateVariant(vi, { name: val })}
                  maxLength={30}
                  placeholder="Size (max 30)"
                  placeholderTextColor={theme.colors.ink400}
                />
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={v.price}
                  onChangeText={val => updateVariant(vi, { price: val.replace(/[^0-9]/g, '') })}
                  placeholder="₹ Price"
                  placeholderTextColor={theme.colors.ink400}
                  keyboardType="numeric"
                />
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={v.originalPrice}
                  onChangeText={val =>
                    updateVariant(vi, { originalPrice: val.replace(/[^0-9]/g, '') })
                  }
                  placeholder="₹ MRP"
                  placeholderTextColor={theme.colors.ink400}
                  keyboardType="numeric"
                />
                <Pressable
                  onPress={() => updateVariant(vi, { isDefault: true })}
                  style={[styles.defaultBtn, v.isDefault && styles.defaultBtnActive]}
                >
                  <Text
                    style={[
                      styles.defaultBtnText,
                      v.isDefault && { color: theme.colors.brandPrimary },
                    ]}
                  >
                    {v.isDefault ? '★' : '☆'}
                  </Text>
                </Pressable>
                {form.variants.length > 1 && (
                  <Pressable
                    onPress={() =>
                      onChange(prev => ({
                        ...prev,
                        variants: prev.variants.filter((_, idx) => idx !== vi),
                      }))
                    }
                    style={styles.removeBtn}
                  >
                    <Text style={styles.removeBtnText}>✕</Text>
                  </Pressable>
                )}
              </View>

              {v.addOns.map((va, ai) => (
                <View key={ai} style={[styles.variantRow, { paddingLeft: 8 }]}>
                  <TextInput
                    style={[styles.input, { flex: 1.8 }]}
                    value={va.name}
                    onChangeText={val => updateVariantAddon(vi, ai, { name: val })}
                    maxLength={50}
                    placeholder="Variant add-on"
                    placeholderTextColor={theme.colors.ink400}
                  />
                  <TextInput
                    style={[styles.input, { flex: 0.9 }]}
                    value={va.price}
                    onChangeText={val =>
                      updateVariantAddon(vi, ai, { price: val.replace(/[^0-9]/g, '') })
                    }
                    placeholder="₹"
                    placeholderTextColor={theme.colors.ink400}
                    keyboardType="numeric"
                  />
                  <TextInput
                    style={[styles.input, { flex: 0.7 }]}
                    value={va.maxQuantity}
                    onChangeText={val =>
                      updateVariantAddon(vi, ai, { maxQuantity: val.replace(/[^0-9]/g, '') })
                    }
                    placeholder="Max"
                    placeholderTextColor={theme.colors.ink400}
                    keyboardType="numeric"
                    maxLength={2}
                  />
                  <Pressable
                    onPress={() => removeVariantAddon(vi, ai)}
                    style={styles.removeBtn}
                  >
                    <Text style={styles.removeBtnText}>✕</Text>
                  </Pressable>
                </View>
              ))}

              <View style={styles.variantExtrasRow}>
                <Pressable onPress={() => addVariantAddon(vi)} style={styles.miniAddBtn}>
                  <Text style={styles.miniAddBtnText}>+ Variant Add-on</Text>
                </Pressable>
                <Pressable
                  onPress={() =>
                    updateVariant(vi, {
                      freebie: { ...v.freebie, enabled: !v.freebie.enabled },
                    })
                  }
                  style={styles.miniAddBtn}
                >
                  <Text style={styles.miniAddBtnText}>
                    {v.freebie.enabled ? '− Hide Variant Freebie' : '+ Variant Freebie'}
                  </Text>
                </Pressable>
              </View>

              {v.freebie.enabled && (() => {
                const linkedFbDish = v.freebie.itemId
                  ? myItems.find(m => String(m._id) === v.freebie.itemId)
                  : undefined;
                const fbVariants = linkedFbDish?.hasVariants ? linkedFbDish.variants || [] : [];
                return (
                  <View style={styles.variantFreebieBox}>
                    <View style={styles.freebieTopRow}>
                      <TextInput
                        style={[styles.input, { flex: 2 }]}
                        value={v.freebie.name}
                        onChangeText={val =>
                          updateVariant(vi, {
                            freebie: { ...v.freebie, name: val, itemId: undefined },
                          })
                        }
                        maxLength={100}
                        placeholder="Freebie item name *"
                        placeholderTextColor={theme.colors.ink400}
                      />
                      <TextInput
                        style={[styles.input, { flex: 0.7 }]}
                        value={v.freebie.quantity}
                        onChangeText={val =>
                          updateVariant(vi, {
                            freebie: { ...v.freebie, quantity: val.replace(/[^0-9]/g, '') },
                          })
                        }
                        placeholder="Qty"
                        placeholderTextColor={theme.colors.ink400}
                        keyboardType="numeric"
                      />
                    </View>
                    {fbVariants.length > 0 ? (
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={{ gap: 6, marginTop: 6 }}
                      >
                        {fbVariants.map((dv: any, dvi: number) => {
                          const active = v.freebie.variantName === dv.name;
                          return (
                            <TouchableOpacity
                              key={`${dv.name}-${dvi}`}
                              style={[styles.comboVarChip, active && styles.comboVarChipActive]}
                              onPress={() =>
                                updateVariant(vi, {
                                  freebie: { ...v.freebie, variantName: dv.name },
                                })
                              }
                            >
                              <Text
                                style={[
                                  styles.comboVarChipText,
                                  active && styles.comboVarChipTextActive,
                                ]}
                              >
                                {dv.name}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </ScrollView>
                    ) : (
                      <TextInput
                        style={[styles.input, { marginTop: 6 }]}
                        value={v.freebie.variantName || ''}
                        onChangeText={val =>
                          updateVariant(vi, {
                            freebie: { ...v.freebie, variantName: val },
                          })
                        }
                        maxLength={30}
                        placeholder="Size / Variant (optional, e.g. Regular, 500ml)"
                        placeholderTextColor={theme.colors.ink400}
                      />
                    )}
                    <TouchableOpacity
                      style={styles.pickMenuPill}
                      onPress={() => onOpenPicker('variant-freebie', vi)}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.pickMenuPillText}>
                        {v.freebie.itemId ? '✓ Linked to Menu Item (Change)' : 'Pick from Menu'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                );
              })()}
            </View>
          ))}
          <Pressable
            onPress={() =>
              onChange(prev => ({ ...prev, variants: [...prev.variants, emptyVariant(false)] }))
            }
            style={styles.addRowBtn}
          >
            <Text style={styles.addRowBtnText}>+ Add Variant</Text>
          </Pressable>
        </View>
      )}

      {/* Global Add-ons */}
      <View style={{ marginTop: 6 }}>
        <Text style={styles.subTitle}>Global Add-ons (optional · max qty 1–10)</Text>
        {form.globalAddOns.map((a, ai) => (
          <View key={ai} style={styles.variantRow}>
            <TextInput
              style={[styles.input, { flex: 1.8 }]}
              value={a.name}
              onChangeText={val =>
                onChange(prev => ({
                  ...prev,
                  globalAddOns: prev.globalAddOns.map((x, idx) =>
                    idx === ai ? { ...x, name: val } : x,
                  ),
                }))
              }
              maxLength={50}
              placeholder="e.g. Extra Cheese"
              placeholderTextColor={theme.colors.ink400}
            />
            <TextInput
              style={[styles.input, { flex: 0.9 }]}
              value={a.price}
              onChangeText={val =>
                onChange(prev => ({
                  ...prev,
                  globalAddOns: prev.globalAddOns.map((x, idx) =>
                    idx === ai ? { ...x, price: val.replace(/[^0-9]/g, '') } : x,
                  ),
                }))
              }
              placeholder="₹"
              placeholderTextColor={theme.colors.ink400}
              keyboardType="numeric"
            />
            <TextInput
              style={[styles.input, { flex: 0.7 }]}
              value={a.maxQuantity}
              onChangeText={val =>
                onChange(prev => ({
                  ...prev,
                  globalAddOns: prev.globalAddOns.map((x, idx) =>
                    idx === ai ? { ...x, maxQuantity: val.replace(/[^0-9]/g, '') } : x,
                  ),
                }))
              }
              placeholder="Max"
              placeholderTextColor={theme.colors.ink400}
              keyboardType="numeric"
              maxLength={2}
            />
            <Pressable
              onPress={() =>
                onChange(prev => ({
                  ...prev,
                  globalAddOns: prev.globalAddOns.filter((_, idx) => idx !== ai),
                }))
              }
              style={styles.removeBtn}
            >
              <Text style={styles.removeBtnText}>✕</Text>
            </Pressable>
          </View>
        ))}
        <Pressable
          onPress={() =>
            onChange(prev => ({
              ...prev,
              globalAddOns: [...prev.globalAddOns, { name: '', price: '', maxQuantity: '1' }],
            }))
          }
          style={styles.addRowBtn}
        >
          <Text style={styles.addRowBtnText}>+ Add Add-on</Text>
        </Pressable>
      </View>

      {/* Tags & Allergens */}
      <Text style={styles.label}>Tags (comma separated)</Text>
      <TextInput
        style={styles.input}
        value={form.tagsText}
        onChangeText={t => setField('tagsText', t)}
        placeholder="Spicy, Chef Special, Gluten Free"
        placeholderTextColor={theme.colors.ink400}
      />

      <Text style={styles.label}>Allergens (comma separated)</Text>
      <TextInput
        style={styles.input}
        value={form.allergensText}
        onChangeText={t => setField('allergensText', t)}
        placeholder="Dairy, Nuts, Gluten"
        placeholderTextColor={theme.colors.ink400}
      />

      {/* Item-Level Freebie */}
      <View style={styles.switchRow}>
        <Text style={styles.switchLabel}>Include Promotional Freebie?</Text>
        <Switch
          value={form.freebie.enabled}
          onValueChange={v => setField('freebie', { ...form.freebie, enabled: v })}
          trackColor={{ false: theme.colors.line, true: theme.colors.brandRedBorder }}
          thumbColor={form.freebie.enabled ? theme.colors.brandPrimary : theme.colors.ink400}
        />
      </View>
      {form.freebie.enabled && (() => {
        const linkedFbDish = form.freebie.itemId
          ? myItems.find(m => String(m._id) === form.freebie.itemId)
          : undefined;
        const fbVariants = linkedFbDish?.hasVariants ? linkedFbDish.variants || [] : [];
        return (
          <View style={styles.subCard}>
            <View style={styles.freebieTopRow}>
              <TextInput
                style={[styles.input, { flex: 2 }]}
                value={form.freebie.name}
                onChangeText={t =>
                  setField('freebie', { ...form.freebie, name: t, itemId: undefined })
                }
                maxLength={100}
                placeholder="Freebie name (e.g. Mint Chutney) *"
                placeholderTextColor={theme.colors.ink400}
              />
              <TextInput
                style={[styles.input, { flex: 0.7 }]}
                value={form.freebie.quantity}
                onChangeText={t =>
                  setField('freebie', { ...form.freebie, quantity: t.replace(/[^0-9]/g, '') })
                }
                placeholder="Qty"
                placeholderTextColor={theme.colors.ink400}
                keyboardType="numeric"
              />
            </View>
            {fbVariants.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6, marginTop: 6 }}
              >
                {fbVariants.map((dv: any, dvi: number) => {
                  const active = form.freebie.variantName === dv.name;
                  return (
                    <TouchableOpacity
                      key={`${dv.name}-${dvi}`}
                      style={[styles.comboVarChip, active && styles.comboVarChipActive]}
                      onPress={() =>
                        setField('freebie', { ...form.freebie, variantName: dv.name })
                      }
                    >
                      <Text
                        style={[
                          styles.comboVarChipText,
                          active && styles.comboVarChipTextActive,
                        ]}
                      >
                        {dv.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            ) : (
              <TextInput
                style={[styles.input, { marginTop: 6 }]}
                value={form.freebie.variantName || ''}
                onChangeText={t =>
                  setField('freebie', { ...form.freebie, variantName: t })
                }
                maxLength={30}
                placeholder="Size / Variant (optional, e.g. Regular, 500ml)"
                placeholderTextColor={theme.colors.ink400}
              />
            )}
            <TouchableOpacity
              style={styles.pickMenuPill}
              onPress={() => onOpenPicker('item-freebie')}
              activeOpacity={0.8}
            >
              <Text style={styles.pickMenuPillText}>
                {form.freebie.itemId ? '✓ Linked to Menu Item (Change)' : 'Pick Freebie from Menu'}
              </Text>
            </TouchableOpacity>
          </View>
        );
      })()}

      {/* Combo Bundle */}
      <View style={styles.switchRow}>
        <Text style={styles.switchLabel}>Is Combo Bundle?</Text>
        <Switch
          value={form.isCombo}
          onValueChange={v => setField('isCombo', v)}
          trackColor={{ false: theme.colors.line, true: theme.colors.brandRedBorder }}
          thumbColor={form.isCombo ? theme.colors.brandPrimary : theme.colors.ink400}
        />
      </View>
      {form.isCombo && (
        <View style={styles.subCard}>
          <TouchableOpacity
            style={styles.pickMenuMultiBtn}
            onPress={() => onOpenPicker('combo-multi')}
            activeOpacity={0.85}
          >
            <Text style={styles.pickMenuMultiBtnText}>
              + Select Combo Items from Menu ({form.comboItems.length} selected)
            </Text>
          </TouchableOpacity>

          {form.comboItems.map((c, ci) => {
            const linkedDish = c.itemId ? myItems.find(x => String(x._id) === String(c.itemId)) : null;
            const dishVariants: any[] = linkedDish?.hasVariants ? linkedDish.variants || [] : [];

            return (
              <View key={`${c.itemId || c.name}-${ci}`} style={styles.comboRowCard}>
                <View style={styles.variantRow}>
                  <TextInput
                    style={[styles.input, { flex: 2.2 }]}
                    value={c.name}
                    onChangeText={val =>
                      onChange(prev => ({
                        ...prev,
                        comboItems: prev.comboItems.map((x, idx) =>
                          idx === ci ? { ...x, name: val } : x,
                        ),
                      }))
                    }
                    placeholder="Item name"
                    placeholderTextColor={theme.colors.ink400}
                  />
                  <TextInput
                    style={[styles.input, { flex: 0.7 }]}
                    value={c.quantity}
                    onChangeText={val =>
                      onChange(prev => ({
                        ...prev,
                        comboItems: prev.comboItems.map((x, idx) =>
                          idx === ci ? { ...x, quantity: val.replace(/[^0-9]/g, '') } : x,
                        ),
                      }))
                    }
                    placeholder="Qty"
                    placeholderTextColor={theme.colors.ink400}
                    keyboardType="numeric"
                  />
                  <Pressable
                    onPress={() =>
                      onChange(prev => ({
                        ...prev,
                        comboItems: prev.comboItems.filter((_, idx) => idx !== ci),
                      }))
                    }
                    style={styles.removeBtn}
                  >
                    <Text style={styles.removeBtnText}>✕</Text>
                  </Pressable>
                </View>

                {dishVariants.length > 0 && (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 6, marginTop: 2 }}
                  >
                    {dishVariants.map((dv: any, dvi: number) => {
                      const active = c.variantName === dv.name;
                      return (
                        <TouchableOpacity
                          key={`${dv.name}-${dvi}`}
                          style={[styles.comboVarChip, active && styles.comboVarChipActive]}
                          onPress={() =>
                            onChange(prev => ({
                              ...prev,
                              comboItems: prev.comboItems.map((x, idx) =>
                                idx === ci ? { ...x, variantName: dv.name } : x,
                              ),
                            }))
                          }
                        >
                          <Text
                            style={[
                              styles.comboVarChipText,
                              active && styles.comboVarChipTextActive,
                            ]}
                          >
                            {dv.name}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                )}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

export function RestaurantMenuTab({ restaurant, myItems, setMyItems, apiFetch }: Props) {
  const { showToast } = useToast();
  const [subTab, setSubTab] = useState<SubTab>('menu');
  const [searchQuery, setSearchQuery] = useState('');
  const [menuFilter, setMenuFilter] = useState<MenuFilter>('All');

  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set());
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<ItemFormState>(createEmptyForm);
  const [addForm, setAddForm] = useState<ItemFormState>(createEmptyForm);

  // Indirect Menu Item Picker state
  const [pickerConfig, setPickerConfig] = useState<PickerConfig>(null);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerSelectedIds, setPickerSelectedIds] = useState<Set<string>>(new Set());

  const [isCreatingItem, setIsCreatingItem] = useState(false);
  const [isUpdatingItem, setIsUpdatingItem] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [uploadProgress, setUploadProgress] = useState({ active: false, pct: 0 });

  const getToken = async () => getFreshFirebaseIdToken();

  const activeCount = useMemo(
    () => myItems.filter(i => i.isAvailable !== false).length,
    [myItems],
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return myItems.filter(item => {
      if (menuFilter === 'Available' && item.isAvailable === false) return false;
      if (menuFilter === 'Hidden' && item.isAvailable !== false) return false;
      if (menuFilter === 'Veg' && !item.isVeg) return false;
      if (q) {
        const nameMatch = String(item.name || '').toLowerCase().includes(q);
        const catMatch = String(item.category || '').toLowerCase().includes(q);
        if (!nameMatch && !catMatch) return false;
      }
      return true;
    });
  }, [myItems, menuFilter, searchQuery]);

  const groupedItems = useMemo(() => {
    const map: Record<string, any[]> = {};
    for (const item of filteredItems) {
      const cat = item.category || 'Uncategorised';
      if (!map[cat]) map[cat] = [];
      map[cat].push(item);
    }
    return Object.entries(map).sort(([a], [b]) => a.localeCompare(b));
  }, [filteredItems]);

  const totalCategories = useMemo(() => {
    const set = new Set<string>();
    for (const item of myItems) set.add(item.category || 'Uncategorised');
    return set.size;
  }, [myItems]);

  const pickerFilteredDishes = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return myItems.filter(it => {
      if (editingItemId && pickerConfig?.target === 'edit' && String(it._id) === editingItemId) {
        return false;
      }
      if (!q) return true;
      return (
        String(it.name || '').toLowerCase().includes(q) ||
        String(it.category || '').toLowerCase().includes(q)
      );
    });
  }, [myItems, pickerSearch, editingItemId, pickerConfig?.target]);

  const toggleCategory = (cat: string) => {
    setExpandedCategories(prev => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  };

  const openPicker = (
    target: 'add' | 'edit',
    mode: 'combo-multi' | 'item-freebie' | 'variant-freebie',
    variantIndex?: number,
  ) => {
    setPickerSearch('');
    if (mode === 'combo-multi') {
      const currentForm = target === 'add' ? addForm : editForm;
      const existingIds = new Set(
        currentForm.comboItems.map(c => c.itemId).filter(Boolean) as string[],
      );
      setPickerSelectedIds(existingIds);
    } else {
      setPickerSelectedIds(new Set());
    }
    setPickerConfig({ target, mode, variantIndex });
  };

  const handlePickerDishPress = (dish: any) => {
    if (!pickerConfig) return;
    const setter = pickerConfig.target === 'add' ? setAddForm : setEditForm;

    if (pickerConfig.mode === 'combo-multi') {
      const id = String(dish._id);
      setPickerSelectedIds(prev => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
      return;
    }

    const defaultVar =
      dish.hasVariants && dish.variants?.length
        ? dish.variants.find((v: any) => v.isDefault)?.name || dish.variants[0]?.name || ''
        : '';

    if (pickerConfig.mode === 'item-freebie') {
      setter(prev => ({
        ...prev,
        freebie: {
          enabled: true,
          itemId: String(dish._id),
          name: dish.name,
          variantName: defaultVar,
          quantity: prev.freebie.quantity || '1',
        },
      }));
      setPickerConfig(null);
      return;
    }

    if (pickerConfig.mode === 'variant-freebie' && pickerConfig.variantIndex != null) {
      const vIdx = pickerConfig.variantIndex;
      setter(prev => ({
        ...prev,
        variants: prev.variants.map((v, i) =>
          i === vIdx
            ? {
                ...v,
                freebie: {
                  enabled: true,
                  itemId: String(dish._id),
                  name: dish.name,
                  variantName: defaultVar,
                  quantity: v.freebie.quantity || '1',
                },
              }
            : v,
        ),
      }));
      setPickerConfig(null);
    }
  };

  const handleConfirmComboMulti = () => {
    if (!pickerConfig || pickerConfig.mode !== 'combo-multi') return;
    const setter = pickerConfig.target === 'add' ? setAddForm : setEditForm;

    setter(prev => {
      const existingById = new Map(
        prev.comboItems.filter(c => c.itemId).map(c => [String(c.itemId), c]),
      );
      const customEntries = prev.comboItems.filter(c => !c.itemId);
      const selectedEntries: ComboItemDraft[] = [];

      pickerSelectedIds.forEach(id => {
        const existing = existingById.get(id);
        if (existing) {
          selectedEntries.push(existing);
          return;
        }
        const dish = myItems.find(x => String(x._id) === id);
        if (dish) {
          const defVar = dish.hasVariants
            ? (dish.variants || []).find((v: any) => v.isDefault) || dish.variants?.[0]
            : null;
          selectedEntries.push({
            itemId: id,
            name: dish.name,
            variantName: defVar?.name,
            quantity: '1',
          });
        }
      });

      return { ...prev, comboItems: [...selectedEntries, ...customEntries] };
    });

    setPickerConfig(null);
  };

  const refreshItems = async () => {
    try {
      const json = await apiFetch('/api/items/my-items');
      setMyItems(json.items || []);
    } catch {}
  };

  const handleCreateItem = async () => {
    const { payload, error } = buildValidatedPayload(addForm, {
      isEdit: false,
      restaurantId: restaurant._id,
    });
    if (error || !payload) {
      showToast({ type: 'error', title: 'Validation Error', body: error || 'Invalid item data' });
      return;
    }
    try {
      setIsCreatingItem(true);
      await apiFetch('/api/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      showToast({ type: 'success', title: 'Added', body: `"${payload.name}" is now on your menu!` });
      setAddForm(createEmptyForm());
      await refreshItems();
      setSubTab('menu');
    } catch (err: any) {
      showToast({ type: 'error', title: 'Error', body: err.message });
    } finally {
      setIsCreatingItem(false);
    }
  };

  const handleUpdateItem = async (itemId: string) => {
    const { payload, error } = buildValidatedPayload(editForm, { isEdit: true });
    if (error || !payload) {
      showToast({ type: 'error', title: 'Validation Error', body: error || 'Invalid item data' });
      return;
    }
    try {
      setIsUpdatingItem(true);
      await apiFetch(`/api/items/${itemId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      showToast({ type: 'success', title: 'Updated', body: 'Item updated!' });
      setEditingItemId(null);
      await refreshItems();
    } catch (err: any) {
      showToast({ type: 'error', title: 'Error', body: err.message });
    } finally {
      setIsUpdatingItem(false);
    }
  };

  const handleUploadItemPhoto = async (itemId: string) => {
    try {
      const result = await launchImageLibrary({
        mediaType: 'photo',
        quality: 0.7,
        maxWidth: 800,
        maxHeight: 800,
      });
      if (!result.assets || result.didCancel) return;
      const asset = result.assets[0];
      if (!asset.uri) return;
      const token = await getToken();
      setUploadProgress({ active: true, pct: 0 });
      const response = await ReactNativeBlobUtil.fetch(
        'PATCH',
        `${appConfig.apiBaseUrl}/api/items/${itemId}/image`,
        { Authorization: `Bearer ${token}`, 'Content-Type': 'multipart/form-data' },
        [
          {
            name: 'image',
            filename: asset.fileName || `item_${Date.now()}.jpg`,
            type: asset.type || 'image/jpeg',
            data: ReactNativeBlobUtil.wrap(asset.uri.replace('file://', '')),
          },
        ],
      ).uploadProgress((written, total) => setUploadProgress({ active: true, pct: written / total }));
      setUploadProgress({ active: false, pct: 0 });
      const status = response.respInfo.status;
      const json = JSON.parse(response.data);
      if (status < 200 || status >= 300) throw new Error(json.message || `Upload failed (${status})`);
      showToast({ type: 'success', title: 'Photo Uploaded', body: 'Image added to item successfully!' });
      await refreshItems();
    } catch (err: any) {
      setUploadProgress({ active: false, pct: 0 });
      showToast({ type: 'error', title: 'Upload Error', body: err.message });
    }
  };

  const handleDownloadTemplate = async () => {
    try {
      setDownloadingTemplate(true);
      const destPath = `${ReactNativeBlobUtil.fs.dirs.CacheDir}/townpulse_menu_template.xlsx`;
      const res = await ReactNativeBlobUtil.config({
        fileCache: true,
        path: destPath,
      }).fetch('GET', `${appConfig.apiBaseUrl}/api/items/bulk/template`);

      const status = res.info().status;
      if (status < 200 || status >= 300) {
        throw new Error(`Failed to download template (${status})`);
      }

      const [savedFile] = await saveDocuments({
        sourceUris: [`file://${res.path()}`],
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        fileName: 'townpulse_menu_template.xlsx',
      });
      if (!savedFile || savedFile.error) {
        throw new Error(savedFile?.error || 'Could not save the template.');
      }

      showToast({
        type: 'success',
        title: 'Template Saved',
        body: 'The Excel template was saved to your selected location.',
      });
    } catch (err: any) {
      if (isErrorWithCode(err) && err.code === errorCodes.OPERATION_CANCELED) {
        return;
      }
      showToast({
        type: 'error',
        title: 'Template Error',
        body: err instanceof Error ? err.message : 'Could not download template.',
      });
    } finally {
      setDownloadingTemplate(false);
    }
  };

  const handleBulkUpload = async () => {
    try {
      const [result] = await pick({
        type: [
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'application/vnd.ms-excel',
        ],
      });
      if (!result?.uri) return;
      setIsBusy(true);
      let realPath = result.uri;
      if (realPath.startsWith('content://')) {
        realPath = await ReactNativeBlobUtil.fs.stat(realPath).then(s => s.path).catch(() => realPath);
      }
      const fileData = await ReactNativeBlobUtil.fs.readFile(realPath, 'base64');
      const workbook = xlsx.read(fileData, { type: 'base64' });
      const rawData = xlsx.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]]);
      if (!rawData || rawData.length === 0) throw new Error('The uploaded file contains no data.');
      const token = await getToken();
      const res = await fetch(`${appConfig.apiBaseUrl}/api/items/bulk/upload-json`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ restaurantId: restaurant.restaurantId, items: rawData }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || 'Upload failed');
      showToast({
        type: 'success',
        title: 'Bulk Upload',
        body: `Imported: ${json.importedCount}, Skipped: ${json.skippedCount}`,
      });
      await refreshItems();
      setSubTab('menu');
    } catch (err: any) {
      if (!err?.message?.includes('cancel')) {
        showToast({ type: 'error', title: 'Error', body: err.message });
      }
    } finally {
      setIsBusy(false);
    }
  };

  const isCategoryOpen = (cat: string) =>
    searchQuery.trim().length > 0 || menuFilter !== 'All' || expandedCategories.has(cat);

  return (
    <View style={styles.root}>
      {/* Upload overlay */}
      {uploadProgress.active && (
        <View style={styles.uploadOverlay}>
          <View style={styles.uploadBox}>
            <Text style={styles.uploadTitle}>Uploading Photo...</Text>
            <View style={styles.uploadBar}>
              <View style={[styles.uploadBarFill, { width: `${Math.round(uploadProgress.pct * 100)}%` }]} />
            </View>
            <Text style={styles.uploadPct}>{Math.round(uploadProgress.pct * 100)}%</Text>
          </View>
        </View>
      )}

      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* ── Dark Overview Hero Card ─────────────────────────────────── */}
        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroTag}>MENU CATALOG</Text>
              <Text style={styles.heroTitle}>{restaurant?.name || 'Kitchen Menu'}</Text>
            </View>
            <TouchableOpacity
              style={styles.heroAddBtn}
              onPress={() => setSubTab('add')}
              activeOpacity={0.85}
            >
              <Text style={styles.heroAddBtnText}>+ Add Dish</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.heroStatsRow}>
            <View style={styles.heroStat}>
              <Text style={styles.heroStatVal}>{myItems.length}</Text>
              <Text style={styles.heroStatLabel}>TOTAL ITEMS</Text>
            </View>
            <View style={styles.heroStatDiv} />
            <View style={styles.heroStat}>
              <Text style={[styles.heroStatVal, { color: '#4ADE80' }]}>{activeCount}</Text>
              <Text style={styles.heroStatLabel}>AVAILABLE</Text>
            </View>
            <View style={styles.heroStatDiv} />
            <View style={styles.heroStat}>
              <Text style={styles.heroStatVal}>{totalCategories}</Text>
              <Text style={styles.heroStatLabel}>CATEGORIES</Text>
            </View>
          </View>
        </View>

        {/* ── Segmented Sub-Tabs ──────────────────────────────────────── */}
        <View style={styles.subTabsBar}>
          {(
            [
              { key: 'menu', label: `Menu (${myItems.length})` },
              { key: 'add', label: 'Add Item' },
              { key: 'bulk', label: 'Bulk Import' },
            ] as { key: SubTab; label: string }[]
          ).map(t => {
            const active = subTab === t.key;
            return (
              <TouchableOpacity
                key={t.key}
                style={[styles.subTabBtn, active && styles.subTabBtnActive]}
                onPress={() => setSubTab(t.key)}
                activeOpacity={0.85}
              >
                <Text style={[styles.subTabText, active && styles.subTabTextActive]}>{t.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* ── SUB-TAB 1: MENU BROWSER ────────────────────────────────── */}
        {subTab === 'menu' && (
          <>
            <View style={styles.searchCard}>
              <SearchIcon size={17} color={theme.colors.brandPrimary} />
              <TextInput
                style={styles.searchInput}
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search dishes or categories..."
                placeholderTextColor={theme.colors.ink400}
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity onPress={() => setSearchQuery('')}>
                  <Text style={styles.clearSearchText}>✕</Text>
                </TouchableOpacity>
              )}
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterChipsRow}
            >
              {(['All', 'Available', 'Hidden', 'Veg'] as MenuFilter[]).map(f => {
                const active = menuFilter === f;
                return (
                  <TouchableOpacity
                    key={f}
                    style={[styles.filterChip, active && styles.filterChipActive]}
                    onPress={() => setMenuFilter(f)}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                      {f}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {groupedItems.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>No dishes found</Text>
                <Text style={styles.emptySub}>
                  {myItems.length === 0
                    ? 'Add your first dish or import your menu using Excel.'
                    : 'Try clearing your search or filter selection.'}
                </Text>
              </View>
            ) : (
              groupedItems.map(([cat, items]) => {
                const open = isCategoryOpen(cat);
                return (
                  <View key={cat} style={styles.categoryBlock}>
                    <Pressable style={styles.categoryHeader} onPress={() => toggleCategory(cat)}>
                      <View style={styles.categoryLeft}>
                        <Text style={styles.categoryTitle}>{cat}</Text>
                        <View style={styles.catCountPill}>
                          <Text style={styles.catCountText}>{items.length}</Text>
                        </View>
                      </View>
                      <Text style={styles.categoryChevron}>{open ? '▴' : '▾'}</Text>
                    </Pressable>

                    {open &&
                      items.map((item: any) => (
                        <View key={item._id} style={styles.itemCard}>
                          {editingItemId === item._id ? (
                            <View style={styles.editForm}>
                              <View style={styles.editTopRow}>
                                {item.images?.length > 0 ? (
                                  <Image source={{ uri: item.images[0] }} style={styles.editThumb} />
                                ) : (
                                  <View style={styles.editThumbFallback}>
                                    <Text style={styles.thumbLetter}>
                                      {(item.name || 'D')[0].toUpperCase()}
                                    </Text>
                                  </View>
                                )}
                                <TouchableOpacity
                                  style={styles.photoUploadPill}
                                  onPress={() => handleUploadItemPhoto(item._id)}
                                  activeOpacity={0.8}
                                >
                                  <Text style={styles.photoUploadText}>Change Photo</Text>
                                </TouchableOpacity>
                              </View>

                              <ItemFormFields
                                form={editForm}
                                onChange={setEditForm}
                                isEdit
                                myItems={myItems}
                                onOpenPicker={(mode, vi) => openPicker( 'edit', mode, vi)}
                              />

                              <View style={styles.editActions}>
                                <TouchableOpacity
                                  style={[styles.saveItemBtn, isUpdatingItem && { opacity: 0.7 }]}
                                  onPress={() => handleUpdateItem(item._id)}
                                  disabled={isUpdatingItem}
                                  activeOpacity={0.85}
                                >
                                  {isUpdatingItem ? (
                                    <ActivityIndicator color="#FFFFFF" size="small" />
                                  ) : (
                                    <Text style={styles.saveItemBtnText}>Save Changes</Text>
                                  )}
                                </TouchableOpacity>
                                <TouchableOpacity
                                  style={styles.cancelItemBtn}
                                  onPress={() => setEditingItemId(null)}
                                  activeOpacity={0.8}
                                >
                                  <Text style={styles.cancelItemBtnText}>Cancel</Text>
                                </TouchableOpacity>
                              </View>
                            </View>
                          ) : (
                            <Pressable
                              onPress={() => {
                                setEditingItemId(item._id);
                                setEditForm(itemToForm(item));
                              }}
                              style={styles.itemRow}
                            >
                              <View style={styles.thumbWrap}>
                                {item.images?.length > 0 ? (
                                  <Image source={{ uri: item.images[0] }} style={styles.itemThumb} />
                                ) : (
                                  <Text style={styles.thumbLetter}>
                                    {(item.name || 'D')[0].toUpperCase()}
                                  </Text>
                                )}
                              </View>

                              <View style={{ flex: 1 }}>
                                <View style={styles.itemNameRow}>
                                  <View
                                    style={[
                                      styles.vegBox,
                                      { borderColor: item.isVeg ? '#16A34A' : theme.colors.brandPrimary },
                                    ]}
                                  >
                                    <View
                                      style={[
                                        styles.vegDot,
                                        { backgroundColor: item.isVeg ? '#16A34A' : theme.colors.brandPrimary },
                                      ]}
                                    />
                                  </View>
                                  <Text style={styles.itemName} numberOfLines={1}>
                                    {item.name}
                                  </Text>
                                </View>

                                <View style={styles.itemMetaRow}>
                                  <Text style={styles.itemPrice}>
                                    {item.hasVariants ? 'Variants' : `₹${item.price}`}
                                  </Text>
                                  {!item.hasVariants &&
                                    item.originalPrice != null &&
                                    item.originalPrice > item.price && (
                                      <Text style={styles.itemMrp}>₹{item.originalPrice}</Text>
                                    )}
                                  {(item.prepTimeMinutes || item.preparationTime) ? (
                                    <Text style={styles.itemPrep}>
                                      • {item.prepTimeMinutes || item.preparationTime}m
                                    </Text>
                                  ) : null}
                                </View>

                                <View style={styles.badgesRow}>
                                  {item.isAvailable === false && (
                                    <View style={styles.hiddenBadge}>
                                      <Text style={styles.hiddenBadgeText}>HIDDEN</Text>
                                    </View>
                                  )}
                                  {item.isBestSeller && (
                                    <View style={styles.darkTagBadge}>
                                      <Text style={styles.darkTagBadgeText}>BEST SELLER</Text>
                                    </View>
                                  )}
                                  {item.isCombo && (
                                    <View style={styles.darkTagBadge}>
                                      <Text style={styles.darkTagBadgeText}>COMBO</Text>
                                    </View>
                                  )}
                                  {item.freebie?.name && (
                                    <View style={styles.hiddenBadge}>
                                      <Text style={styles.hiddenBadgeText}>FREEBIE</Text>
                                    </View>
                                  )}
                                </View>
                              </View>

                              <View style={styles.editBadge}>
                                <Text style={styles.editBadgeText}>Edit</Text>
                              </View>
                            </Pressable>
                          )}
                        </View>
                      ))}
                  </View>
                );
              })
            )}
          </>
        )}

        {/* ── SUB-TAB 2: ADD NEW ITEM ────────────────────────────────── */}
        {subTab === 'add' && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Add New Dish</Text>
            <ItemFormFields
              form={addForm}
              onChange={setAddForm}
              isEdit={false}
              myItems={myItems}
              onOpenPicker={(mode, vi) => openPicker('add', mode, vi)}
            />

            <TouchableOpacity
              style={[styles.primaryBtn, isCreatingItem && { opacity: 0.7 }]}
              onPress={handleCreateItem}
              disabled={isCreatingItem}
              activeOpacity={0.85}
            >
              {isCreatingItem ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryBtnText}>Add to Menu</Text>
              )}
            </TouchableOpacity>
          </View>
        )}

        {/* ── SUB-TAB 3: BULK IMPORT ─────────────────────────────────── */}
        {subTab === 'bulk' && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Bulk Import (.xlsx)</Text>
            <Text style={styles.bulkDesc}>
              1. Download the Excel template, fill in your menu items, and upload the `.xlsx` file to import in bulk.
            </Text>

            <View style={{ marginTop: 16, gap: 10 }}>
              <TouchableOpacity
                style={styles.darkBtn}
                onPress={handleDownloadTemplate}
                disabled={downloadingTemplate}
                activeOpacity={0.85}
              >
                {downloadingTemplate ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.darkBtnText}>Download Excel Template</Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={handleBulkUpload}
                disabled={isBusy}
                activeOpacity={0.85}
              >
                {isBusy ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>Select Excel File (.xlsx)</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        )}
      </ScrollView>

      {/* ── Indirect Menu Item Picker Modal ──────────────────────────── */}
      <Modal
        visible={pickerConfig !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setPickerConfig(null)}
      >
        <View style={styles.pickerOverlay}>
          <View style={styles.pickerSheet}>
            <View style={styles.pickerHeader}>
              <Text style={styles.pickerTitle}>
                {pickerConfig?.mode === 'combo-multi'
                  ? 'Select Combo Items'
                  : 'Pick Freebie Item'}
              </Text>
              <TouchableOpacity onPress={() => setPickerConfig(null)} style={styles.pickerCloseBtn}>
                <Text style={styles.pickerCloseText}>✕</Text>
              </TouchableOpacity>
            </View>

            <View style={[styles.searchCard, { marginBottom: 10 }]}>
              <SearchIcon size={16} color={theme.colors.brandPrimary} />
              <TextInput
                style={styles.searchInput}
                value={pickerSearch}
                onChangeText={setPickerSearch}
                placeholder="Search menu items..."
                placeholderTextColor={theme.colors.ink400}
              />
            </View>

            <FlatList
              data={pickerFilteredDishes}
              keyExtractor={d => String(d._id)}
              style={{ maxHeight: 340 }}
              showsVerticalScrollIndicator={false}
              ListEmptyComponent={
                <Text style={[styles.emptySub, { paddingVertical: 24 }]}>
                  No matching items in your menu.
                </Text>
              }
              renderItem={({ item: dish }) => {
                const isSelected = pickerSelectedIds.has(String(dish._id));
                return (
                  <TouchableOpacity
                    style={[styles.pickerRow, isSelected && styles.pickerRowActive]}
                    onPress={() => handlePickerDishPress(dish)}
                    activeOpacity={0.8}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.pickerDishName} numberOfLines={1}>
                        {dish.name}
                      </Text>
                      <Text style={styles.pickerDishSub} numberOfLines={1}>
                        {dish.category} ·{' '}
                        {dish.hasVariants && dish.variants?.length
                          ? `Sizes: ${dish.variants.map((v: any) => v.name).join(', ')}`
                          : `₹${dish.price}`}
                      </Text>
                    </View>
                    {pickerConfig?.mode === 'combo-multi' ? (
                      <View style={[styles.pickerCheck, isSelected && styles.pickerCheckActive]}>
                        <Text style={{ color: '#FFF', fontSize: 12, fontWeight: '900' }}>
                          {isSelected ? '✓' : ''}
                        </Text>
                      </View>
                    ) : (
                      <Text style={styles.pickerSelectText}>Select ›</Text>
                    )}
                  </TouchableOpacity>
                );
              }}
            />

            {pickerConfig?.mode === 'combo-multi' && (
              <TouchableOpacity
                style={[styles.primaryBtn, { marginTop: 12 }]}
                onPress={handleConfirmComboMulti}
                activeOpacity={0.85}
              >
                <Text style={styles.primaryBtnText}>
                  Add Selected ({pickerSelectedIds.size})
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.brandCanvasDark },
  scroll: { padding: 16, paddingBottom: 32 },

  // Hero Card
  heroCard: {
    backgroundColor: theme.colors.dark,
    borderRadius: 20,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: 'rgba(225,29,72,0.28)',
    ...theme.shadow.card,
  },
  heroTopRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 },
  heroTag: {
    fontSize: 9.5,
    fontWeight: '900',
    color: theme.colors.brandRedLight,
    letterSpacing: 0.7,
  },
  heroTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '900', marginTop: 2 },
  heroAddBtn: {
    backgroundColor: theme.colors.brandPrimary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  heroAddBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  heroStatsRow: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 14,
    paddingVertical: 10,
    alignItems: 'center',
  },
  heroStat: { flex: 1, alignItems: 'center' },
  heroStatVal: { color: '#FFFFFF', fontSize: 17, fontWeight: '900' },
  heroStatLabel: { color: '#A1A1AA', fontSize: 9, fontWeight: '800', marginTop: 2, letterSpacing: 0.5 },
  heroStatDiv: { width: 1, height: 24, backgroundColor: 'rgba(255,255,255,0.12)' },

  // Sub-tabs
  subTabsBar: {
    flexDirection: 'row',
    backgroundColor: theme.colors.lineLight,
    borderRadius: 14,
    padding: 4,
    gap: 4,
    marginBottom: 14,
  },
  subTabBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  subTabBtnActive: { backgroundColor: theme.colors.dark },
  subTabText: { fontSize: 12.5, fontWeight: '700', color: theme.colors.ink500 },
  subTabTextActive: { color: '#FFFFFF', fontWeight: '800' },

  // Search & Filters
  searchCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.white,
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 46,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    gap: 10,
    marginBottom: 10,
  },
  searchInput: { flex: 1, fontSize: 14, fontWeight: '600', color: theme.colors.ink900 },
  clearSearchText: { fontSize: 14, fontWeight: '800', color: theme.colors.ink400, padding: 4 },
  filterChipsRow: { gap: 8, paddingBottom: 12 },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.line,
  },
  filterChipActive: {
    backgroundColor: theme.colors.brandPrimary,
    borderColor: theme.colors.brandPrimary,
  },
  filterChipText: { fontSize: 12, fontWeight: '700', color: theme.colors.ink500 },
  filterChipTextActive: { color: '#FFFFFF' },

  // Categories & Item Cards
  categoryBlock: { marginBottom: 10 },
  categoryHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 6,
  },
  categoryLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  categoryTitle: { color: theme.colors.ink900, fontSize: 14.5, fontWeight: '900' },
  catCountPill: {
    backgroundColor: theme.colors.brandPrimary,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  catCountText: { color: '#FFFFFF', fontSize: 10.5, fontWeight: '900' },
  categoryChevron: { color: theme.colors.brandPrimary, fontSize: 13, fontWeight: '900' },

  itemCard: {
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    marginBottom: 8,
    ...theme.shadow.card,
  },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumbWrap: {
    width: 52,
    height: 52,
    borderRadius: 12,
    backgroundColor: theme.colors.brandPrimarySoft,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  itemThumb: { width: '100%', height: '100%' },
  thumbLetter: { fontSize: 20, fontWeight: '900', color: theme.colors.brandPrimary },
  itemNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  vegBox: {
    width: 14,
    height: 14,
    borderRadius: 3,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  vegDot: { width: 6, height: 6, borderRadius: 3 },
  itemName: { color: theme.colors.ink900, fontSize: 14.5, fontWeight: '800', flex: 1 },
  itemMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 },
  itemPrice: { color: theme.colors.ink900, fontSize: 13, fontWeight: '800' },
  itemMrp: {
    color: theme.colors.ink400,
    fontSize: 11.5,
    fontWeight: '600',
    textDecorationLine: 'line-through',
  },
  itemPrep: { color: theme.colors.ink500, fontSize: 11.5, fontWeight: '600' },
  badgesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 5 },
  hiddenBadge: {
    backgroundColor: theme.colors.brandPrimarySoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  hiddenBadgeText: { fontSize: 9.5, fontWeight: '900', color: theme.colors.brandPrimary },
  darkTagBadge: {
    backgroundColor: theme.colors.dark,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  darkTagBadgeText: { fontSize: 9.5, fontWeight: '900', color: '#FFFFFF' },
  editBadge: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  editBadgeText: { fontSize: 11.5, fontWeight: '800', color: theme.colors.brandPrimary },

  // Edit Form
  editForm: { gap: 4 },
  editTopRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 },
  editThumb: { width: 56, height: 56, borderRadius: 12 },
  editThumbFallback: {
    width: 56,
    height: 56,
    borderRadius: 12,
    backgroundColor: theme.colors.brandPrimarySoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  photoUploadPill: {
    backgroundColor: theme.colors.dark,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  photoUploadText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  editActions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  saveItemBtn: {
    flex: 1,
    backgroundColor: theme.colors.brandPrimary,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  saveItemBtnText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '900' },
  cancelItemBtn: {
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: theme.colors.lineLight,
    alignItems: 'center',
  },
  cancelItemBtnText: { color: theme.colors.ink700, fontSize: 13.5, fontWeight: '800' },

  // Form & Bulk Cards
  card: {
    backgroundColor: theme.colors.white,
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    ...theme.shadow.card,
  },
  cardTitle: { color: theme.colors.ink900, fontSize: 17, fontWeight: '900', marginBottom: 6 },
  bulkDesc: { color: theme.colors.ink500, fontSize: 13.5, lineHeight: 20 },
  label: { color: theme.colors.ink700, fontSize: 12, fontWeight: '700', marginBottom: 4, marginTop: 10 },
  subTitle: { color: theme.colors.ink900, fontSize: 13.5, fontWeight: '900', marginBottom: 8, marginTop: 10 },
  twoColRow: { flexDirection: 'row', gap: 10 },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.line,
    borderRadius: 12,
    padding: 10,
    backgroundColor: theme.colors.brandCanvasDark,
    color: theme.colors.ink900,
    fontSize: 13.5,
    fontWeight: '600',
  },
  dietRow: { flexDirection: 'row', gap: 10, marginTop: 2, marginBottom: 4 },
  dietBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.line,
    backgroundColor: theme.colors.brandCanvasDark,
    alignItems: 'center',
  },
  dietBtnVegActive: { borderColor: '#16A34A', backgroundColor: '#DCFCE7' },
  dietBtnNonVegActive: {
    borderColor: theme.colors.brandPrimary,
    backgroundColor: theme.colors.brandPrimarySoft,
  },
  dietText: { fontSize: 13.5, fontWeight: '800', color: theme.colors.ink500 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: 5,
    paddingVertical: 3,
  },
  switchLabel: { color: theme.colors.ink900, fontSize: 13.5, fontWeight: '700', flex: 1 },

  variantBox: {
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    borderRadius: 12,
    padding: 8,
    marginBottom: 8,
  },
  variantRow: { flexDirection: 'row', gap: 6, marginBottom: 6, alignItems: 'center' },
  variantExtrasRow: { flexDirection: 'row', gap: 12, alignItems: 'center', flexWrap: 'wrap' },
  variantFreebieBox: {
    marginTop: 6,
    backgroundColor: theme.colors.brandCanvasDark,
    borderRadius: 10,
    padding: 8,
    gap: 6,
  },
  freebieTopRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  pickMenuPill: {
    alignSelf: 'flex-start',
    backgroundColor: theme.colors.dark,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  pickMenuPillText: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '800' },
  pickMenuMultiBtn: {
    backgroundColor: theme.colors.dark,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  pickMenuMultiBtnText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' },
  comboRowCard: {
    backgroundColor: theme.colors.white,
    borderRadius: 10,
    padding: 8,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
  },
  comboVarChip: {
    backgroundColor: theme.colors.lineLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  comboVarChipActive: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandPrimary,
  },
  comboVarChipText: { fontSize: 11, fontWeight: '700', color: theme.colors.ink500 },
  comboVarChipTextActive: { color: theme.colors.brandPrimary, fontWeight: '800' },

  defaultBtn: {
    width: 34,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.brandCanvasDark,
  },
  defaultBtnActive: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderColor: theme.colors.brandPrimary,
  },
  defaultBtnText: { fontSize: 15, color: theme.colors.ink400 },
  removeBtn: {
    width: 34,
    height: 40,
    borderRadius: 10,
    backgroundColor: theme.colors.brandPrimarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeBtnText: { fontSize: 13, color: theme.colors.brandPrimary, fontWeight: '800' },
  miniAddBtn: { alignSelf: 'flex-start', paddingVertical: 4, paddingHorizontal: 6 },
  miniAddBtnText: { fontSize: 11.5, fontWeight: '800', color: theme.colors.brandPrimary },
  addRowBtn: {
    alignSelf: 'flex-start',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    marginTop: 4,
  },
  addRowBtnText: { color: theme.colors.brandPrimary, fontSize: 12, fontWeight: '800' },
  subCard: {
    backgroundColor: theme.colors.brandCanvasDark,
    borderRadius: 12,
    padding: 10,
    gap: 8,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    marginBottom: 6,
  },

  primaryBtn: {
    marginTop: 14,
    backgroundColor: theme.colors.brandPrimary,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    ...theme.shadow.heavy,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
  darkBtn: {
    backgroundColor: theme.colors.dark,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  darkBtnText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '800' },

  emptyCard: {
    backgroundColor: theme.colors.white,
    borderRadius: 18,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
  },
  emptyTitle: { fontSize: 16, fontWeight: '900', color: theme.colors.ink900 },
  emptySub: { fontSize: 13, color: theme.colors.ink500, textAlign: 'center', marginTop: 4 },

  uploadOverlay: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 9999,
  },
  uploadBox: { backgroundColor: '#FFF', padding: 24, borderRadius: 18, width: '76%', alignItems: 'center' },
  uploadTitle: { fontWeight: '900', marginBottom: 12, color: theme.colors.ink900, fontSize: 16 },
  uploadBar: { height: 8, width: '100%', backgroundColor: theme.colors.lineLight, borderRadius: 4, overflow: 'hidden' },
  uploadBarFill: { height: '100%', backgroundColor: theme.colors.brandPrimary, borderRadius: 4 },
  uploadPct: { marginTop: 12, fontSize: 13, color: theme.colors.ink500, fontWeight: '800' },

  // Indirect Picker Modal
  pickerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  pickerSheet: {
    backgroundColor: theme.colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 18,
    paddingBottom: 28,
    maxHeight: '80%',
  },
  pickerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  pickerTitle: { fontSize: 17, fontWeight: '900', color: theme.colors.ink900 },
  pickerCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: theme.colors.lineLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pickerCloseText: { fontSize: 14, fontWeight: '800', color: theme.colors.ink700 },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    marginBottom: 8,
    gap: 10,
  },
  pickerRowActive: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderColor: theme.colors.brandRedBorder,
  },
  pickerDishName: { fontSize: 14, fontWeight: '800', color: theme.colors.ink900 },
  pickerDishSub: { fontSize: 11.5, color: theme.colors.ink500, marginTop: 1 },
  pickerCheck: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: theme.colors.line,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pickerCheckActive: {
    backgroundColor: theme.colors.brandPrimary,
    borderColor: theme.colors.brandPrimary,
  },
  pickerSelectText: { fontSize: 12.5, fontWeight: '800', color: theme.colors.brandPrimary },
});
