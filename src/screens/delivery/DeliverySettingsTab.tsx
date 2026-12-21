import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { BadgeCheckIcon, LocationPinIcon, ScooterIcon } from '../../components/SvgIcons';
import { useToast } from '../../context/ToastContext';
import {
  getDeliverySettings,
  setDeliveryMode,
  updateDeliverySettings,
  type DeliverySettingsSnapshot,
} from '../../services/deliveryApi';
import {
  checkLocationServicesEnabled,
  getCurrentPosition,
  requestLocationPermission,
} from '../../services/locationService';
import { theme } from '../../theme/tokens';

type Mode = 'OFFLINE' | 'ONLINE_AVAILABLE' | 'ONLINE_BUSY' | 'PAUSED';
type EditableMode = Exclude<Mode, 'ONLINE_BUSY'>;

type Props = {
  idToken: string;
  partnerName: string;
  partnerRole: string;
  onPartnerNameUpdate?: (newName: string) => void;
  onSignOut: () => void;
  mode: Mode;
  setMode: (mode: Mode) => void;
};

const MODE_OPTIONS: {
  label: string;
  value: EditableMode;
  description: string;
}[] = [
  {
    label: 'Available',
    value: 'ONLINE_AVAILABLE',
    description: 'Receive new delivery requests',
  },
  {
    label: 'Paused',
    value: 'PAUSED',
    description: 'Stay online without receiving new requests',
  },
  {
    label: 'Offline',
    value: 'OFFLINE',
    description: 'Pause your delivery shift',
  },
];

const getInitials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() || '')
    .join('') || 'D';

const formatMode = (mode: Mode) => {
  if (mode === 'ONLINE_AVAILABLE') return 'Available';
  if (mode === 'ONLINE_BUSY') return 'On delivery';
  return mode.charAt(0) + mode.slice(1).toLowerCase();
};

export function DeliverySettingsTab({
  idToken,
  partnerName,
  partnerRole,
  onPartnerNameUpdate,
  onSignOut,
  mode,
  setMode,
}: Props) {
  const { showToast } = useToast();
  const { width } = useWindowDimensions();
  const horizontalPadding = width < 360 ? 16 : 20;
  const [settings, setSettings] = useState<DeliverySettingsSnapshot | null>(null);
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [savingMode, setSavingMode] = useState(false);
  const [savingPreferences, setSavingPreferences] = useState(false);
  const [savingPayout, setSavingPayout] = useState(false);
  const [editingPayout, setEditingPayout] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(partnerName);
  const [savingName, setSavingName] = useState(false);
  const [accountName, setAccountName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifsc, setIfsc] = useState('');
  const [payoutState, setPayoutState] = useState('');
  const [payoutPincode, setPayoutPincode] = useState('');

  const loadSettings = useCallback(
    async (showLoader = true) => {
      if (showLoader) setLoadingSettings(true);
      try {
        const snapshot = await getDeliverySettings(idToken);
        setSettings(snapshot);
        setMode(snapshot.profile.mode);
        setNameDraft(snapshot.profile.name || partnerName);
        setAccountName(snapshot.bankDetails.accountName);
        setIfsc(snapshot.bankDetails.ifsc);
      } catch (error: any) {
        showToast({
          type: 'error',
          title: 'Settings unavailable',
          body: error.message || 'Could not load your delivery settings.',
        });
      } finally {
        if (showLoader) setLoadingSettings(false);
      }
    },
    [idToken, setMode, showToast],
  );

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleModeChange = async (newMode: EditableMode) => {
    setSavingMode(true);
    try {
      let coords: { lat: number; lng: number } | undefined;
      if (newMode === 'ONLINE_AVAILABLE') {
        const granted = await requestLocationPermission();
        if (!granted) {
          showToast({
            type: 'error',
            title: 'Location permission required',
            body: 'Allow location access before going available.',
          });
          return;
        }

        const gpsEnabled = await checkLocationServicesEnabled();
        if (!gpsEnabled) {
          showToast({
            type: 'error',
            title: 'GPS required',
            body: 'Enable device location before going available.',
          });
          return;
        }

        const position = await getCurrentPosition().catch(() => null);
        if (!position) {
          showToast({
            type: 'error',
            title: 'Location unavailable',
            body: 'Wait for a live GPS fix and try again.',
          });
          return;
        }
        coords = { lat: position.latitude, lng: position.longitude };
      }

      await setDeliveryMode(idToken, newMode, coords);
      setMode(newMode);
      setSettings(current =>
        current ? { ...current, profile: { ...current.profile, mode: newMode } } : current,
      );
      showToast({
        type: 'success',
        title: 'Availability updated',
        body: `You are now ${formatMode(newMode).toLowerCase()}.`,
      });
    } catch (error: any) {
      showToast({
        type: 'error',
        title: 'Could not update availability',
        body: error.message || 'Please try again.',
      });
    } finally {
      setSavingMode(false);
    }
  };

  const saveNotificationSettings = async (
    update: Partial<DeliverySettingsSnapshot['notificationSettings']>,
  ) => {
    setSavingPreferences(true);
    try {
      await updateDeliverySettings(idToken, {
        deliveryProfile: { notificationSettings: update },
      });
      setSettings(current =>
        current
          ? {
              ...current,
              notificationSettings: { ...current.notificationSettings, ...update },
            }
          : current,
      );
    } catch (error: any) {
      showToast({
        type: 'error',
        title: 'Preference not saved',
        body: error.message || 'Please try again.',
      });
    } finally {
      setSavingPreferences(false);
    }
  };

  const changeDispatchRadius = (change: number) => {
    const currentRadius = settings?.notificationSettings.maxDispatchRadiusKm ?? 5;
    const nextRadius = Math.min(25, Math.max(1, currentRadius + change));
    if (nextRadius !== currentRadius) {
      saveNotificationSettings({ maxDispatchRadiusKm: nextRadius });
    }
  };

  const handleSavePayout = async () => {
    const normalizedAccount = accountNumber.replace(/\s/g, '');
    const normalizedIfsc = ifsc.trim().toUpperCase();
    if (accountName.trim().length < 2) {
      showToast({
        type: 'error',
        title: 'Account name required',
        body: 'Enter the name registered with your bank.',
      });
      return;
    }
    if (!/^\d{6,34}$/.test(normalizedAccount)) {
      showToast({
        type: 'error',
        title: 'Check account number',
        body: 'Enter the complete bank account number using digits only.',
      });
      return;
    }
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(normalizedIfsc)) {
      showToast({
        type: 'error',
        title: 'Check IFSC code',
        body: 'Enter a valid 11-character IFSC code.',
      });
      return;
    }

    setSavingPayout(true);
    try {
      const trimmedState = payoutState.trim();
      const trimmedPincode = payoutPincode.trim();
      await updateDeliverySettings(idToken, {
        bankDetails: {
          accountName: accountName.trim(),
          accountNumber: normalizedAccount,
          ifsc: normalizedIfsc,
        },
        ...(trimmedState || trimmedPincode
          ? {
              address: {
                ...(trimmedState ? { state: trimmedState } : {}),
                ...(trimmedPincode ? { zipCode: trimmedPincode } : {}),
              },
            }
          : {}),
      });
      await loadSettings(false);
      setAccountNumber('');
      setEditingPayout(false);
      showToast({
        type: 'success',
        title: 'Payout details saved',
        body: 'Your bank details were submitted for verification.',
      });
    } catch (error: any) {
      showToast({
        type: 'error',
        title: 'Payout details not saved',
        body: error.message || 'Please try again.',
      });
    } finally {
      setSavingPayout(false);
    }
  };

  const cancelPayoutEdit = () => {
    setAccountName(settings?.bankDetails.accountName || '');
    setIfsc(settings?.bankDetails.ifsc || '');
    setAccountNumber('');
    setEditingPayout(false);
  };

  const handleSaveName = async () => {
    const trimmed = nameDraft.trim();
    if (trimmed.length < 2) {
      showToast({
        type: 'error',
        title: 'Invalid name',
        body: 'Enter a name with at least 2 characters.',
      });
      return;
    }
    setSavingName(true);
    try {
      await updateDeliverySettings(idToken, { name: trimmed });
      setSettings(current =>
        current ? { ...current, profile: { ...current.profile, name: trimmed } } : current,
      );
      onPartnerNameUpdate?.(trimmed);
      setEditingName(false);
      showToast({
        type: 'success',
        title: 'Name updated',
        body: `Your display name is now ${trimmed}.`,
      });
    } catch (error: any) {
      showToast({
        type: 'error',
        title: 'Could not update name',
        body: error.message || 'Please try again.',
      });
    } finally {
      setSavingName(false);
    }
  };

  const profile = settings?.profile;
  const hasActiveOrder = mode === 'ONLINE_BUSY' || profile?.hasActiveOrder === true;
  const shownName = profile?.name || partnerName;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingHorizontal: horizontalPadding }]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.headingRow}>
        <View>
          <Text style={styles.pageTitle}>Settings</Text>
          <Text style={styles.pageSubtitle}>Manage your delivery profile and preferences</Text>
        </View>
        {loadingSettings ? <ActivityIndicator color={theme.colors.brandPrimary} /> : null}
      </View>

      {loadingSettings && !settings ? (
        <View style={styles.loadingCard}>
          <ActivityIndicator color={theme.colors.brandPrimary} />
          <Text style={styles.mutedText}>Loading your settings…</Text>
        </View>
      ) : !settings ? (
        <View style={styles.loadingCard}>
          <Text style={styles.sectionTitle}>Could not load settings</Text>
          <Text style={styles.mutedText}>Check your connection and try again.</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => loadSettings()}>
            <Text style={styles.retryButtonText}>Try again</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          <View style={styles.profileCard}>
            <View style={styles.avatar}>
              {profile?.profilePic ? (
                <Image source={{ uri: profile.profilePic }} style={styles.avatarImage} />
              ) : (
                <Text style={styles.avatarInitials}>{getInitials(shownName)}</Text>
              )}
            </View>
            <View style={styles.profileInfo}>
              <View style={styles.profileNameRow}>
                <Text style={[styles.profileName, { flexShrink: 1 }]} numberOfLines={1}>
                  {shownName}
                </Text>
                <TouchableOpacity
                  style={styles.editNamePill}
                  onPress={() => {
                    setNameDraft(shownName);
                    setEditingName(v => !v);
                  }}
                  activeOpacity={0.75}
                >
                  <Text style={styles.editNamePillText}>{editingName ? 'Close' : 'Edit'}</Text>
                </TouchableOpacity>
              </View>
              <View style={styles.roleBadge}>
                <Text style={styles.roleBadgeText}>DELIVERY PARTNER</Text>
              </View>
              <Text style={styles.profileContact} numberOfLines={1}>
                {profile?.phone || profile?.email || partnerRole}
              </Text>
            </View>
            <View style={[styles.statusPill, hasActiveOrder && styles.statusPillBusy]}>
              <View style={[styles.statusDot, hasActiveOrder && styles.statusDotBusy]} />
              <Text style={[styles.statusText, hasActiveOrder && styles.statusTextBusy]}>
                {hasActiveOrder ? 'On delivery' : formatMode(mode)}
              </Text>
            </View>
          </View>

          {editingName && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Change Display Name</Text>
              <TextInput
                style={styles.input}
                value={nameDraft}
                onChangeText={setNameDraft}
                placeholder="Enter your name"
                placeholderTextColor={theme.colors.ink400}
                autoCapitalize="words"
                editable={!savingName}
              />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <TouchableOpacity
                  style={[styles.secondaryButton, { flex: 1, marginTop: 0 }]}
                  onPress={() => {
                    setNameDraft(shownName);
                    setEditingName(false);
                  }}
                  disabled={savingName}
                >
                  <Text style={styles.secondaryButtonText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.primaryButton, { flex: 1, marginTop: 0 }]}
                  onPress={handleSaveName}
                  disabled={savingName}
                >
                  {savingName ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.primaryButtonText}>Save Name</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          )}

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Availability</Text>
            <Text style={styles.sectionDescription}>
              Choose whether you can receive delivery requests.
            </Text>
            {hasActiveOrder ? (
              <View style={styles.activeOrderNotice}>
                <Text style={styles.activeOrderNoticeTitle}>Delivery in progress</Text>
                <Text style={styles.activeOrderNoticeText}>
                  Availability cannot be changed while an order is assigned to you.
                </Text>
              </View>
            ) : null}
            {MODE_OPTIONS.map(option => {
              const selected = mode === option.value;
              return (
                <TouchableOpacity
                  key={option.value}
                  style={[styles.modeRow, selected && styles.modeRowSelected]}
                  onPress={() => handleModeChange(option.value)}
                  disabled={savingMode || hasActiveOrder}
                  accessibilityRole="button"
                  accessibilityState={{ selected, disabled: savingMode || hasActiveOrder }}
                >
                  <View
                    style={[
                      styles.modeIndicator,
                      selected && styles.modeIndicatorSelected,
                      option.value === 'OFFLINE' && styles.modeIndicatorOffline,
                      option.value === 'PAUSED' && styles.modeIndicatorPaused,
                    ]}
                  />
                  <View style={styles.modeCopy}>
                    <Text style={[styles.modeLabel, selected && styles.modeLabelSelected]}>
                      {option.label}
                    </Text>
                    <Text style={styles.modeDescription}>{option.description}</Text>
                  </View>
                  {savingMode && selected ? (
                    <ActivityIndicator color={theme.colors.brandPrimary} size="small" />
                  ) : selected ? (
                    <Text style={styles.selectedCheck}>✓</Text>
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Order preferences</Text>
            <Text style={styles.sectionDescription}>
              Control nearby order alerts and your preferred dispatch radius.
            </Text>
            <View style={styles.preferenceRow}>
              <View style={styles.preferenceCopy}>
                <Text style={styles.preferenceTitle}>Nearby order alerts</Text>
                <Text style={styles.preferenceDescription}>
                  Get notified when eligible orders are available nearby.
                </Text>
              </View>
              {savingPreferences ? (
                <ActivityIndicator color={theme.colors.brandPrimary} size="small" />
              ) : (
                <Switch
                  value={settings.notificationSettings.nearbyOrderAlerts}
                  onValueChange={value => saveNotificationSettings({ nearbyOrderAlerts: value })}
                  trackColor={{ true: theme.colors.brandPrimary, false: theme.colors.line }}
                  thumbColor={theme.colors.white}
                  disabled={savingPreferences}
                  accessibilityLabel="Nearby order alerts"
                />
              )}
            </View>
            <View style={styles.radiusRow}>
              <View style={styles.preferenceCopy}>
                <Text style={styles.preferenceTitle}>Dispatch radius</Text>
                <Text style={styles.preferenceDescription}>
                  Maximum distance for nearby order matching.
                </Text>
              </View>
              <View style={styles.radiusStepper}>
                <TouchableOpacity
                  style={styles.stepButton}
                  onPress={() => changeDispatchRadius(-1)}
                  disabled={savingPreferences || settings.notificationSettings.maxDispatchRadiusKm <= 1}
                  accessibilityLabel="Decrease dispatch radius"
                >
                  <Text style={styles.stepButtonText}>−</Text>
                </TouchableOpacity>
                <Text style={styles.radiusValue}>
                  {settings.notificationSettings.maxDispatchRadiusKm}
                  <Text style={styles.radiusUnit}> km</Text>
                </Text>
                <TouchableOpacity
                  style={styles.stepButton}
                  onPress={() => changeDispatchRadius(1)}
                  disabled={savingPreferences || settings.notificationSettings.maxDispatchRadiusKm >= 25}
                  accessibilityLabel="Increase dispatch radius"
                >
                  <Text style={styles.stepButtonText}>+</Text>
                </TouchableOpacity>
              </View>
            </View>
            <Text style={styles.fieldHint}>Choose a radius between 1 and 25 km.</Text>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Delivery profile</Text>
            <Text style={styles.sectionDescription}>
              These details are managed by TownPulse support.
            </Text>
            <View style={styles.infoRow}>
              <ScooterIcon size={18} color={theme.colors.brandPrimary} />
              <Text style={styles.infoLabel}>Vehicle</Text>
              <Text style={styles.infoValue}>{profile?.vehicleType || 'Not set'}</Text>
            </View>
            <View style={styles.infoRow}>
              <LocationPinIcon size={18} color={theme.colors.brandPrimary} />
              <Text style={styles.infoLabel}>City</Text>
              <Text style={styles.infoValue}>{profile?.assignedCity || 'Not assigned'}</Text>
            </View>
            <View style={[styles.infoRow, styles.infoRowLast]}>
              <LocationPinIcon size={18} color={theme.colors.brandPrimary} />
              <Text style={styles.infoLabel}>Delivery area</Text>
              <Text style={styles.infoValue} numberOfLines={2}>
                {profile?.assignedArea?.name || 'Based on your service area'}
              </Text>
            </View>
          </View>

          <View style={styles.section}>
            <View style={styles.sectionHeadingRow}>
              <View style={styles.sectionHeadingCopy}>
                <Text style={styles.sectionTitle}>Payout account</Text>
                <Text style={styles.sectionDescription}>
                  Bank details used for delivery partner payouts.
                </Text>
              </View>
              {settings.bankDetails.hasAccount ? (
                <View
                  style={[
                    styles.verificationBadge,
                    settings.bankDetails.isVerified && styles.verificationBadgeVerified,
                  ]}
                >
                  {settings.bankDetails.isVerified ? (
                    <BadgeCheckIcon size={14} color={theme.colors.success} />
                  ) : null}
                  <Text
                    style={[
                      styles.verificationText,
                      settings.bankDetails.isVerified && styles.verificationTextVerified,
                    ]}
                  >
                    {settings.bankDetails.isVerified ? 'Verified' : 'Pending'}
                  </Text>
                </View>
              ) : null}
            </View>

            {settings.bankDetails.hasAccount && !editingPayout ? (
              <>
                <View style={styles.payoutSummary}>
                  <Text style={styles.payoutAccountName}>
                    {settings.bankDetails.accountName || 'Bank account'}
                  </Text>
                  <Text style={styles.payoutAccountNumber}>
                    Account ending in •••• {settings.bankDetails.accountNumberLast4}
                  </Text>
                  <Text style={styles.payoutIfsc}>IFSC · {settings.bankDetails.ifsc}</Text>
                </View>
                <TouchableOpacity
                  style={styles.secondaryButton}
                  onPress={() => setEditingPayout(true)}
                >
                  <Text style={styles.secondaryButtonText}>Update payout details</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <Text style={styles.fieldLabel}>Account holder name</Text>
                <TextInput
                  style={styles.input}
                  value={accountName}
                  onChangeText={setAccountName}
                  placeholder="Name registered with your bank"
                  placeholderTextColor={theme.colors.ink400}
                  autoCapitalize="words"
                  editable={!savingPayout}
                />
                <Text style={styles.fieldLabel}>Bank account number</Text>
                <TextInput
                  style={styles.input}
                  value={accountNumber}
                  onChangeText={setAccountNumber}
                  placeholder={
                    settings.bankDetails.hasAccount
                      ? `Enter full number (ending ${settings.bankDetails.accountNumberLast4})`
                      : 'Enter bank account number'
                  }
                  placeholderTextColor={theme.colors.ink400}
                  keyboardType="number-pad"
                  secureTextEntry
                  editable={!savingPayout}
                />
                <Text style={styles.fieldLabel}>IFSC code</Text>
                <TextInput
                  style={styles.input}
                  value={ifsc}
                  onChangeText={value => setIfsc(value.toUpperCase())}
                  placeholder="e.g. HDFC0001234"
                  placeholderTextColor={theme.colors.ink400}
                  autoCapitalize="characters"
                  maxLength={11}
                  editable={!savingPayout}
                />
                <Text style={styles.fieldLabel}>State (optional)</Text>
                <TextInput
                  style={styles.input}
                  value={payoutState}
                  onChangeText={setPayoutState}
                  placeholder="e.g. Delhi, Maharashtra"
                  placeholderTextColor={theme.colors.ink400}
                  autoCapitalize="words"
                  editable={!savingPayout}
                />
                <Text style={styles.fieldLabel}>Pincode (optional)</Text>
                <TextInput
                  style={styles.input}
                  value={payoutPincode}
                  onChangeText={value => setPayoutPincode(value.replace(/[^0-9]/g, ''))}
                  placeholder="6-digit pincode"
                  placeholderTextColor={theme.colors.ink400}
                  keyboardType="number-pad"
                  maxLength={6}
                  editable={!savingPayout}
                />
                <Text style={styles.fieldHint}>
                  Your account number is stored securely and is never displayed in full.
                </Text>
                <TouchableOpacity
                  style={[styles.primaryButton, savingPayout && styles.buttonDisabled]}
                  onPress={handleSavePayout}
                  disabled={savingPayout}
                >
                  {savingPayout ? (
                    <ActivityIndicator color={theme.colors.white} />
                  ) : (
                    <Text style={styles.primaryButtonText}>Save payout details</Text>
                  )}
                </TouchableOpacity>
                {settings.bankDetails.hasAccount ? (
                  <TouchableOpacity
                    style={styles.cancelButton}
                    onPress={cancelPayoutEdit}
                    disabled={savingPayout}
                  >
                    <Text style={styles.cancelButtonText}>Cancel</Text>
                  </TouchableOpacity>
                ) : null}
              </>
            )}
          </View>

          <View style={styles.accountSection}>
            <Text style={styles.sectionTitle}>Account</Text>
            <View style={styles.accountRow}>
              <Text style={styles.accountLabel}>Phone</Text>
              <Text style={styles.accountValue}>{profile?.phone || 'Not provided'}</Text>
            </View>
            <View style={styles.accountRow}>
              <Text style={styles.accountLabel}>Email</Text>
              <Text style={styles.accountValue} numberOfLines={1}>
                {profile?.email || 'Not provided'}
              </Text>
            </View>
          </View>

          <View style={styles.footer}>
            <ScooterIcon size={20} color={theme.colors.brandPrimary} />
            <Text style={styles.footerText}>TownPulse Delivery Partner</Text>
          </View>

          <TouchableOpacity style={styles.signOutButton} onPress={onSignOut}>
            <Text style={styles.signOutText}>Log out</Text>
          </TouchableOpacity>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.brandCanvasDark },
  content: { paddingTop: 20, paddingBottom: 36 },
  headingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  pageTitle: { color: theme.colors.ink900, fontSize: 24, fontWeight: '900' },
  pageSubtitle: { color: theme.colors.ink500, fontSize: 12, marginTop: 3 },
  loadingCard: {
    backgroundColor: theme.colors.white,
    borderRadius: 18,
    padding: 24,
    alignItems: 'center',
    gap: 12,
    ...theme.shadow.card,
  },
  mutedText: { color: theme.colors.ink500, fontSize: 13, textAlign: 'center' },
  retryButton: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    backgroundColor: theme.colors.brandPrimarySoft,
    borderRadius: 999,
    marginTop: 4,
  },
  retryButtonText: { color: theme.colors.brandPrimary, fontSize: 13, fontWeight: '800' },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.dark,
    borderRadius: 18,
    padding: 16,
    marginBottom: 16,
    borderLeftWidth: 4,
    borderLeftColor: theme.colors.brandPrimary,
    ...theme.shadow.card,
  },
  avatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.brandPrimarySoft,
    overflow: 'hidden',
  },
  avatarImage: { width: '100%', height: '100%' },
  avatarInitials: { color: theme.colors.brandPrimary, fontSize: 18, fontWeight: '900' },
  profileInfo: { flex: 1, minWidth: 0, marginLeft: 12, marginRight: 8 },
  profileNameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  editNamePill: {
    backgroundColor: 'rgba(225,29,72,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(251,113,133,0.45)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  editNamePillText: {
    color: theme.colors.brandRedLight,
    fontSize: 10.5,
    fontWeight: '800',
  },
  profileName: { color: theme.colors.white, fontSize: 16, fontWeight: '900' },
  roleBadge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(225,29,72,0.16)',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginTop: 5,
  },
  roleBadgeText: {
    color: theme.colors.brandRedLight,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  profileContact: { color: '#D4D4D8', fontSize: 11, marginTop: 5 },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    backgroundColor: 'rgba(22,163,74,0.16)',
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  statusPillBusy: { backgroundColor: 'rgba(225,29,72,0.18)' },
  statusDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: theme.colors.success, marginRight: 5 },
  statusDotBusy: { backgroundColor: theme.colors.brandRedLight },
  statusText: { color: '#86EFAC', fontSize: 10, fontWeight: '800' },
  statusTextBusy: { color: theme.colors.brandRedLight },
  section: {
    backgroundColor: theme.colors.white,
    borderRadius: 18,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    ...theme.shadow.card,
  },
  sectionTitle: { color: theme.colors.ink900, fontSize: 16, fontWeight: '900' },
  sectionDescription: {
    color: theme.colors.ink500,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 4,
    marginBottom: 14,
  },
  activeOrderNotice: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderColor: theme.colors.brandRedBorder,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  activeOrderNoticeTitle: { color: theme.colors.brandPrimary, fontSize: 13, fontWeight: '800' },
  activeOrderNoticeText: { color: theme.colors.ink700, fontSize: 12, lineHeight: 17, marginTop: 3 },
  modeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.line,
    borderRadius: 14,
    padding: 13,
    marginBottom: 8,
  },
  modeRowSelected: { backgroundColor: theme.colors.brandPrimarySoft, borderColor: theme.colors.brandRedBorder },
  modeIndicator: { width: 10, height: 10, borderRadius: 5, backgroundColor: theme.colors.success },
  modeIndicatorSelected: { backgroundColor: theme.colors.brandPrimary },
  modeIndicatorOffline: { backgroundColor: theme.colors.ink400 },
  modeIndicatorPaused: { backgroundColor: '#D97706' },
  modeCopy: { flex: 1, minWidth: 0, marginHorizontal: 11 },
  modeLabel: { color: theme.colors.ink900, fontSize: 13, fontWeight: '800' },
  modeLabelSelected: { color: theme.colors.brandPrimary },
  modeDescription: { color: theme.colors.ink500, fontSize: 11, lineHeight: 15, marginTop: 2 },
  selectedCheck: { color: theme.colors.brandPrimary, fontSize: 18, fontWeight: '900' },
  preferenceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  preferenceCopy: { flex: 1, minWidth: 0, marginRight: 12 },
  preferenceTitle: { color: theme.colors.ink900, fontSize: 13, fontWeight: '800' },
  preferenceDescription: { color: theme.colors.ink500, fontSize: 11, lineHeight: 15, marginTop: 3 },
  radiusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: theme.colors.lineLight,
    paddingTop: 14,
    marginTop: 10,
  },
  radiusStepper: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepButton: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.brandPrimarySoft,
  },
  stepButtonText: { color: theme.colors.brandPrimary, fontSize: 20, fontWeight: '800', lineHeight: 23 },
  radiusValue: { color: theme.colors.ink900, fontSize: 15, fontWeight: '900', minWidth: 42, textAlign: 'center' },
  radiusUnit: { color: theme.colors.ink500, fontSize: 11, fontWeight: '700' },
  fieldHint: { color: theme.colors.ink400, fontSize: 11, lineHeight: 15, marginTop: 8 },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 46,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineLight,
    gap: 10,
  },
  infoRowLast: { borderBottomWidth: 0 },
  infoLabel: { color: theme.colors.ink500, fontSize: 12, flex: 1 },
  infoValue: { color: theme.colors.ink900, fontSize: 12, fontWeight: '800', maxWidth: '54%', textAlign: 'right' },
  sectionHeadingRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  sectionHeadingCopy: { flex: 1, minWidth: 0, marginRight: 8 },
  verificationBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    backgroundColor: '#FFF7ED',
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  verificationBadgeVerified: { backgroundColor: '#F0FDF4' },
  verificationText: { color: '#C2410C', fontSize: 10, fontWeight: '800' },
  verificationTextVerified: { color: theme.colors.success },
  payoutSummary: {
    backgroundColor: theme.colors.brandCanvasDark,
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
  },
  payoutAccountName: { color: theme.colors.ink900, fontSize: 14, fontWeight: '800' },
  payoutAccountNumber: { color: theme.colors.ink700, fontSize: 12, marginTop: 5 },
  payoutIfsc: { color: theme.colors.ink500, fontSize: 11, fontWeight: '700', marginTop: 3 },
  fieldLabel: { color: theme.colors.ink700, fontSize: 12, fontWeight: '800', marginBottom: 6, marginTop: 10 },
  input: {
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.line,
    borderRadius: 12,
    minHeight: 46,
    paddingHorizontal: 12,
    color: theme.colors.ink900,
    fontSize: 13,
  },
  primaryButton: {
    backgroundColor: theme.colors.brandPrimary,
    minHeight: 46,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    marginTop: 14,
  },
  buttonDisabled: { opacity: 0.65 },
  primaryButtonText: { color: theme.colors.white, fontSize: 13, fontWeight: '900' },
  secondaryButton: {
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    backgroundColor: theme.colors.brandPrimarySoft,
    minHeight: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  secondaryButtonText: { color: theme.colors.brandPrimary, fontSize: 12, fontWeight: '800' },
  cancelButton: { alignItems: 'center', paddingVertical: 12 },
  cancelButtonText: { color: theme.colors.ink500, fontSize: 12, fontWeight: '700' },
  accountSection: {
    backgroundColor: theme.colors.white,
    borderRadius: 18,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
  },
  accountRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineLight,
    paddingVertical: 11,
    gap: 12,
  },
  accountLabel: { color: theme.colors.ink500, fontSize: 12 },
  accountValue: { color: theme.colors.ink900, fontSize: 12, fontWeight: '700', flexShrink: 1, textAlign: 'right' },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 12 },
  footerText: { color: theme.colors.ink500, fontSize: 12, fontWeight: '700' },
  signOutButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    backgroundColor: theme.colors.white,
    marginTop: 16,
  },
  signOutText: { color: theme.colors.brandPrimary, fontSize: 14, fontWeight: '800' },
});
