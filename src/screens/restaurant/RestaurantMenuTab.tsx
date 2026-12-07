/**
 * RestaurantMenuTab.tsx — Modern Light Red & Light Black restaurant menu manager
 */
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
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
import { pick } from '@react-native-documents/picker';
import Share from 'react-native-share';
import * as xlsx from 'xlsx';

import { appConfig } from '../../config/appConfig';
import { getFreshFirebaseIdToken } from '../../services/firebaseAuth';
import { SearchIcon } from '../../components/SvgIcons';
import { theme } from '../../theme/tokens';

type Variant = { name: string; price: string; isDefault: boolean };
type Addon = { name: string; price: string };
type SubTab = 'menu' | 'add' | 'bulk';
type MenuFilter = 'All' | 'Available' | 'Hidden' | 'Veg';

type Props = {
  restaurant: any;
  myItems: any[];
  setMyItems: (items: any[]) => void;
  apiFetch: (path: string, opts?: any) => Promise<any>;
};

export function RestaurantMenuTab({ restaurant, myItems, setMyItems, apiFetch }: Props) {
  const { showToast } = useToast();
  const [subTab, setSubTab] = useState<SubTab>('menu');
  const [searchQuery, setSearchQuery] = useState('');
  const [menuFilter, setMenuFilter] = useState<MenuFilter>('All');

  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set());
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editItemName, setEditItemName] = useState('');
  const [editItemPrice, setEditItemPrice] = useState('');
  const [editItemDesc, setEditItemDesc] = useState('');
  const [editItemCategory, setEditItemCategory] = useState('');
  const [editItemAvailable, setEditItemAvailable] = useState(true);
  const [editItemHasVariants, setEditItemHasVariants] = useState(false);
  const [editItemVariants, setEditItemVariants] = useState<Variant[]>([]);
  const [editItemAddons, setEditItemAddons] = useState<Addon[]>([]);

  const [itemName, setItemName] = useState('');
  const [itemPrice, setItemPrice] = useState('');
  const [itemCategory, setItemCategory] = useState('');
  const [itemDesc, setItemDesc] = useState('');
  const [itemIsVeg, setItemIsVeg] = useState(true);
  const [itemHasVariants, setItemHasVariants] = useState(false);
  const [itemVariants, setItemVariants] = useState<Variant[]>([{ name: '', price: '', isDefault: true }]);
  const [itemAddons, setItemAddons] = useState<Addon[]>([]);
  const [isCreatingItem, setIsCreatingItem] = useState(false);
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

  const toggleCategory = (cat: string) => {
    setExpandedCategories(prev => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  };

  const refreshItems = async () => {
    try {
      const json = await apiFetch('/api/items/my-items');
      setMyItems(json.items || []);
    } catch {}
  };

  const handleCreateItem = async () => {
    if (!itemName.trim() || !itemCategory.trim()) {
      showToast({ type: 'error', title: 'Missing Fields', body: 'Please fill Name and Category.' });
      return;
    }
    if (!itemHasVariants && !itemPrice.trim()) {
      showToast({ type: 'error', title: 'Missing Fields', body: 'Please fill Price or add variants.' });
      return;
    }
    try {
      setIsCreatingItem(true);
      const body: any = {
        restaurantId: restaurant._id,
        name: itemName.trim(),
        price: itemHasVariants ? 0 : parseInt(itemPrice, 10),
        category: itemCategory.trim(),
        description: itemDesc.trim(),
        isVeg: itemIsVeg,
        prepTimeMinutes: 15,
        hasVariants: itemHasVariants,
      };
      if (itemHasVariants) {
        body.variants = itemVariants
          .filter(v => v.name && v.price)
          .map(v => ({ name: v.name.trim(), price: parseInt(v.price, 10), isDefault: v.isDefault }));
      }
      if (itemAddons.length > 0) {
        body.globalAddOns = itemAddons
          .filter(a => a.name && a.price)
          .map(a => ({ name: a.name.trim(), price: parseInt(a.price, 10) }));
      }
      await apiFetch('/api/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      showToast({ type: 'success', title: 'Added', body: `"${itemName}" is now on your menu!` });
      setItemName('');
      setItemPrice('');
      setItemCategory('');
      setItemDesc('');
      setItemHasVariants(false);
      setItemVariants([{ name: '', price: '', isDefault: true }]);
      setItemAddons([]);
      await refreshItems();
      setSubTab('menu');
    } catch (err: any) {
      showToast({ type: 'error', title: 'Error', body: err.message });
    } finally {
      setIsCreatingItem(false);
    }
  };

  const handleUpdateItem = async (itemId: string) => {
    try {
      const body: any = {
        name: editItemName.trim(),
        price: editItemHasVariants ? 0 : parseInt(editItemPrice || '0', 10),
        description: editItemDesc.trim(),
        category: editItemCategory.trim(),
        isAvailable: editItemAvailable,
        hasVariants: editItemHasVariants,
      };
      if (editItemHasVariants) {
        body.variants = editItemVariants
          .filter(v => v.name && v.price)
          .map(v => ({ name: v.name.trim(), price: parseInt(v.price, 10), isDefault: v.isDefault }));
      }
      body.globalAddOns = editItemAddons
        .filter(a => a.name && a.price)
        .map(a => ({ name: a.name.trim(), price: parseInt(a.price, 10) }));
      await apiFetch(`/api/items/${itemId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      showToast({ type: 'success', title: 'Updated', body: 'Item updated!' });
      setEditingItemId(null);
      await refreshItems();
    } catch (err: any) {
      showToast({ type: 'error', title: 'Error', body: err.message });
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

      await Share.open({
        url: `file://${res.path()}`,
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        filename: 'townpulse_menu_template.xlsx',
        title: 'Save Menu Template',
      });
    } catch (err: any) {
      if (
        !err?.message?.toLowerCase().includes('cancel') &&
        !err?.message?.includes('User did not share')
      ) {
        showToast({
          type: 'error',
          title: 'Template Error',
          body: err.message || 'Could not download template.',
        });
      }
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

  // Variant & Add-on helpers
  const addVariant = () => setItemVariants(v => [...v, { name: '', price: '', isDefault: false }]);
  const removeVariant = (i: number) => setItemVariants(v => v.filter((_, idx) => idx !== i));
  const updateVariant = (i: number, field: keyof Variant, val: any) =>
    setItemVariants(v =>
      v.map((item, idx) => {
        if (idx !== i) return field === 'isDefault' && val ? { ...item, isDefault: false } : item;
        return { ...item, [field]: val };
      }),
    );
  const addAddon = () => setItemAddons(a => [...a, { name: '', price: '' }]);
  const removeAddon = (i: number) => setItemAddons(a => a.filter((_, idx) => idx !== i));
  const updateAddon = (i: number, field: keyof Addon, val: string) =>
    setItemAddons(a => a.map((item, idx) => (idx === i ? { ...item, [field]: val } : item)));

  const editAddVariant = () => setEditItemVariants(v => [...v, { name: '', price: '', isDefault: false }]);
  const editRemoveVariant = (i: number) => setEditItemVariants(v => v.filter((_, idx) => idx !== i));
  const editUpdateVariant = (i: number, field: keyof Variant, val: any) =>
    setEditItemVariants(v =>
      v.map((item, idx) => {
        if (idx !== i) return field === 'isDefault' && val ? { ...item, isDefault: false } : item;
        return { ...item, [field]: val };
      }),
    );
  const editAddAddon = () => setEditItemAddons(a => [...a, { name: '', price: '' }]);
  const editRemoveAddon = (i: number) => setEditItemAddons(a => a.filter((_, idx) => idx !== i));
  const editUpdateAddon = (i: number, field: keyof Addon, val: string) =>
    setEditItemAddons(a => a.map((item, idx) => (idx === i ? { ...item, [field]: val } : item)));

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
            {/* Search & Filters */}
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

                              <Text style={styles.label}>Dish Name</Text>
                              <TextInput
                                style={styles.input}
                                value={editItemName}
                                onChangeText={setEditItemName}
                              />

                              <Text style={styles.label}>Description</Text>
                              <TextInput
                                style={[styles.input, { minHeight: 64, textAlignVertical: 'top' }]}
                                value={editItemDesc}
                                onChangeText={setEditItemDesc}
                                multiline
                              />

                              <Text style={styles.label}>Category</Text>
                              <TextInput
                                style={styles.input}
                                value={editItemCategory}
                                onChangeText={setEditItemCategory}
                              />

                              <View style={styles.switchRow}>
                                <Text style={styles.switchLabel}>Available for ordering</Text>
                                <Switch
                                  value={editItemAvailable}
                                  onValueChange={setEditItemAvailable}
                                  trackColor={{ false: theme.colors.brandPrimarySoft, true: '#BBF7D0' }}
                                  thumbColor={editItemAvailable ? '#16A34A' : theme.colors.brandPrimary}
                                />
                              </View>

                              <View style={styles.switchRow}>
                                <Text style={styles.switchLabel}>Has Variants / Sizes</Text>
                                <Switch
                                  value={editItemHasVariants}
                                  onValueChange={setEditItemHasVariants}
                                  trackColor={{ false: theme.colors.line, true: theme.colors.brandRedBorder }}
                                  thumbColor={editItemHasVariants ? theme.colors.brandPrimary : theme.colors.ink400}
                                />
                              </View>

                              {!editItemHasVariants ? (
                                <>
                                  <Text style={styles.label}>Price (₹)</Text>
                                  <TextInput
                                    style={styles.input}
                                    value={editItemPrice}
                                    onChangeText={setEditItemPrice}
                                    keyboardType="numeric"
                                  />
                                </>
                              ) : (
                                <View style={{ marginTop: 4 }}>
                                  <Text style={styles.subTitle}>Variants</Text>
                                  {editItemVariants.map((v, vi) => (
                                    <View key={vi} style={styles.variantRow}>
                                      <TextInput
                                        style={[styles.input, { flex: 2 }]}
                                        value={v.name}
                                        onChangeText={val => editUpdateVariant(vi, 'name', val)}
                                        placeholder="Size"
                                        placeholderTextColor={theme.colors.ink400}
                                      />
                                      <TextInput
                                        style={[styles.input, { flex: 1 }]}
                                        value={v.price}
                                        onChangeText={val => editUpdateVariant(vi, 'price', val)}
                                        placeholder="₹"
                                        placeholderTextColor={theme.colors.ink400}
                                        keyboardType="numeric"
                                      />
                                      <Pressable
                                        onPress={() => editUpdateVariant(vi, 'isDefault', true)}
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
                                      {editItemVariants.length > 1 && (
                                        <Pressable
                                          onPress={() => editRemoveVariant(vi)}
                                          style={styles.removeBtn}
                                        >
                                          <Text style={styles.removeBtnText}>✕</Text>
                                        </Pressable>
                                      )}
                                    </View>
                                  ))}
                                  <Pressable onPress={editAddVariant} style={styles.addRowBtn}>
                                    <Text style={styles.addRowBtnText}>+ Add Variant</Text>
                                  </Pressable>
                                </View>
                              )}

                              <View style={{ marginTop: 4 }}>
                                <Text style={styles.subTitle}>Add-ons</Text>
                                {editItemAddons.map((a, ai) => (
                                  <View key={ai} style={styles.variantRow}>
                                    <TextInput
                                      style={[styles.input, { flex: 2 }]}
                                      value={a.name}
                                      onChangeText={val => editUpdateAddon(ai, 'name', val)}
                                      placeholder="Add-on"
                                      placeholderTextColor={theme.colors.ink400}
                                    />
                                    <TextInput
                                      style={[styles.input, { flex: 1 }]}
                                      value={a.price}
                                      onChangeText={val => editUpdateAddon(ai, 'price', val)}
                                      placeholder="₹"
                                      placeholderTextColor={theme.colors.ink400}
                                      keyboardType="numeric"
                                    />
                                    <Pressable
                                      onPress={() => editRemoveAddon(ai)}
                                      style={styles.removeBtn}
                                    >
                                      <Text style={styles.removeBtnText}>✕</Text>
                                    </Pressable>
                                  </View>
                                ))}
                                <Pressable onPress={editAddAddon} style={styles.addRowBtn}>
                                  <Text style={styles.addRowBtnText}>+ Add Add-on</Text>
                                </Pressable>
                              </View>

                              <View style={styles.editActions}>
                                <TouchableOpacity
                                  style={styles.saveItemBtn}
                                  onPress={() => handleUpdateItem(item._id)}
                                  activeOpacity={0.85}
                                >
                                  <Text style={styles.saveItemBtnText}>Save Changes</Text>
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
                                setEditItemName(item.name);
                                setEditItemPrice(String(item.price));
                                setEditItemDesc(item.description || '');
                                setEditItemCategory(item.category || '');
                                setEditItemAvailable(item.isAvailable !== false);
                                setEditItemHasVariants(item.hasVariants || false);
                                setEditItemVariants(
                                  (item.variants || []).map((v: any) => ({
                                    name: v.name,
                                    price: String(v.price),
                                    isDefault: v.isDefault || false,
                                  })),
                                );
                                setEditItemAddons(
                                  (item.globalAddOns || []).map((a: any) => ({
                                    name: a.name,
                                    price: String(a.price),
                                  })),
                                );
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
                                    ₹{item.price}
                                    {item.hasVariants ? ' (variants)' : ''}
                                  </Text>
                                  {item.isAvailable === false && (
                                    <View style={styles.hiddenBadge}>
                                      <Text style={styles.hiddenBadgeText}>HIDDEN</Text>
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

            <Text style={styles.label}>Dish Name *</Text>
            <TextInput
              style={styles.input}
              value={itemName}
              onChangeText={setItemName}
              placeholder="e.g. Butter Chicken"
              placeholderTextColor={theme.colors.ink400}
            />

            <Text style={styles.label}>Description</Text>
            <TextInput
              style={[styles.input, { minHeight: 68, textAlignVertical: 'top' }]}
              value={itemDesc}
              onChangeText={setItemDesc}
              placeholder="Describe this dish..."
              placeholderTextColor={theme.colors.ink400}
              multiline
            />

            <Text style={styles.label}>Category *</Text>
            <TextInput
              style={styles.input}
              value={itemCategory}
              onChangeText={setItemCategory}
              placeholder="Main Course"
              placeholderTextColor={theme.colors.ink400}
            />

            <Text style={styles.label}>Dietary Type *</Text>
            <View style={styles.dietRow}>
              <TouchableOpacity
                style={[styles.dietBtn, itemIsVeg && styles.dietBtnVegActive]}
                onPress={() => setItemIsVeg(true)}
                activeOpacity={0.8}
              >
                <Text style={[styles.dietText, itemIsVeg && { color: '#16A34A' }]}>Veg</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.dietBtn, !itemIsVeg && styles.dietBtnNonVegActive]}
                onPress={() => setItemIsVeg(false)}
                activeOpacity={0.8}
              >
                <Text style={[styles.dietText, !itemIsVeg && { color: theme.colors.brandPrimary }]}>
                  Non-Veg
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Has Size / Variants?</Text>
              <Switch
                value={itemHasVariants}
                onValueChange={setItemHasVariants}
                trackColor={{ false: theme.colors.line, true: theme.colors.brandRedBorder }}
                thumbColor={itemHasVariants ? theme.colors.brandPrimary : theme.colors.ink400}
              />
            </View>

            {!itemHasVariants ? (
              <>
                <Text style={styles.label}>Base Price (₹) *</Text>
                <TextInput
                  style={styles.input}
                  value={itemPrice}
                  onChangeText={setItemPrice}
                  placeholder="250"
                  placeholderTextColor={theme.colors.ink400}
                  keyboardType="numeric"
                />
              </>
            ) : (
              <View style={{ marginTop: 4 }}>
                <Text style={styles.subTitle}>Variants / Sizes</Text>
                {itemVariants.map((v, i) => (
                  <View key={i} style={styles.variantRow}>
                    <TextInput
                      style={[styles.input, { flex: 2 }]}
                      value={v.name}
                      onChangeText={val => updateVariant(i, 'name', val)}
                      placeholder="e.g. Small"
                      placeholderTextColor={theme.colors.ink400}
                    />
                    <TextInput
                      style={[styles.input, { flex: 1 }]}
                      value={v.price}
                      onChangeText={val => updateVariant(i, 'price', val)}
                      placeholder="₹"
                      placeholderTextColor={theme.colors.ink400}
                      keyboardType="numeric"
                    />
                    <Pressable
                      onPress={() => updateVariant(i, 'isDefault', true)}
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
                    {itemVariants.length > 1 && (
                      <Pressable onPress={() => removeVariant(i)} style={styles.removeBtn}>
                        <Text style={styles.removeBtnText}>✕</Text>
                      </Pressable>
                    )}
                  </View>
                ))}
                <Pressable onPress={addVariant} style={styles.addRowBtn}>
                  <Text style={styles.addRowBtnText}>+ Add Variant</Text>
                </Pressable>
              </View>
            )}

            <View style={{ marginTop: 4 }}>
              <Text style={styles.subTitle}>Add-ons (optional)</Text>
              {itemAddons.map((a, i) => (
                <View key={i} style={styles.variantRow}>
                  <TextInput
                    style={[styles.input, { flex: 2 }]}
                    value={a.name}
                    onChangeText={val => updateAddon(i, 'name', val)}
                    placeholder="e.g. Extra Cheese"
                    placeholderTextColor={theme.colors.ink400}
                  />
                  <TextInput
                    style={[styles.input, { flex: 1 }]}
                    value={a.price}
                    onChangeText={val => updateAddon(i, 'price', val)}
                    placeholder="₹"
                    placeholderTextColor={theme.colors.ink400}
                    keyboardType="numeric"
                  />
                  <Pressable onPress={() => removeAddon(i)} style={styles.removeBtn}>
                    <Text style={styles.removeBtnText}>✕</Text>
                  </Pressable>
                </View>
              ))}
              <Pressable onPress={addAddon} style={styles.addRowBtn}>
                <Text style={styles.addRowBtnText}>+ Add Add-on</Text>
              </Pressable>
            </View>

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
  itemMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 3 },
  itemPrice: { color: theme.colors.ink500, fontSize: 12.5, fontWeight: '700' },
  hiddenBadge: {
    backgroundColor: theme.colors.brandPrimarySoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  hiddenBadgeText: { fontSize: 9.5, fontWeight: '900', color: theme.colors.brandPrimary },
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
  input: {
    borderWidth: 1,
    borderColor: theme.colors.line,
    borderRadius: 12,
    padding: 12,
    backgroundColor: theme.colors.brandCanvasDark,
    color: theme.colors.ink900,
    fontSize: 14.5,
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
    marginVertical: 6,
    paddingVertical: 4,
  },
  switchLabel: { color: theme.colors.ink900, fontSize: 14, fontWeight: '700', flex: 1 },

  variantRow: { flexDirection: 'row', gap: 6, marginBottom: 6, alignItems: 'center' },
  defaultBtn: {
    width: 38,
    height: 44,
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
  defaultBtnText: { fontSize: 16, color: theme.colors.ink400 },
  removeBtn: {
    width: 38,
    height: 44,
    borderRadius: 10,
    backgroundColor: theme.colors.brandPrimarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeBtnText: { fontSize: 14, color: theme.colors.brandPrimary, fontWeight: '800' },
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
});
