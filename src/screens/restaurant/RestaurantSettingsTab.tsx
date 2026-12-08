import React, { useState } from 'react';
import {
  ActivityIndicator,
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
import { launchImageLibrary } from 'react-native-image-picker';
import ReactNativeBlobUtil from 'react-native-blob-util';
import { appConfig } from '../../config/appConfig';
import { useToast } from '../../context/ToastContext';
import { getFreshFirebaseIdToken } from '../../services/firebaseAuth';
import { theme } from '../../theme/tokens';

type DayKey = 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN';
type BusinessHourEntry = { day: DayKey; isOpen: boolean; openTime: string; closeTime: string };
type StoreType = 'RESTAURANT' | 'CLOUD_KITCHEN';
type StagedAsset = { uri: string; fileName: string; type: string };

const DAYS: DayKey[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const EMPTY_HOURS: BusinessHourEntry[] = DAYS.map(d => ({
  day: d,
  isOpen: true,
  openTime: '09:00',
  closeTime: '22:00',
}));
const MANUAL_REASON_TEMPLATES = [
  'Kitchen maintenance',
  'High order volume',
  'Staff shortage',
  'Out of stock',
];

type Props = {
  restaurant: any;
  setRestaurant: (r: any) => void;
  isRestaurantOpen: boolean;
  apiFetch: (path: string, opts?: any) => Promise<any>;
  onSignOut: () => void;
};

function PrimaryBtn({
  label,
  onPress,
  loading = false,
  variant = 'primary',
}: {
  label: string;
  onPress: () => void;
  loading?: boolean;
  variant?: 'primary' | 'dark' | 'secondary';
}) {
  const btnStyle =
    variant === 'dark'
      ? s.btnDark
      : variant === 'secondary'
        ? s.btnSecondary
        : s.btnPrimary;
  const textStyle = variant === 'secondary' ? s.btnSecondaryText : s.btnPrimaryText;
  return (
    <TouchableOpacity
      style={[s.btnBase, btnStyle, loading && { opacity: 0.65 }]}
      onPress={onPress}
      disabled={loading}
      activeOpacity={0.84}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={variant === 'secondary' ? theme.colors.ink900 : '#FFFFFF'}
        />
      ) : (
        <Text style={textStyle}>{label}</Text>
      )}
    </TouchableOpacity>
  );
}

export function RestaurantSettingsTab({
  restaurant,
  setRestaurant,
  isRestaurantOpen,
  apiFetch,
  onSignOut,
}: Props) {
  const { showToast } = useToast();
  const getToken = async () => getFreshFirebaseIdToken();

  // Profile & operations state
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState(restaurant?.name || '');
  const [editDesc, setEditDesc] = useState(restaurant?.description || '');
  const [editType, setEditType] = useState<StoreType>(
    restaurant?.type === 'CLOUD_KITCHEN' ? 'CLOUD_KITCHEN' : 'RESTAURANT',
  );
  const [editCuisines, setEditCuisines] = useState<string[]>(
    Array.isArray(restaurant?.cuisine) ? restaurant.cuisine : [],
  );
  const [cuisineInput, setCuisineInput] = useState('');
  const [editEmail, setEditEmail] = useState(restaurant?.email || '');
  const [editPhone, setEditPhone] = useState(restaurant?.phone || '');
  const [editRadius, setEditRadius] = useState(
    restaurant?.deliveryRadiusKm != null ? String(restaurant.deliveryRadiusKm) : '',
  );
  const [editLine1, setEditLine1] = useState(
    restaurant?.address?.line1 || restaurant?.address?.street || '',
  );
  const [editCity, setEditCity] = useState(restaurant?.address?.city || '');
  const [editPincode, setEditPincode] = useState(restaurant?.address?.pincode || '');
  const [stagedBanners, setStagedBanners] = useState<StagedAsset[]>([]);
  const [stagedLogo, setStagedLogo] = useState<StagedAsset | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [uploadProgress, setUploadProgress] = useState({ active: false, pct: 0 });

  // Commercial markup
  const [itemMarkupInput, setItemMarkupInput] = useState(
    restaurant?.flags?.itemMarkupPercent != null
      ? String(restaurant.flags.itemMarkupPercent)
      : '',
  );

  // Compliance & KYC
  const [gstin, setGstin] = useState(restaurant?.gstin || '');
  const [fssaiNumber, setFssaiNumber] = useState(restaurant?.fssaiNumber || '');
  const [pan, setPan] = useState(restaurant?.pan || '');
  const [stagedGstCert, setStagedGstCert] = useState<StagedAsset | null>(null);
  const [stagedFssaiCert, setStagedFssaiCert] = useState<StagedAsset | null>(null);

  // Bank Details
  const [accName, setAccName] = useState(restaurant?.bankDetails?.accountName || '');
  const [accNumber, setAccNumber] = useState(restaurant?.bankDetails?.accountNumber || '');
  const [ifsc, setIfsc] = useState(restaurant?.bankDetails?.ifsc || '');

  // Manual close
  const isManualClosedValid = (status: any) => {
    if (!status?.isClosed || !status.closedSince) return false;
    const hours =
      (Date.now() - new Date(status.closedSince).getTime()) / (1000 * 60 * 60);
    return hours <= 24;
  };
  const [manualClosed, setManualClosed] = useState(
    isManualClosedValid(restaurant?.manualStatus),
  );
  const [manualReason, setManualReason] = useState(restaurant?.manualStatus?.reason || '');

  // Scheduled closure
  const [schedFrom, setSchedFrom] = useState(
    restaurant?.scheduledClosure?.from?.split('T')[0] || '',
  );
  const [schedUntil, setSchedUntil] = useState(
    restaurant?.scheduledClosure?.until?.split('T')[0] || '',
  );
  const [schedReason, setSchedReason] = useState(
    restaurant?.scheduledClosure?.reason || '',
  );
  const [showCalendar, setShowCalendar] = useState<'from' | 'until' | null>(null);

  // Timetable
  const [businessHours, setBusinessHours] = useState<BusinessHourEntry[]>(
    restaurant?.businessHours?.length > 0 ? restaurant.businessHours : EMPTY_HOURS,
  );
  const [clockPickerVisible, setClockPickerVisible] = useState(false);
  const [clockTarget, setClockTarget] = useState<{
    dayIdx: number;
    field: 'openTime' | 'closeTime';
  } | null>(null);
  const [clockHour, setClockHour] = useState(9);
  const [clockMinute, setClockMinute] = useState(0);
  const [clockPeriod, setClockPeriod] = useState<'AM' | 'PM'>('AM');

  // Calendar
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(new Date().getMonth());
  const getDaysInMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
  const getFirstDayOfWeek = (y: number, m: number) => new Date(y, m, 1).getDay();

  const buildAddressPayload = (
    overrides?: Partial<{ line1: string; city: string; pincode: string }>,
  ) => {
    const a = restaurant?.address;
    if (!a && !overrides) return undefined;
    const c = a?.coordinates || {};
    const lat =
      typeof c?.lat === 'number' && !isNaN(c.lat)
        ? c.lat
        : typeof a?.lat === 'number' && !isNaN(a.lat)
          ? a.lat
          : undefined;
    const lng =
      typeof c?.lng === 'number' && !isNaN(c.lng)
        ? c.lng
        : typeof a?.lng === 'number' && !isNaN(a.lng)
          ? a.lng
          : undefined;
    return {
      line1: overrides?.line1?.trim() || a?.line1 || a?.street || '',
      city: overrides?.city?.trim() || a?.city || '',
      pincode: overrides?.pincode?.trim() || (a?.pincode ? String(a.pincode).trim() : ''),
      ...(lat !== undefined && lng !== undefined ? { coordinates: { lat, lng } } : {}),
    };
  };

  const buildBasePayload = () => {
    const addr = buildAddressPayload();
    return {
      ...(restaurant?.restaurantId ? { restaurantId: restaurant.restaurantId } : {}),
      ...(restaurant?.name ? { name: restaurant.name } : {}),
      ...(restaurant?.email ? { email: restaurant.email } : {}),
      ...(restaurant?.phone ? { phone: restaurant.phone } : {}),
      ...(restaurant?.type ? { type: restaurant.type } : {}),
      ...(Array.isArray(restaurant?.cuisine) && restaurant.cuisine.length > 0
        ? { cuisine: restaurant.cuisine }
        : {}),
      ...(addr ? { address: addr } : {}),
    };
  };

  const patchRestaurant = async (payload: any) => {
    const fullPayload = {
      ...buildBasePayload(),
      ...payload,
    };
    const json = await apiFetch(`/api/restaurants/${restaurant.restaurantId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fullPayload),
    });
    setRestaurant(json.restaurant);
    setManualClosed(isManualClosedValid(json.restaurant.manualStatus));
    return json;
  };

  const uploadSingleAsset = async (
    targetType: 'logo' | 'gstCertificate' | 'fssaiCertificate',
    asset: StagedAsset,
    token: string,
  ) => {
    setUploadProgress({ active: true, pct: 0 });
    const response = await ReactNativeBlobUtil.fetch(
      'PATCH',
      `${appConfig.apiBaseUrl}/api/restaurants/${restaurant.restaurantId}/image/${targetType}`,
      { Authorization: `Bearer ${token}`, 'Content-Type': 'multipart/form-data' },
      [
        {
          name: 'image',
          filename: asset.fileName,
          type: asset.type,
          data: ReactNativeBlobUtil.wrap(asset.uri.replace('file://', '')),
        },
      ],
    ).uploadProgress((w, t) => setUploadProgress({ active: true, pct: w / t }));
    const json = JSON.parse(response.data);
    if (response.respInfo.status >= 300) {
      throw new Error(json.message || `${targetType} upload failed`);
    }
    return json.restaurant;
  };

  const handleToggleManualClose = async (val: boolean) => {
    setManualClosed(val);
    try {
      await patchRestaurant({ manualStatus: { isClosed: val, reason: manualReason } });
    } catch (err: any) {
      showToast({ type: 'error', title: 'Error', body: err.message });
    }
  };

  const handleSaveManualStatus = async () => {
    try {
      setIsSaving(true);
      await patchRestaurant({
        manualStatus: { isClosed: manualClosed, reason: manualReason },
      });
      showToast({ type: 'success', title: 'Saved', body: 'Store status updated.' });
    } catch (err: any) {
      showToast({ type: 'error', title: 'Error', body: err.message });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveScheduledClosure = async () => {
    try {
      setIsSaving(true);
      await patchRestaurant({
        scheduledClosure: { from: schedFrom, until: schedUntil, reason: schedReason },
      });
      showToast({ type: 'success', title: 'Saved', body: 'Scheduled closure saved.' });
    } catch (err: any) {
      showToast({ type: 'error', title: 'Error', body: err.message });
    } finally {
      setIsSaving(false);
    }
  };

  const handleClearScheduledClosure = async () => {
    setSchedFrom('');
    setSchedUntil('');
    setSchedReason('');
    try {
      setIsSaving(true);
      await patchRestaurant({ scheduledClosure: { from: '', until: '', reason: '' } });
      showToast({ type: 'success', title: 'Cleared', body: 'Scheduled closure cleared.' });
    } catch (err: any) {
      showToast({ type: 'error', title: 'Error', body: err.message });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveTimetable = async () => {
    try {
      setIsSaving(true);
      await patchRestaurant({ businessHours });
      showToast({ type: 'success', title: 'Saved', body: 'Business hours updated.' });
    } catch (err: any) {
      showToast({ type: 'error', title: 'Error', body: err.message });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveMarkup = async () => {
    const trimmed = itemMarkupInput.trim();
    let parsedMarkup: number | null = null;
    if (trimmed !== '') {
      const n = Number(trimmed);
      if (Number.isNaN(n) || n < 0 || n > 50) {
        showToast({
          type: 'error',
          title: 'Invalid Markup',
          body: 'Item markup must be between 0% and 50% (or leave blank to inherit zone markup).',
        });
        return;
      }
      parsedMarkup = n;
    }
    try {
      setIsSaving(true);
      await patchRestaurant({
        flags: {
          ...(restaurant?.flags || {}),
          itemMarkupPercent: parsedMarkup,
        },
      });
      showToast({ type: 'success', title: 'Saved', body: 'Store markup settings updated.' });
    } catch (err: any) {
      showToast({ type: 'error', title: 'Save Error', body: err.message });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveCompliance = async () => {
    const cleanGstin = gstin.trim().toUpperCase();
    const cleanFssai = fssaiNumber.trim();
    const cleanPan = pan.trim().toUpperCase();
    if (
      cleanGstin &&
      !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(cleanGstin)
    ) {
      showToast({ type: 'error', title: 'Invalid GSTIN', body: 'Enter a valid 15-character GSTIN.' });
      return;
    }
    if (cleanFssai && !/^\d{14}$/.test(cleanFssai)) {
      showToast({ type: 'error', title: 'Invalid FSSAI', body: 'FSSAI number must be 14 digits.' });
      return;
    }
    if (cleanPan && !/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(cleanPan)) {
      showToast({ type: 'error', title: 'Invalid PAN', body: 'Enter a valid 10-character PAN.' });
      return;
    }
    try {
      setIsSaving(true);
      const token = await getToken();
      if (stagedGstCert) {
        const updated = await uploadSingleAsset('gstCertificate', stagedGstCert, token);
        setRestaurant((prev: any) =>
          prev ? { ...prev, gstCertificate: updated.gstCertificate } : prev,
        );
        setStagedGstCert(null);
      }
      if (stagedFssaiCert) {
        const updated = await uploadSingleAsset('fssaiCertificate', stagedFssaiCert, token);
        setRestaurant((prev: any) =>
          prev ? { ...prev, fssaiCertificate: updated.fssaiCertificate } : prev,
        );
        setStagedFssaiCert(null);
      }
      setUploadProgress({ active: false, pct: 0 });
      await patchRestaurant({
        gstin: cleanGstin || null,
        fssaiNumber: cleanFssai || null,
        pan: cleanPan || null,
      });
      showToast({ type: 'success', title: 'Saved', body: 'Compliance & KYC details updated.' });
    } catch (err: any) {
      setUploadProgress({ active: false, pct: 0 });
      showToast({ type: 'error', title: 'Compliance Error', body: err.message });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveBankDetails = async () => {
    try {
      setIsSaving(true);
      await patchRestaurant({
        bankDetails: {
          accountName: accName.trim(),
          accountNumber: accNumber.trim(),
          ifsc: ifsc.trim().toUpperCase(),
        },
      });
      showToast({ type: 'success', title: 'Saved', body: 'Bank settlement details updated.' });
    } catch (err: any) {
      showToast({ type: 'error', title: 'Bank Save Error', body: err.message });
    } finally {
      setIsSaving(false);
    }
  };

  const openClockPicker = (dayIdx: number, field: 'openTime' | 'closeTime') => {
    const currentTime = businessHours[dayIdx][field] || '09:00 AM';
    let hStr: string,
      mStr: string,
      isPm = false;
    if (currentTime.includes(' ')) {
      const [time, period] = currentTime.split(' ');
      [hStr, mStr] = time.split(':');
      isPm = period.toUpperCase() === 'PM';
    } else {
      [hStr, mStr] = currentTime.split(':');
      const hInt = parseInt(hStr, 10);
      isPm = hInt >= 12;
    }
    let hl = parseInt(hStr!, 10);
    if (!currentTime.includes(' ')) hl = hl % 12 || 12;
    const ml = parseInt(mStr!, 10) || 0;
    setClockHour(hl);
    setClockMinute(ml);
    setClockPeriod(isPm ? 'PM' : 'AM');
    setClockTarget({ dayIdx, field });
    setClockPickerVisible(true);
  };

  const applyClockTime = () => {
    if (!clockTarget) return;
    const formatted = `${String(clockHour).padStart(2, '0')}:${String(clockMinute).padStart(2, '0')} ${clockPeriod}`;
    setBusinessHours(prev =>
      prev.map((h, idx) =>
        idx === clockTarget.dayIdx ? { ...h, [clockTarget.field]: formatted } : h,
      ),
    );
    setClockPickerVisible(false);
  };

  const selectCalendarDate = (day: number) => {
    const ds = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (showCalendar === 'from') setSchedFrom(ds);
    else setSchedUntil(ds);
    setShowCalendar(null);
  };

  const handleRemoveBannerImage = async (imageUrl: string) => {
    try {
      const res = await apiFetch(`/api/restaurants/${restaurant.restaurantId}/banner/remove`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageUrl }),
      });
      if (res.success && res.restaurant) {
        setRestaurant(res.restaurant);
        showToast({ type: 'success', title: 'Banner Removed', body: 'Banner image removed.' });
      }
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Error',
        body: err?.message || 'Failed to remove banner',
      });
    }
  };

  const pickBannersLocally = async () => {
    const uploadedCount = Array.isArray(restaurant?.banner)
      ? restaurant.banner.length
      : restaurant?.banner
        ? 1
        : 0;
    const slotsLeft = Math.max(0, 8 - uploadedCount - stagedBanners.length);
    if (slotsLeft === 0) {
      showToast({ type: 'warning', title: 'Limit Reached', body: 'You have 8 banners already.' });
      return;
    }
    const result = await launchImageLibrary({
      mediaType: 'photo',
      quality: 0.8,
      maxWidth: 1280,
      maxHeight: 720,
      selectionLimit: slotsLeft,
    });
    if (!result.assets || result.didCancel) return;
    const newAssets: StagedAsset[] = result.assets.map(a => ({
      uri: a.uri!,
      fileName: a.fileName || `banner_${Date.now()}.jpg`,
      type: a.type || 'image/jpeg',
    }));
    setStagedBanners(prev => [...prev, ...newAssets].slice(0, 8));
  };

  const pickSingleDocAsset = async (setter: (a: StagedAsset) => void, prefix: string) => {
    const result = await launchImageLibrary({
      mediaType: 'photo',
      quality: 0.8,
      maxWidth: 1024,
      maxHeight: 1024,
      selectionLimit: 1,
    });
    if (!result.assets || result.didCancel) return;
    const a = result.assets[0];
    setter({
      uri: a.uri!,
      fileName: a.fileName || `${prefix}_${Date.now()}.jpg`,
      type: a.type || 'image/jpeg',
    });
  };

  const addCuisineTag = () => {
    const val = cuisineInput.trim();
    if (!val) return;
    if (!editCuisines.some(c => c.toLowerCase() === val.toLowerCase())) {
      setEditCuisines(prev => [...prev, val]);
    }
    setCuisineInput('');
  };

  const handleSaveRestaurant = async () => {
    if (!editName.trim()) {
      showToast({ type: 'error', title: 'Missing Name', body: 'Store name is required.' });
      return;
    }
    if (editCuisines.length === 0) {
      showToast({ type: 'error', title: 'Missing Cuisine', body: 'Add at least one cuisine.' });
      return;
    }
    if (!editEmail.trim()) {
      showToast({ type: 'error', title: 'Missing Email', body: 'Contact email is required.' });
      return;
    }
    if (!/^\d{10,15}$/.test(editPhone.trim())) {
      showToast({
        type: 'error',
        title: 'Invalid Phone',
        body: 'Phone must be 10–15 digits.',
      });
      return;
    }
    if (!editLine1.trim() || !editCity.trim() || !editPincode.trim()) {
      showToast({
        type: 'error',
        title: 'Missing Address',
        body: 'Street address, city, and pincode are required.',
      });
      return;
    }
    let parsedRadius: number | undefined;
    if (editRadius.trim()) {
      const r = Number(editRadius.trim());
      if (Number.isNaN(r) || r < 1 || r > 50) {
        showToast({
          type: 'error',
          title: 'Invalid Radius',
          body: 'Delivery radius must be between 1 and 50 km.',
        });
        return;
      }
      parsedRadius = r;
    }

    try {
      setIsSaving(true);
      const token = await getToken();
      if (stagedLogo) {
        const updated = await uploadSingleAsset('logo', stagedLogo, token);
        setRestaurant((prev: any) => (prev ? { ...prev, logo: updated.logo } : prev));
        setStagedLogo(null);
      }
      if (stagedBanners.length > 0) {
        setUploadProgress({ active: true, pct: 0 });
        const formData = stagedBanners.map(a => ({
          name: 'image',
          filename: a.fileName,
          type: a.type,
          data: ReactNativeBlobUtil.wrap(a.uri.replace('file://', '')),
        }));
        const bannerResponse = await ReactNativeBlobUtil.fetch(
          'PATCH',
          `${appConfig.apiBaseUrl}/api/restaurants/${restaurant.restaurantId}/image/banner`,
          { Authorization: `Bearer ${token}`, 'Content-Type': 'multipart/form-data' },
          formData,
        ).uploadProgress((w, t) => setUploadProgress({ active: true, pct: w / t }));
        const bannerJson = JSON.parse(bannerResponse.data);
        if (bannerResponse.respInfo.status >= 300) {
          throw new Error(bannerJson.message || 'Banner upload failed');
        }
        setRestaurant((prev: any) =>
          prev ? { ...prev, banner: bannerJson.restaurant.banner } : prev,
        );
        setStagedBanners([]);
      }
      setUploadProgress({ active: false, pct: 0 });
      await patchRestaurant({
        name: editName.trim(),
        description: editDesc.trim(),
        type: editType,
        cuisine: editCuisines,
        email: editEmail.trim(),
        phone: editPhone.trim(),
        ...(parsedRadius !== undefined ? { deliveryRadiusKm: parsedRadius } : {}),
        address: buildAddressPayload({
          line1: editLine1,
          city: editCity,
          pincode: editPincode,
        }),
      });
      setIsEditing(false);
      showToast({ type: 'success', title: 'Saved', body: 'Restaurant profile updated!' });
    } catch (err: any) {
      setUploadProgress({ active: false, pct: 0 });
      showToast({ type: 'error', title: 'Save Error', body: err.message });
    } finally {
      setIsSaving(false);
    }
  };

  const bannerList = (
    Array.isArray(restaurant?.banner)
      ? restaurant.banner
      : restaurant?.banner
        ? [restaurant.banner]
        : []
  ).filter(Boolean);

  const commissionDisplay =
    typeof restaurant?.flags?.commissionRate === 'number'
      ? `${restaurant.flags.commissionRate}%`
      : '—';

  return (
    <ScrollView
      contentContainerStyle={s.scroll}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      {/* Upload Overlay */}
      {uploadProgress.active && (
        <View style={s.uploadOverlay}>
          <View style={s.uploadBox}>
            <Text style={s.uploadTitle}>Uploading Asset...</Text>
            <View style={s.uploadBar}>
              <View
                style={[s.uploadBarFill, { width: `${Math.round(uploadProgress.pct * 100)}%` }]}
              />
            </View>
            <Text style={s.uploadPct}>{Math.round(uploadProgress.pct * 100)}%</Text>
          </View>
        </View>
      )}

      {/* Dark Store Overview Hero Card */}
      <View style={s.heroCard}>
        <View style={s.heroTopRow}>
          {restaurant?.logo ? (
            <Image source={{ uri: restaurant.logo }} style={s.heroLogo} />
          ) : (
            <View style={s.heroLogoFallback}>
              <Text style={s.heroLogoLetter}>
                {(restaurant?.name || 'R')[0].toUpperCase()}
              </Text>
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Text style={s.heroMicro}>
              {[restaurant?.restaurantId, restaurant?.type ? String(restaurant.type).replace(/_/g, ' ') : null]
                .filter(Boolean)
                .join(' · ') || 'STORE SETTINGS'}
            </Text>
            <Text style={s.heroName} numberOfLines={1}>
              {restaurant?.name || 'Store Profile'}
            </Text>
            <View style={s.heroBadgeRow}>
              <View style={[s.livePill, isRestaurantOpen ? s.livePillOpen : s.livePillClosed]}>
                <Text
                  style={[
                    s.livePillText,
                    { color: isRestaurantOpen ? '#4ADE80' : '#FB7185' },
                  ]}
                >
                  ● {isRestaurantOpen ? 'OPEN NOW' : 'CLOSED'}
                </Text>
              </View>
              {!!restaurant?.status && (
                <View style={s.statusDarkPill}>
                  <Text style={s.statusDarkPillText}>{restaurant.status}</Text>
                </View>
              )}
            </View>
          </View>
        </View>

        <View style={s.heroStatsRow}>
          <View style={s.heroStatTile}>
            <Text style={s.heroStatVal}>{commissionDisplay}</Text>
            <Text style={s.heroStatLabel}>Commission</Text>
          </View>
          <View style={s.heroStatDivider} />
          <View style={s.heroStatTile}>
            <Text style={s.heroStatVal}>
              {restaurant?.deliveryRadiusKm ? `${restaurant.deliveryRadiusKm} km` : 'Zone'}
            </Text>
            <Text style={s.heroStatLabel}>Radius</Text>
          </View>
          <View style={s.heroStatDivider} />
          <View style={s.heroStatTile}>
            <Text style={[s.heroStatVal, { color: '#FB7185' }]}>
              {restaurant?.flags?.itemMarkupPercent != null
                ? `${restaurant.flags.itemMarkupPercent}%`
                : 'Zone'}
            </Text>
            <Text style={s.heroStatLabel}>Markup</Text>
          </View>
        </View>
      </View>

      {/* Store Profile, Contact & Media */}
      <View style={s.card}>
        <View style={s.cardHeadRow}>
          <Text style={s.cardTitle}>Store Profile & Media</Text>
          {!isEditing && (
            <Pressable
              onPress={() => {
                setIsEditing(true);
                setEditName(restaurant?.name || '');
                setEditDesc(restaurant?.description || '');
                setEditType(
                  restaurant?.type === 'CLOUD_KITCHEN' ? 'CLOUD_KITCHEN' : 'RESTAURANT',
                );
                setEditCuisines(Array.isArray(restaurant?.cuisine) ? restaurant.cuisine : []);
                setEditEmail(restaurant?.email || '');
                setEditPhone(restaurant?.phone || '');
                setEditRadius(
                  restaurant?.deliveryRadiusKm != null ? String(restaurant.deliveryRadiusKm) : '',
                );
                setEditLine1(restaurant?.address?.line1 || restaurant?.address?.street || '');
                setEditCity(restaurant?.address?.city || '');
                setEditPincode(restaurant?.address?.pincode || '');
              }}
              style={s.editChipBtn}
            >
              <Text style={s.editChipBtnText}>Edit</Text>
            </Pressable>
          )}
        </View>

        {bannerList.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginBottom: 12 }}
          >
            {bannerList.map((url: string, index: number) => (
              <View key={index} style={{ marginRight: 10, position: 'relative' }}>
                <Image source={{ uri: url }} style={s.bannerPreviewImg} resizeMode="cover" />
                {isEditing && (
                  <Pressable
                    onPress={() => handleRemoveBannerImage(url)}
                    style={s.bannerDeleteBtn}
                  >
                    <Text style={s.bannerDeleteText}>✕ Delete</Text>
                  </Pressable>
                )}
              </View>
            ))}
          </ScrollView>
        )}

        {!isEditing ? (
          <View style={s.profileSummary}>
            {!!restaurant?.description && <Text style={s.profileDesc}>{restaurant.description}</Text>}
            {Array.isArray(restaurant?.cuisine) && restaurant.cuisine.length > 0 && (
              <View style={s.cuisineWrap}>
                {restaurant.cuisine.map((c: string) => (
                  <View key={c} style={s.cuisineTag}>
                    <Text style={s.cuisineTagText}>{c}</Text>
                  </View>
                ))}
              </View>
            )}
            {(restaurant?.email || restaurant?.phone) && (
              <Text style={s.metaLine}>
                {[restaurant?.email, restaurant?.phone].filter(Boolean).join(' · ')}
              </Text>
            )}
            {(restaurant?.address?.line1 ||
              restaurant?.address?.street ||
              restaurant?.address?.city ||
              restaurant?.address?.pincode) && (
                <Text style={s.metaLine}>
                  {[
                    restaurant?.address?.line1 || restaurant?.address?.street,
                    restaurant?.address?.city,
                    restaurant?.address?.pincode,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                </Text>
              )}
          </View>
        ) : (
          <View>
            <Text style={s.label}>Store Name *</Text>
            <TextInput style={s.input} value={editName} onChangeText={setEditName} />

            <Text style={s.label}>Store Model</Text>
            <View style={s.segmentRow}>
              {(['RESTAURANT', 'CLOUD_KITCHEN'] as StoreType[]).map(t => {
                const active = editType === t;
                return (
                  <TouchableOpacity
                    key={t}
                    style={[s.segmentBtn, active && s.segmentBtnActive]}
                    onPress={() => setEditType(t)}
                    activeOpacity={0.8}
                  >
                    <Text style={[s.segmentBtnText, active && s.segmentBtnTextActive]}>
                      {t.replace(/_/g, ' ')}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={s.label}>Description (max 1000 chars)</Text>
            <TextInput
              style={[s.input, { minHeight: 72, textAlignVertical: 'top' }]}
              value={editDesc}
              onChangeText={setEditDesc}
              maxLength={1000}
              multiline
            />

            <Text style={s.label}>Cuisines *</Text>
            <View style={s.cuisineWrap}>
              {editCuisines.map(c => (
                <TouchableOpacity
                  key={c}
                  style={s.cuisineTagEdit}
                  onPress={() => setEditCuisines(prev => prev.filter(x => x !== c))}
                >
                  <Text style={s.cuisineTagText}>{c} ✕</Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
              <TextInput
                style={[s.input, { flex: 1 }]}
                value={cuisineInput}
                onChangeText={setCuisineInput}
                placeholder="Add cuisine (e.g. North Indian)"
                placeholderTextColor={theme.colors.ink400}
                onSubmitEditing={addCuisineTag}
              />
              <TouchableOpacity style={s.darkSmallBtn} onPress={addCuisineTag}>
                <Text style={s.darkSmallBtnText}>+ Add</Text>
              </TouchableOpacity>
            </View>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1.2 }}>
                <Text style={s.label}>Email *</Text>
                <TextInput
                  style={s.input}
                  value={editEmail}
                  onChangeText={setEditEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.label}>Phone *</Text>
                <TextInput
                  style={s.input}
                  value={editPhone}
                  onChangeText={setEditPhone}
                  keyboardType="phone-pad"
                  maxLength={15}
                />
              </View>
            </View>

            <Text style={s.label}>Delivery Radius Override (1–50 km, optional)</Text>
            <TextInput
              style={s.input}
              value={editRadius}
              onChangeText={t => setEditRadius(t.replace(/[^0-9.]/g, ''))}
              placeholder="Leave blank to inherit zone limit"
              placeholderTextColor={theme.colors.ink400}
              keyboardType="numeric"
            />

            <Text style={s.label}>Street Address *</Text>
            <TextInput
              style={s.input}
              value={editLine1}
              onChangeText={setEditLine1}
              placeholder="Street / building address"
              placeholderTextColor={theme.colors.ink400}
            />

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={s.label}>City *</Text>
                <TextInput style={s.input} value={editCity} onChangeText={setEditCity} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.label}>Pincode *</Text>
                <TextInput
                  style={s.input}
                  value={editPincode}
                  onChangeText={setEditPincode}
                  keyboardType="numeric"
                />
              </View>
            </View>

            <Text style={s.label}>Store Logo</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4 }}>
              {(stagedLogo?.uri || restaurant?.logo) && (
                <Image
                  source={{ uri: stagedLogo?.uri || restaurant.logo }}
                  style={s.logoThumb}
                />
              )}
              <Pressable
                style={s.roseActionPill}
                onPress={() => pickSingleDocAsset(setStagedLogo, 'logo')}
              >
                <Text style={s.roseActionPillText}>
                  {stagedLogo ? 'Change Logo' : 'Pick Logo'}
                </Text>
              </Pressable>
              {stagedLogo && <Text style={s.pendingBadge}>Pending upload</Text>}
            </View>

            <Text style={s.label}>Banners ({bannerList.length + stagedBanners.length}/8)</Text>
            {bannerList.map((url: string, i: number) => (
              <View key={`up-${i}`} style={s.bannerRow}>
                <Image source={{ uri: url }} style={s.bannerMiniImg} resizeMode="cover" />
                <Text style={s.uploadedTag}>Uploaded</Text>
                <Pressable onPress={() => handleRemoveBannerImage(url)} style={s.removeMiniBtn}>
                  <Text style={s.removeMiniBtnText}>✕</Text>
                </Pressable>
              </View>
            ))}
            {stagedBanners.map((asset, i) => (
              <View key={`st-${i}`} style={s.bannerRow}>
                <Image source={{ uri: asset.uri }} style={s.bannerMiniImg} resizeMode="cover" />
                <Text style={s.pendingBadge}>Pending</Text>
                <Pressable
                  onPress={() => setStagedBanners(prev => prev.filter((_, idx) => idx !== i))}
                  style={s.removeMiniBtn}
                >
                  <Text style={s.removeMiniBtnText}>✕</Text>
                </Pressable>
              </View>
            ))}

            {bannerList.length + stagedBanners.length < 8 && (
              <Pressable style={s.addBannerBtn} onPress={pickBannersLocally}>
                <Text style={s.addBannerBtnText}>
                  + Add Banners (up to {8 - bannerList.length - stagedBanners.length} more)
                </Text>
              </Pressable>
            )}

            <View style={{ marginTop: 14, flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <PrimaryBtn
                  label="Cancel"
                  onPress={() => {
                    setIsEditing(false);
                    setStagedBanners([]);
                    setStagedLogo(null);
                  }}
                  variant="secondary"
                />
              </View>
              <View style={{ flex: 1.5 }}>
                <PrimaryBtn
                  label={`Save${stagedBanners.length + (stagedLogo ? 1 : 0) > 0
                      ? ` & Upload (${stagedBanners.length + (stagedLogo ? 1 : 0)})`
                      : ' Profile'
                    }`}
                  onPress={handleSaveRestaurant}
                  loading={isSaving}
                />
              </View>
            </View>
          </View>
        )}
      </View>

      {/* Commercial & Pricing Markup */}
      <View style={s.card}>
        <Text style={s.cardTitle}>Pricing & Markup</Text>
        <Text style={s.muted}>
          Restaurant-wide markup (0–50%) overrides delivery zone markup unless an item sets its own.
        </Text>
        <Text style={s.label}>Item Markup % (optional)</Text>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <TextInput
            style={[s.input, { flex: 1 }]}
            value={itemMarkupInput}
            onChangeText={t => setItemMarkupInput(t.replace(/[^0-9.]/g, ''))}
            placeholder="Blank = inherit area markup"
            placeholderTextColor={theme.colors.ink400}
            keyboardType="numeric"
          />
          <TouchableOpacity
            style={s.darkSmallBtn}
            onPress={handleSaveMarkup}
            disabled={isSaving}
          >
            <Text style={s.darkSmallBtnText}>Save</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Compliance & KYC */}
      <View style={s.card}>
        <Text style={s.cardTitle}>Compliance & KYC Documents</Text>
        <Text style={s.label}>GSTIN (15-character)</Text>
        <TextInput
          style={s.input}
          value={gstin}
          onChangeText={t => setGstin(t.toUpperCase())}
          placeholder="15-character GSTIN"
          placeholderTextColor={theme.colors.ink400}
          maxLength={15}
          autoCapitalize="characters"
        />
        <View style={s.docRow}>
          {(stagedGstCert?.uri || restaurant?.gstCertificate) && (
            <Image
              source={{ uri: stagedGstCert?.uri || restaurant.gstCertificate }}
              style={s.docThumb}
            />
          )}
          <Pressable
            style={s.roseActionPill}
            onPress={() => pickSingleDocAsset(setStagedGstCert, 'gst')}
          >
            <Text style={s.roseActionPillText}>
              {restaurant?.gstCertificate || stagedGstCert
                ? 'Change GST Certificate'
                : 'Upload GST Certificate'}
            </Text>
          </Pressable>
        </View>

        <Text style={s.label}>FSSAI License Number (14 digits)</Text>
        <TextInput
          style={s.input}
          value={fssaiNumber}
          onChangeText={t => setFssaiNumber(t.replace(/[^0-9]/g, ''))}
          placeholder="14-digit FSSAI number"
          placeholderTextColor={theme.colors.ink400}
          keyboardType="numeric"
          maxLength={14}
        />
        <View style={s.docRow}>
          {(stagedFssaiCert?.uri || restaurant?.fssaiCertificate) && (
            <Image
              source={{ uri: stagedFssaiCert?.uri || restaurant.fssaiCertificate }}
              style={s.docThumb}
            />
          )}
          <Pressable
            style={s.roseActionPill}
            onPress={() => pickSingleDocAsset(setStagedFssaiCert, 'fssai')}
          >
            <Text style={s.roseActionPillText}>
              {restaurant?.fssaiCertificate || stagedFssaiCert
                ? 'Change FSSAI Certificate'
                : 'Upload FSSAI Certificate'}
            </Text>
          </Pressable>
        </View>

        <Text style={s.label}>PAN (optional, 10-character)</Text>
        <TextInput
          style={s.input}
          value={pan}
          onChangeText={t => setPan(t.toUpperCase())}
          placeholder="10-character PAN"
          placeholderTextColor={theme.colors.ink400}
          maxLength={10}
          autoCapitalize="characters"
        />
        <View style={{ marginTop: 14 }}>
          <PrimaryBtn
            label="Save Compliance & Documents"
            onPress={handleSaveCompliance}
            loading={isSaving}
            variant="dark"
          />
        </View>
      </View>

      {/* Bank & Settlement Details */}
      <View style={s.card}>
        <View style={s.cardHeadRow}>
          <Text style={s.cardTitle}>Bank & Settlements</Text>
          {!!restaurant?.razorpayAccountId && (
            <View style={s.razorpayPill}>
              <Text style={s.razorpayPillText}>Linked: {restaurant.razorpayAccountId}</Text>
            </View>
          )}
        </View>
        <Text style={s.label}>Account Holder Name</Text>
        <TextInput style={s.input} value={accName} onChangeText={setAccName} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1.3 }}>
            <Text style={s.label}>Account Number</Text>
            <TextInput
              style={s.input}
              value={accNumber}
              onChangeText={setAccNumber}
              keyboardType="numeric"
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>IFSC Code</Text>
            <TextInput
              style={s.input}
              value={ifsc}
              onChangeText={t => setIfsc(t.toUpperCase())}
              autoCapitalize="characters"
              maxLength={11}
            />
          </View>
        </View>
        <View style={{ marginTop: 14 }}>
          <PrimaryBtn
            label="Save Bank Details"
            onPress={handleSaveBankDetails}
            loading={isSaving}
            variant="dark"
          />
        </View>
      </View>

      {/* Quick Close/Open */}
      <View style={s.card}>
        <Text style={s.cardTitle}>Quick Close / Open</Text>
        <View style={s.switchRow}>
          <Text style={s.switchLabel}>Manually Closed (auto-resets in 24h)</Text>
          <Switch
            value={manualClosed}
            onValueChange={handleToggleManualClose}
            trackColor={{ false: '#BBF7D0', true: theme.colors.brandRedBorder }}
            thumbColor={manualClosed ? theme.colors.brandPrimary : '#16A34A'}
          />
        </View>
        {manualClosed && (
          <>
            <View style={[s.cuisineWrap, { marginBottom: 8 }]}>
              {MANUAL_REASON_TEMPLATES.map(tpl => {
                const active = manualReason.trim() === tpl;
                return (
                  <TouchableOpacity
                    key={tpl}
                    style={[s.tplChip, active && s.tplChipActive]}
                    onPress={() => setManualReason(tpl)}
                  >
                    <Text style={[s.tplChipText, active && s.tplChipTextActive]}>{tpl}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <TextInput
              style={s.input}
              value={manualReason}
              onChangeText={setManualReason}
              placeholder="Reason (e.g. Kitchen maintenance)"
              placeholderTextColor={theme.colors.ink400}
            />
            <View style={{ marginTop: 12 }}>
              <PrimaryBtn
                label="Save Status"
                onPress={handleSaveManualStatus}
                loading={isSaving}
              />
            </View>
          </>
        )}
      </View>

      {/* Scheduled Closure */}
      <View style={s.card}>
        <Text style={s.cardTitle}>Schedule Closure</Text>
        <Text style={s.muted}>Block ordering during planned holidays or vacations.</Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>From</Text>
            <Pressable
              style={[s.input, s.datePickerBtn]}
              onPress={() => {
                setCalYear(new Date().getFullYear());
                setCalMonth(new Date().getMonth());
                setShowCalendar('from');
              }}
            >
              <Text
                style={{
                  color: schedFrom ? theme.colors.ink900 : theme.colors.ink400,
                  fontSize: 14,
                }}
              >
                {schedFrom || 'Start date'}
              </Text>
            </Pressable>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>Until</Text>
            <Pressable
              style={[s.input, s.datePickerBtn]}
              onPress={() => {
                setCalYear(new Date().getFullYear());
                setCalMonth(new Date().getMonth());
                setShowCalendar('until');
              }}
            >
              <Text
                style={{
                  color: schedUntil ? theme.colors.ink900 : theme.colors.ink400,
                  fontSize: 14,
                }}
              >
                {schedUntil || 'End date'}
              </Text>
            </Pressable>
          </View>
        </View>
        <Text style={s.label}>Reason</Text>
        <TextInput
          style={s.input}
          value={schedReason}
          onChangeText={setSchedReason}
          placeholder="e.g. Annual Holiday"
          placeholderTextColor={theme.colors.ink400}
        />
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
          <View style={{ flex: 1 }}>
            <PrimaryBtn
              label="Clear"
              onPress={handleClearScheduledClosure}
              variant="secondary"
            />
          </View>
          <View style={{ flex: 1.5 }}>
            <PrimaryBtn
              label="Save Closure"
              onPress={handleSaveScheduledClosure}
              loading={isSaving}
            />
          </View>
        </View>
      </View>

      {/* Weekly Timetable */}
      <View style={s.card}>
        <Text style={s.cardTitle}>Business Hours (IST)</Text>
        {businessHours.map((bh, idx) => (
          <View key={bh.day} style={s.dayRow}>
            <Text style={s.dayLabel}>{bh.day}</Text>
            <Switch
              value={bh.isOpen}
              onValueChange={v =>
                setBusinessHours(prev =>
                  prev.map((h, i) => (i === idx ? { ...h, isOpen: v } : h)),
                )
              }
              trackColor={{ false: theme.colors.line, true: '#BBF7D0' }}
              thumbColor={bh.isOpen ? '#16A34A' : theme.colors.ink400}
            />
            {bh.isOpen ? (
              <View style={s.timePair}>
                <Pressable style={s.timeBtn} onPress={() => openClockPicker(idx, 'openTime')}>
                  <Text style={s.timeBtnText}>{bh.openTime}</Text>
                </Pressable>
                <Text style={{ color: theme.colors.ink400 }}>–</Text>
                <Pressable style={s.timeBtn} onPress={() => openClockPicker(idx, 'closeTime')}>
                  <Text style={s.timeBtnText}>{bh.closeTime}</Text>
                </Pressable>
              </View>
            ) : (
              <Text style={s.closedDayText}>Closed</Text>
            )}
          </View>
        ))}
        <View style={{ marginTop: 14 }}>
          <PrimaryBtn
            label="Save Business Hours"
            onPress={handleSaveTimetable}
            loading={isSaving}
          />
        </View>
      </View>

      {/* Sign Out */}
      <TouchableOpacity style={s.signOutBtn} onPress={onSignOut} activeOpacity={0.85}>
        <Text style={s.signOutText}>Sign Out</Text>
      </TouchableOpacity>
      <View style={{ height: 40 }} />

      {/* Calendar Modal */}
      <Modal
        visible={showCalendar !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setShowCalendar(null)}
      >
        <View style={s.modalBackdrop}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>
              Select {showCalendar === 'from' ? 'Start' : 'End'} Date
            </Text>
            <View style={s.calHeader}>
              <Pressable
                onPress={() => {
                  if (calMonth === 0) {
                    setCalMonth(11);
                    setCalYear(calYear - 1);
                  } else setCalMonth(calMonth - 1);
                }}
              >
                <Text style={s.calArrow}>◀</Text>
              </Pressable>
              <Text style={s.calMonthText}>
                {[
                  'Jan',
                  'Feb',
                  'Mar',
                  'Apr',
                  'May',
                  'Jun',
                  'Jul',
                  'Aug',
                  'Sep',
                  'Oct',
                  'Nov',
                  'Dec',
                ][calMonth]}{' '}
                {calYear}
              </Text>
              <Pressable
                onPress={() => {
                  if (calMonth === 11) {
                    setCalMonth(0);
                    setCalYear(calYear + 1);
                  } else setCalMonth(calMonth + 1);
                }}
              >
                <Text style={s.calArrow}>▶</Text>
              </Pressable>
            </View>
            <View style={s.calGrid}>
              {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(d => (
                <Text key={d} style={s.calDayHead}>
                  {d}
                </Text>
              ))}
              {Array.from({ length: getFirstDayOfWeek(calYear, calMonth) }).map((_, i) => (
                <View key={`e-${i}`} style={s.calCell} />
              ))}
              {Array.from({ length: getDaysInMonth(calYear, calMonth) }).map((_, i) => {
                const day = i + 1;
                const ds = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(
                  day,
                ).padStart(2, '0')}`;
                const selected = ds === schedFrom || ds === schedUntil;
                return (
                  <Pressable
                    key={day}
                    style={[s.calCell, selected && s.calCellSelected]}
                    onPress={() => selectCalendarDate(day)}
                  >
                    <Text style={[s.calCellText, selected && s.calCellTextSelected]}>{day}</Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={{ marginTop: 14 }}>
              <PrimaryBtn
                label="Close"
                onPress={() => setShowCalendar(null)}
                variant="secondary"
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* Clock Picker Modal */}
      <Modal
        visible={clockPickerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setClockPickerVisible(false)}
      >
        <View style={s.modalBackdrop}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>
              {clockTarget?.field === 'openTime' ? 'Opening Time' : 'Closing Time'}
            </Text>
            <View style={s.clockRow}>
              <View style={s.clockCol}>
                <Pressable
                  style={s.clockStepBtn}
                  onPress={() => setClockHour(h => (h === 12 ? 1 : h + 1))}
                >
                  <Text style={s.clockArrow}>▲</Text>
                </Pressable>
                <Text style={s.clockDigit}>{String(clockHour).padStart(2, '0')}</Text>
                <Pressable
                  style={s.clockStepBtn}
                  onPress={() => setClockHour(h => (h === 1 ? 12 : h - 1))}
                >
                  <Text style={s.clockArrow}>▼</Text>
                </Pressable>
              </View>
              <Text style={s.clockColon}>:</Text>
              <View style={s.clockCol}>
                <Pressable
                  style={s.clockStepBtn}
                  onPress={() => setClockMinute(m => (m + 15) % 60)}
                >
                  <Text style={s.clockArrow}>▲</Text>
                </Pressable>
                <Text style={s.clockDigit}>{String(clockMinute).padStart(2, '0')}</Text>
                <Pressable
                  style={s.clockStepBtn}
                  onPress={() => setClockMinute(m => (m === 0 ? 45 : m - 15))}
                >
                  <Text style={s.clockArrow}>▼</Text>
                </Pressable>
              </View>
              <View style={s.periodCol}>
                {(['AM', 'PM'] as const).map(p => (
                  <Pressable
                    key={p}
                    style={[s.periodBtn, clockPeriod === p && s.periodBtnActive]}
                    onPress={() => setClockPeriod(p)}
                  >
                    <Text style={[s.periodBtnText, clockPeriod === p && s.periodBtnTextActive]}>
                      {p}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <View style={{ flex: 1 }}>
                <PrimaryBtn
                  label="Cancel"
                  onPress={() => setClockPickerVisible(false)}
                  variant="secondary"
                />
              </View>
              <View style={{ flex: 1 }}>
                <PrimaryBtn label="Set Time" onPress={applyClockTime} />
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  scroll: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 40 },

  btnBase: {
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  btnPrimary: { backgroundColor: theme.colors.brandPrimary },
  btnDark: { backgroundColor: theme.colors.dark },
  btnSecondary: {
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.line,
  },
  btnPrimaryText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '900' },
  btnSecondaryText: { color: theme.colors.ink900, fontSize: 13.5, fontWeight: '800' },

  uploadOverlay: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(24,24,27,0.62)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 9999,
  },
  uploadBox: {
    backgroundColor: theme.colors.white,
    padding: 24,
    borderRadius: 16,
    width: '78%',
    alignItems: 'center',
  },
  uploadTitle: { fontWeight: '900', marginBottom: 12, color: theme.colors.ink900, fontSize: 16 },
  uploadBar: {
    height: 8,
    width: '100%',
    backgroundColor: theme.colors.lineLight,
    borderRadius: 4,
    overflow: 'hidden',
  },
  uploadBarFill: { height: '100%', backgroundColor: theme.colors.brandPrimary, borderRadius: 4 },
  uploadPct: { marginTop: 10, fontSize: 13, color: theme.colors.ink500, fontWeight: '800' },

  heroCard: {
    backgroundColor: theme.colors.dark,
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: 'rgba(225,29,72,0.35)',
  },
  heroTopRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  heroLogo: {
    width: 56,
    height: 56,
    borderRadius: 14,
    backgroundColor: theme.colors.darkElevated,
  },
  heroLogoFallback: {
    width: 56,
    height: 56,
    borderRadius: 14,
    backgroundColor: theme.colors.brandPrimary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  heroLogoLetter: { color: '#FFFFFF', fontSize: 22, fontWeight: '900' },
  heroMicro: { color: '#FB7185', fontSize: 10, fontWeight: '800', letterSpacing: 0.7 },
  heroName: { color: '#FFFFFF', fontSize: 18, fontWeight: '900', marginTop: 2 },
  heroBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  livePill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  livePillOpen: { backgroundColor: 'rgba(74,222,128,0.16)' },
  livePillClosed: { backgroundColor: 'rgba(225,29,72,0.2)' },
  livePillText: { fontSize: 10, fontWeight: '900' },
  statusDarkPill: {
    backgroundColor: theme.colors.darkElevated,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  statusDarkPillText: { color: theme.colors.ink400, fontSize: 10, fontWeight: '800' },
  heroStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.darkElevated,
    borderRadius: 12,
    paddingVertical: 10,
  },
  heroStatTile: { flex: 1, alignItems: 'center' },
  heroStatVal: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
  heroStatLabel: { color: theme.colors.ink400, fontSize: 10.5, fontWeight: '700', marginTop: 2 },
  heroStatDivider: { width: 1, height: 22, backgroundColor: 'rgba(255,255,255,0.1)' },

  card: {
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    ...theme.shadow.card,
  },
  cardHeadRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    gap: 8,
  },
  cardTitle: { fontSize: 16.5, fontWeight: '900', color: theme.colors.ink900, marginBottom: 4 },
  muted: { fontSize: 12.5, color: theme.colors.ink500, marginBottom: 10, lineHeight: 18 },
  editChipBtn: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  editChipBtnText: { color: theme.colors.brandPrimary, fontSize: 12, fontWeight: '800' },

  bannerPreviewImg: {
    height: 100,
    width: 210,
    borderRadius: 12,
    backgroundColor: theme.colors.lineLight,
  },
  bannerDeleteBtn: {
    position: 'absolute',
    top: 6,
    right: 6,
    backgroundColor: 'rgba(24,24,27,0.75)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  bannerDeleteText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },

  profileSummary: { gap: 8 },
  profileDesc: { fontSize: 13, color: theme.colors.ink900, lineHeight: 19 },
  cuisineWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  cuisineTag: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  cuisineTagEdit: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandPrimary,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  cuisineTagText: { color: theme.colors.brandPrimary, fontSize: 11.5, fontWeight: '800' },
  metaLine: { fontSize: 12, color: theme.colors.ink500, fontWeight: '600' },

  label: {
    fontSize: 11.5,
    fontWeight: '800',
    color: theme.colors.ink500,
    marginTop: 10,
    marginBottom: 4,
  },
  input: {
    backgroundColor: theme.colors.brandCanvasDark,
    borderWidth: 1,
    borderColor: theme.colors.line,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: theme.colors.ink900,
  },

  segmentRow: { flexDirection: 'row', gap: 8 },
  segmentBtn: {
    flex: 1,
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.line,
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
  },
  segmentBtnActive: {
    backgroundColor: theme.colors.dark,
    borderColor: theme.colors.dark,
  },
  segmentBtnText: { fontSize: 12, fontWeight: '800', color: theme.colors.ink500 },
  segmentBtnTextActive: { color: '#FFFFFF' },

  darkSmallBtn: {
    backgroundColor: theme.colors.dark,
    borderRadius: 12,
    height: 42,
    paddingHorizontal: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  darkSmallBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },

  logoThumb: { width: 58, height: 58, borderRadius: 14, backgroundColor: theme.colors.lineLight },
  roseActionPill: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  roseActionPillText: { color: theme.colors.brandPrimary, fontSize: 12, fontWeight: '800' },
  pendingBadge: { color: '#D97706', fontSize: 11, fontWeight: '800', flex: 1 },
  uploadedTag: { color: '#16A34A', fontSize: 11.5, fontWeight: '800', flex: 1 },

  bannerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
  bannerMiniImg: {
    width: 104,
    height: 60,
    borderRadius: 8,
    backgroundColor: theme.colors.lineLight,
  },
  removeMiniBtn: {
    backgroundColor: theme.colors.brandPrimarySoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  removeMiniBtnText: { color: theme.colors.brandPrimary, fontSize: 12, fontWeight: '900' },
  addBannerBtn: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 8,
  },
  addBannerBtnText: { color: '#15803D', fontSize: 12.5, fontWeight: '800' },

  docRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 },
  docThumb: { width: 48, height: 48, borderRadius: 8, backgroundColor: theme.colors.lineLight },
  razorpayPill: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  razorpayPillText: { color: '#15803D', fontSize: 10, fontWeight: '800' },

  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  switchLabel: { fontSize: 13.5, fontWeight: '700', color: theme.colors.ink900, flex: 1 },
  tplChip: {
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.line,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  tplChipActive: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderColor: theme.colors.brandPrimary,
  },
  tplChipText: { color: theme.colors.ink500, fontSize: 11.5, fontWeight: '700' },
  tplChipTextActive: { color: theme.colors.brandPrimary, fontWeight: '800' },

  datePickerBtn: { justifyContent: 'center' },

  dayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineLight,
  },
  dayLabel: { width: 40, fontSize: 12.5, fontWeight: '900', color: theme.colors.ink900 },
  timePair: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  timeBtn: {
    backgroundColor: theme.colors.brandCanvasDark,
    borderWidth: 1,
    borderColor: theme.colors.line,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  timeBtnText: { fontSize: 12, fontWeight: '700', color: theme.colors.ink900 },
  closedDayText: { fontSize: 12, fontWeight: '700', color: theme.colors.brandPrimary },

  signOutBtn: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    borderRadius: 14,
    height: 46,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 4,
  },
  signOutText: { color: theme.colors.brandPrimary, fontSize: 14.5, fontWeight: '900' },

  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(24,24,27,0.62)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: theme.colors.white,
    borderRadius: 20,
    padding: 18,
    ...theme.shadow.heavy,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '900',
    color: theme.colors.ink900,
    textAlign: 'center',
    marginBottom: 12,
  },
  calHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  calArrow: { fontSize: 16, fontWeight: '900', color: theme.colors.brandPrimary, padding: 6 },
  calMonthText: { fontSize: 15, fontWeight: '800', color: theme.colors.ink900 },
  calGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  calDayHead: {
    width: '14.28%',
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '800',
    color: theme.colors.ink400,
    marginBottom: 6,
  },
  calCell: {
    width: '14.28%',
    aspectRatio: 1,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 999,
  },
  calCellSelected: { backgroundColor: theme.colors.brandPrimary },
  calCellText: { fontSize: 13, fontWeight: '700', color: theme.colors.ink900 },
  calCellTextSelected: { color: '#FFFFFF', fontWeight: '900' },

  clockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    marginVertical: 8,
  },
  clockCol: { alignItems: 'center', gap: 6 },
  clockStepBtn: {
    backgroundColor: theme.colors.lineLight,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  clockArrow: { fontSize: 14, fontWeight: '900', color: theme.colors.ink900 },
  clockDigit: { fontSize: 28, fontWeight: '900', color: theme.colors.ink900 },
  clockColon: { fontSize: 24, fontWeight: '900', color: theme.colors.ink500 },
  periodCol: { gap: 6, marginLeft: 8 },
  periodBtn: {
    backgroundColor: theme.colors.lineLight,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  periodBtnActive: { backgroundColor: theme.colors.brandPrimary },
  periodBtnText: { fontSize: 13, fontWeight: '800', color: theme.colors.ink500 },
  periodBtnTextActive: { color: '#FFFFFF' },
});
