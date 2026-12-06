import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { addAddress, deleteAddress, getAddresses } from '../../services/userApi';
import { fetchLiveLocation, reverseGeocode } from '../../services/locationService';
import { MapAddressPickerModal } from './MapAddressPickerModal';
import { LocationPinIcon, SearchIcon } from '../../components/SvgIcons';
import { useToast } from '../../context/ToastContext';
import { theme } from '../../theme/tokens';

type Props = {
  visible: boolean;
  idToken: string;
  onClose: () => void;
  onSelect: (addressInfo: { name: string; fullAddress: string; lat?: number; lng?: number }) => void;
};

const LABEL_PRESETS = ['Home', 'Work', 'Other'] as const;

export function LocationSelectorModal({ visible, idToken, onClose, onSelect }: Props) {
  const { showToast } = useToast();
  const [addresses, setAddresses] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [showMapPicker, setShowMapPicker] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Add form state
  const [labelPreset, setLabelPreset] = useState<'Home' | 'Work' | 'Other'>('Home');
  const [customLabel, setCustomLabel] = useState('');
  const [newFullAddress, setNewFullAddress] = useState('');
  const [newCoords, setNewCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [coordsSource, setCoordsSource] = useState<'map' | 'live' | null>(null);
  const [fetchingLive, setFetchingLive] = useState(false);
  const [fetchingLiveLoc, setFetchingLiveLoc] = useState(false);

  useEffect(() => {
    if (visible) {
      setSearchQuery('');
      loadAddresses();
    }
  }, [visible]);

  const loadAddresses = async () => {
    setLoading(true);
    try {
      const res = await getAddresses(idToken);
      setAddresses(res.addresses || []);
    } catch (e) {
      console.log('Failed to load addresses', e);
    } finally {
      setLoading(false);
    }
  };

  const showLocationError = async (err: any) => {
    if (Platform.OS === 'android') {
      const { checkLocationServicesEnabled } = require('../../services/locationService');
      const gpsOn = await checkLocationServicesEnabled();
      if (!gpsOn) {
        showToast({
          type: 'warning',
          title: 'Location Disabled',
          body: 'Please turn on your device GPS (Location) to fetch your live location.',
        });
        Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS').catch(() => {});
      } else {
        showToast({
          type: 'error',
          title: 'Location Failed',
          body: 'Could not get your location. Please try again in an open area.',
        });
      }
    } else {
      showToast({
        type: 'error',
        title: 'Location Error',
        body: err.message || 'Failed to get live location. Please enable location services.',
      });
    }
  };

  const handleLiveLocation = async () => {
    setFetchingLive(true);
    try {
      const loc = await fetchLiveLocation();
      onSelect({
        name: 'Current Location',
        fullAddress: loc.address,
        lat: loc.coords.latitude,
        lng: loc.coords.longitude,
      });
    } catch (err: any) {
      showLocationError(err);
    } finally {
      setFetchingLive(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      setDeletingId(id);
      const res = await deleteAddress(idToken, id);
      setAddresses(res.addresses || []);
      showToast({ type: 'success', title: 'Removed', body: 'Saved address deleted.' });
    } catch {
      showToast({ type: 'error', title: 'Error', body: 'Failed to delete address' });
    } finally {
      setDeletingId(null);
    }
  };

  const resolvedLabel =
    labelPreset === 'Other' ? customLabel.trim() || 'Other' : labelPreset;

  const handleSaveNewAddress = async () => {
    if (!newFullAddress.trim() || !newCoords) {
      showToast({
        type: 'error',
        title: 'Incomplete Location',
        body: 'Please enter the address details and mark your pin on the map.',
      });
      return;
    }
    try {
      setSaving(true);
      const res = await addAddress(idToken, {
        name: resolvedLabel,
        fullAddress: newFullAddress.trim(),
        coordinates: newCoords,
      });
      setAddresses(res.addresses || []);
      setShowAddForm(false);
      setLabelPreset('Home');
      setCustomLabel('');
      setNewFullAddress('');
      setNewCoords(null);
      setCoordsSource(null);
      showToast({ type: 'success', title: 'Saved', body: `${resolvedLabel} address added.` });
    } catch {
      showToast({ type: 'error', title: 'Error', body: 'Failed to save address' });
    } finally {
      setSaving(false);
    }
  };

  const handleFillLiveLocation = async () => {
    setFetchingLiveLoc(true);
    try {
      const loc = await fetchLiveLocation();
      setNewFullAddress(loc.address);
      setNewCoords({ lat: loc.coords.latitude, lng: loc.coords.longitude });
      setCoordsSource('live');
    } catch (err: any) {
      showLocationError(err);
    } finally {
      setFetchingLiveLoc(false);
    }
  };

  const filteredAddresses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return addresses;
    return addresses.filter(
      a =>
        (a.name || '').toLowerCase().includes(q) ||
        (a.fullAddress || '').toLowerCase().includes(q),
    );
  }, [addresses, searchQuery]);

  const renderAddForm = () => (
    <ScrollView contentContainerStyle={s.addForm} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <Text style={s.formHeading}>Add New Location</Text>

      <Text style={s.label}>Save As</Text>
      <View style={s.presetRow}>
        {LABEL_PRESETS.map(preset => {
          const active = labelPreset === preset;
          return (
            <TouchableOpacity
              key={preset}
              style={[s.presetChip, active && s.presetChipActive]}
              onPress={() => setLabelPreset(preset)}
              activeOpacity={0.8}
            >
              <Text style={[s.presetChipText, active && s.presetChipTextActive]}>{preset}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {labelPreset === 'Other' && (
        <TextInput
          style={[s.input, { marginBottom: 12 }]}
          value={customLabel}
          onChangeText={setCustomLabel}
          placeholder="Custom label (e.g. Friend's Place)"
          placeholderTextColor={theme.colors.ink400}
        />
      )}

      <View style={s.labelRow}>
        <Text style={s.label}>Address Details</Text>
        <TouchableOpacity onPress={handleFillLiveLocation} disabled={fetchingLiveLoc} style={s.liveFillBtn}>
          <Text style={s.liveFillTxt}>{fetchingLiveLoc ? 'Fetching GPS...' : 'Auto-fill Live GPS'}</Text>
        </TouchableOpacity>
      </View>

      <TextInput
        style={[s.input, { minHeight: 74, textAlignVertical: 'top' }]}
        value={newFullAddress}
        onChangeText={setNewFullAddress}
        placeholder="Flat / House No, Street Name, Landmark, Area..."
        placeholderTextColor={theme.colors.ink400}
        multiline
      />

      <TouchableOpacity
        style={[s.mapBtn, newCoords && s.mapBtnPicked]}
        onPress={() => setShowMapPicker(true)}
        activeOpacity={0.85}
      >
        <LocationPinIcon size={18} color={newCoords ? '#16A34A' : theme.colors.brandPrimary} />
        <View style={{ flex: 1, marginLeft: 10 }}>
          <Text style={[s.mapBtnTitle, newCoords && { color: '#15803D' }]}>
            {!newCoords
              ? 'Mark Location on Map'
              : coordsSource === 'live'
              ? 'Live GPS Coordinates Locked'
              : 'Map Pin Locked'}
          </Text>
          <Text style={s.mapBtnSub}>
            {newCoords
              ? `${newCoords.lat.toFixed(4)}, ${newCoords.lng.toFixed(4)} · Tap to adjust`
              : 'Required for accurate doorstep delivery'}
          </Text>
        </View>
        <Text style={[s.mapBtnArrow, newCoords && { color: '#16A34A' }]}>›</Text>
      </TouchableOpacity>

      <View style={s.row}>
        <TouchableOpacity style={[s.btn, s.btnCancel]} onPress={() => setShowAddForm(false)} disabled={saving}>
          <Text style={s.btnCancelTxt}>Back</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[s.btn, s.btnSave]} onPress={handleSaveNewAddress} disabled={saving}>
          {saving ? (
            <ActivityIndicator size="small" color="#FFF" />
          ) : (
            <Text style={s.btnSaveTxt}>Save Address</Text>
          )}
        </TouchableOpacity>
      </View>
    </ScrollView>
  );

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={s.overlay}>
        <View style={s.container}>
          <View style={s.handleBar} />

          <View style={s.header}>
            <View>
              <Text style={s.title}>Choose Delivery Location</Text>
              <Text style={s.subtitle}>Select a saved address or use live GPS</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={s.closeBtn} activeOpacity={0.75}>
              <Text style={s.closeTxt}>✕</Text>
            </TouchableOpacity>
          </View>

          {showAddForm ? (
            renderAddForm()
          ) : (
            <View style={s.listContainer}>
              {/* Dark Live GPS Pickup Card */}
              <TouchableOpacity
                style={s.liveLocCard}
                onPress={handleLiveLocation}
                disabled={fetchingLive}
                activeOpacity={0.88}
              >
                <View style={s.livePinBadge}>
                  {fetchingLive ? (
                    <ActivityIndicator size="small" color="#FFF" />
                  ) : (
                    <LocationPinIcon size={20} color="#FFF" />
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.liveLocTitle}>
                    {fetchingLive ? 'Detecting your location...' : 'Use Current Location'}
                  </Text>
                  <Text style={s.liveLocSub}>Enable GPS for accurate doorstep delivery</Text>
                </View>
                <Text style={s.liveChevron}>›</Text>
              </TouchableOpacity>

              {/* Saved Addresses Header + Search */}
              <View style={s.savedHeaderRow}>
                <Text style={s.sectionTitle}>Saved Addresses</Text>
                <TouchableOpacity style={s.addInlineBtn} onPress={() => setShowAddForm(true)} activeOpacity={0.8}>
                  <Text style={s.addInlineTxt}>+ Add New</Text>
                </TouchableOpacity>
              </View>

              {addresses.length > 3 && (
                <View style={s.searchBox}>
                  <SearchIcon size={16} color={theme.colors.brandPrimary} />
                  <TextInput
                    style={s.searchInput}
                    placeholder="Filter saved addresses..."
                    placeholderTextColor={theme.colors.ink400}
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                  />
                </View>
              )}

              {loading ? (
                <ActivityIndicator size="small" color={theme.colors.brandPrimary} style={{ marginVertical: 28 }} />
              ) : filteredAddresses.length === 0 ? (
                <View style={s.emptyBox}>
                  <Text style={s.emptyTitle}>
                    {addresses.length === 0 ? 'No saved addresses yet' : 'No matching addresses'}
                  </Text>
                  <Text style={s.emptySub}>
                    {addresses.length === 0
                      ? 'Add your Home or Work address for one-tap checkout.'
                      : 'Try clearing your filter query.'}
                  </Text>
                </View>
              ) : (
                <FlatList
                  data={filteredAddresses}
                  keyExtractor={item => item._id}
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={{ paddingBottom: 16 }}
                  renderItem={({ item }) => {
                    const lat = item.coordinates?.lat ?? item.location?.coordinates?.[1];
                    const lng = item.coordinates?.lng ?? item.location?.coordinates?.[0];
                    return (
                      <View style={s.addressCard}>
                        <TouchableOpacity
                          style={s.addressContent}
                          activeOpacity={0.8}
                          onPress={() =>
                            onSelect({
                              name: item.name,
                              fullAddress: item.fullAddress,
                              lat,
                              lng,
                            })
                          }
                        >
                          <View style={s.iconCircle}>
                            <LocationPinIcon size={16} color={theme.colors.brandPrimary} />
                          </View>
                          <View style={s.addressTextCol}>
                            <View style={s.addressTopRow}>
                              <View style={s.addressLabelBadge}>
                                <Text style={s.addressLabelText}>{(item.name || 'Saved').toUpperCase()}</Text>
                              </View>
                            </View>
                            <Text style={s.addressDetail} numberOfLines={2}>
                              {item.fullAddress}
                            </Text>
                          </View>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => handleDelete(item._id)}
                          style={s.deleteBtn}
                          disabled={deletingId === item._id}
                        >
                          {deletingId === item._id ? (
                            <ActivityIndicator size="small" color={theme.colors.brandPrimary} />
                          ) : (
                            <Text style={s.deleteTxt}>Remove</Text>
                          )}
                        </TouchableOpacity>
                      </View>
                    );
                  }}
                />
              )}
            </View>
          )}
        </View>
      </View>

      <MapAddressPickerModal
        visible={showMapPicker}
        onClose={() => setShowMapPicker(false)}
        initialLat={
          newCoords?.lat ||
          (addresses.length > 0 && (addresses[0].coordinates?.lat ?? addresses[0].location?.coordinates?.[1])) ||
          24.7644
        }
        initialLng={
          newCoords?.lng ||
          (addresses.length > 0 && (addresses[0].coordinates?.lng ?? addresses[0].location?.coordinates?.[0])) ||
          85.0016
        }
        onSelectLocation={async (lat, lng) => {
          setNewCoords({ lat, lng });
          setCoordsSource('map');
          setShowMapPicker(false);
          if (!newFullAddress.trim()) {
            const addr = await reverseGeocode({ latitude: lat, longitude: lng });
            setNewFullAddress(addr);
          }
        }}
      />
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(24,24,27,0.6)',
    justifyContent: 'flex-end',
  },
  container: {
    backgroundColor: theme.colors.brandCanvasDark,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    maxHeight: '90%',
    minHeight: '56%',
    overflow: 'hidden',
  },
  handleBar: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D4D4D8',
    alignSelf: 'center',
    marginTop: 10,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 14,
    backgroundColor: theme.colors.white,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineLight,
  },
  title: { fontSize: 18, fontWeight: '900', color: theme.colors.ink900 },
  subtitle: { fontSize: 12, color: theme.colors.ink500, marginTop: 2, fontWeight: '500' },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: theme.colors.lineLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeTxt: { color: theme.colors.ink900, fontWeight: '900', fontSize: 14 },

  listContainer: { padding: 18, flex: 1 },
  liveLocCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    backgroundColor: theme.colors.dark,
    borderRadius: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: 'rgba(225,29,72,0.4)',
  },
  livePinBadge: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: theme.colors.brandPrimary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  liveLocTitle: { color: '#FFFFFF', fontWeight: '800', fontSize: 15 },
  liveLocSub: { color: '#D4D4D8', fontSize: 11.5, marginTop: 2, fontWeight: '500' },
  liveChevron: { color: theme.colors.brandRedLight, fontSize: 22, fontWeight: '700' },

  savedHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 15, fontWeight: '900', color: theme.colors.ink900 },
  addInlineBtn: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  addInlineTxt: { color: theme.colors.brandPrimary, fontSize: 12, fontWeight: '800' },

  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: theme.colors.white,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 42,
    borderWidth: 1,
    borderColor: theme.colors.line,
    marginBottom: 12,
  },
  searchInput: { flex: 1, fontSize: 13.5, color: theme.colors.ink900, fontWeight: '600', paddingVertical: 0 },

  emptyBox: {
    alignItems: 'center',
    paddingVertical: 28,
    paddingHorizontal: 16,
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
  },
  emptyTitle: { fontSize: 15, fontWeight: '800', color: theme.colors.ink900 },
  emptySub: { fontSize: 12.5, color: theme.colors.ink500, textAlign: 'center', marginTop: 4 },

  addressCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    ...theme.shadow.card,
  },
  addressContent: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: theme.colors.brandPrimarySoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  addressTextCol: { flex: 1 },
  addressTopRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  addressLabelBadge: {
    backgroundColor: theme.colors.brandPrimarySoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
  },
  addressLabelText: { fontSize: 9.5, fontWeight: '900', color: theme.colors.brandPrimary, letterSpacing: 0.5 },
  addressDetail: { fontSize: 13, color: theme.colors.ink700, fontWeight: '600', lineHeight: 18 },
  deleteBtn: { paddingHorizontal: 8, paddingVertical: 6 },
  deleteTxt: { color: theme.colors.brandPrimary, fontSize: 12, fontWeight: '800' },

  // Add form
  addForm: { padding: 20, paddingBottom: 32 },
  formHeading: { fontSize: 16, fontWeight: '900', color: theme.colors.ink900, marginBottom: 14 },
  presetRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  presetChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.line,
  },
  presetChipActive: { backgroundColor: theme.colors.brandPrimary, borderColor: theme.colors.brandPrimary },
  presetChipText: { fontSize: 13, fontWeight: '700', color: theme.colors.ink700 },
  presetChipTextActive: { color: '#FFFFFF' },

  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
    marginBottom: 8,
  },
  liveFillBtn: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  liveFillTxt: { color: theme.colors.brandPrimary, fontSize: 11.5, fontWeight: '800' },
  label: { fontSize: 13, fontWeight: '700', color: theme.colors.ink900, marginBottom: 6 },
  input: {
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.line,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: theme.colors.ink900,
    fontWeight: '600',
  },
  mapBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.brandPrimarySoft,
    padding: 14,
    borderRadius: 14,
    marginTop: 14,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
  },
  mapBtnPicked: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  mapBtnTitle: { color: theme.colors.brandPrimary, fontWeight: '800', fontSize: 13.5 },
  mapBtnSub: { color: theme.colors.ink500, fontSize: 11.5, marginTop: 2, fontWeight: '500' },
  mapBtnArrow: { color: theme.colors.brandPrimary, fontSize: 22, fontWeight: '700' },

  row: { flexDirection: 'row', gap: 12, marginTop: 20 },
  btn: { flex: 1, paddingVertical: 15, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  btnCancel: { backgroundColor: theme.colors.lineLight },
  btnCancelTxt: { color: theme.colors.ink700, fontWeight: '800', fontSize: 14 },
  btnSave: { backgroundColor: theme.colors.brandPrimary, ...theme.shadow.heavy },
  btnSaveTxt: { color: '#FFF', fontWeight: '900', fontSize: 14 },
});
