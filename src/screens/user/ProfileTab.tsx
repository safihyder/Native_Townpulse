/**
 * ProfileTab.tsx — Modern Light Red & Light Black user profile and account menu
 */

import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Image,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { appConfig } from '../../config/appConfig';
import {
  deactivateTownPulseAccount,
  updateTownPulseUserEmail,
  type SyncedTownPulseSession,
} from '../../services/backendAuth';
import { getFreshFirebaseIdToken } from '../../services/firebaseAuth';
import { LocationSelectorModal } from './LocationSelectorModal';
import {
  BadgeCheckIcon,
  BriefcaseIcon,
  ChevronLeftIcon,
  LocationPinIcon,
  ReceiptIcon,
} from '../../components/SvgIcons';
import { useToast } from '../../context/ToastContext';
import { PressableScale } from '../../components/PressableScale';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { theme } from '../../theme/tokens';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Props = {
  session: SyncedTownPulseSession;
  onSignOut: () => void;
  onSessionUpdate: (newSession: SyncedTownPulseSession) => void;
  onApplyPress: () => void;
  onOpenOrders: () => void;
  onBackToHome: () => void;
};

export default function ProfileTab({
  session,
  onSignOut,
  onSessionUpdate,
  onApplyPress,
  onOpenOrders,
  onBackToHome,
}: Props) {
  const { showToast } = useToast();
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [locModalVisible, setLocModalVisible] = useState(false);
  const [logoutConfirmVisible, setLogoutConfirmVisible] = useState(false);
  const [deleteConfirmVisible, setDeleteConfirmVisible] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);

  // Form State
  const [name, setName] = useState(session.user.name || '');
  const [email, setEmail] = useState(session.user.email || '');

  // Address state (kept for save functionality)
  const street = session.user.address?.street || '';
  const city = session.user.address?.city || '';
  const stateStr = session.user.address?.state || '';
  const zipCode = session.user.address?.zipCode || '';

  const getInitials = (n: string) =>
    n
      .split(' ')
      .filter(Boolean)
      .map(w => w[0])
      .join('')
      .substring(0, 2)
      .toUpperCase() || 'TP';

  const joinDate = new Date((session.user as any).createdAt || Date.now()).toLocaleDateString('en-GB');

  useEffect(() => {
    if (!isEditing) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setIsEditing(false);
      return true;
    });
    return () => sub.remove();
  }, [isEditing]);

  const handleCancelEdit = () => {
    setName(session.user.name || '');
    setEmail(session.user.email || '');
    setIsEditing(false);
  };

  const handleDeleteAccount = async () => {
    try {
      setDeletingAccount(true);
      const idToken = await getFreshFirebaseIdToken().catch(() => session.idToken);
      await deactivateTownPulseAccount(idToken);
      showToast({
        type: 'success',
        title: 'Account Deleted',
        body: 'Your account has been deleted.',
      });
      onSignOut();
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Delete Failed',
        body: err?.message || 'Could not delete your account. Please try again.',
      });
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleSave = async () => {
    if (!name.trim()) {
      showToast({ type: 'error', title: 'Error', body: 'Name is required' });
      return;
    }

    const nextEmail = email.trim().toLowerCase();
    const currentEmail = (session.user.email || '').trim().toLowerCase();
    const emailChanged = nextEmail !== currentEmail;
    if (emailChanged && !EMAIL_REGEX.test(nextEmail)) {
      showToast({ type: 'error', title: 'Invalid Email', body: 'Enter a valid email address.' });
      return;
    }

    try {
      setSaving(true);
      if (emailChanged) {
        const idToken = await getFreshFirebaseIdToken();
        const updatedUser = await updateTownPulseUserEmail({
          idToken,
          email: nextEmail,
          name: name.trim(),
          phone: session.user.phone,
        });
        if (
          !updatedUser.success ||
          updatedUser.email?.trim().toLowerCase() !== nextEmail
        ) {
          throw new Error('The server did not confirm the email update.');
        }

        onSessionUpdate({
          ...session,
          user: {
            ...session.user,
            name: updatedUser.name,
            email: updatedUser.email,
          },
        });
      } else {
        const res = await fetch(`${appConfig.apiBaseUrl}/api/auth/update-user`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.idToken}`,
          },
          body: JSON.stringify({
            name: name.trim(),
            address: { street, city, state: stateStr, zipCode },
          }),
        });

        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json.message || 'Failed to update profile');
        }

        onSessionUpdate({
          ...session,
          user: {
            ...session.user,
            name: json.user.name,
            email: session.user.email,
            address: json.user.address,
          },
        });
      }

      showToast({ type: 'success', title: 'Profile Updated', body: 'Your account details have been saved.' });
      setIsEditing(false);
    } catch (err: any) {
      showToast({ type: 'error', title: 'Error', body: err.message });
    } finally {
      setSaving(false);
    }
  };

  const avatarUrl = session.user.name
    ? `https://ui-avatars.com/api/?name=${encodeURIComponent(session.user.name)}&background=FFF1F2&color=E11D48&bold=true`
    : null;

  return (
    <View style={st.root}>
      <StatusBar barStyle="dark-content" backgroundColor={theme.colors.white} />

      {/* ── Top Bar ──────────────────────────────────────────────────────── */}
      <View style={st.header}>
        <TouchableOpacity
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          onPress={isEditing ? handleCancelEdit : onBackToHome}
          style={st.backBtn}
          activeOpacity={0.75}
        >
          <ChevronLeftIcon size={20} color={theme.colors.ink900} />
        </TouchableOpacity>

        <Text style={st.headerTitle}>{isEditing ? 'Edit Profile' : 'My Profile'}</Text>

        <TouchableOpacity
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          onPress={() => (isEditing ? handleCancelEdit() : setIsEditing(true))}
          style={st.headerPill}
          activeOpacity={0.8}
        >
          <Text style={st.headerPillText}>{isEditing ? 'Cancel' : 'Edit'}</Text>
        </TouchableOpacity>
      </View>

      {/* ── Body ─────────────────────────────────────────────────────────── */}
      <ScrollView
        style={st.scroll}
        contentContainerStyle={st.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Dark #18181B Profile Hero Card */}
        <View style={st.heroCard}>
          <View style={st.avatarRing}>
            {avatarUrl ? (
              <Image source={{ uri: avatarUrl }} style={st.avatarImg} />
            ) : (
              <View style={st.avatarFallback}>
                <Text style={st.avatarInitials}>{getInitials(session.user.name || '')}</Text>
              </View>
            )}
          </View>

          <View style={st.heroInfo}>
            <View style={st.heroNameRow}>
              <Text style={st.heroName} numberOfLines={1}>
                {session.user.name || 'TownPulse User'}
              </Text>
              <BadgeCheckIcon size={17} color={theme.colors.brandRedLight} />
            </View>

            {!!session.user.phone && <Text style={st.heroSub}>{session.user.phone}</Text>}
            {!!session.user.email && (
              <Text style={st.heroSub} numberOfLines={1}>
                {session.user.email}
              </Text>
            )}

            <View style={st.memberBadge}>
              <Text style={st.memberBadgeText}>Member since {joinDate}</Text>
            </View>
          </View>
        </View>

        {isEditing ? (
          /* ── Edit Profile Form Card ─────────────────────────────────── */
          <View style={st.sectionCard}>
            <Text style={st.sectionHeading}>Account Details</Text>

            <View style={st.inputGroup}>
              <Text style={st.label}>Full Name</Text>
              <TextInput
                style={st.input}
                value={name}
                onChangeText={setName}
                placeholder="Enter your name"
                placeholderTextColor={theme.colors.ink400}
              />
            </View>

            <View style={st.inputGroup}>
              <View style={st.labelRow}>
                <Text style={st.label}>Phone Number</Text>
                <View style={st.verifiedTag}>
                  <Text style={st.verifiedTagText}>Verified</Text>
                </View>
              </View>
              <TextInput
                style={[st.input, st.inputReadOnly]}
                value={session.user.phone || ''}
                editable={false}
              />
            </View>

            <View style={st.inputGroup}>
              <Text style={st.label}>Email Address</Text>
              <TextInput
                style={st.input}
                value={email}
                onChangeText={setEmail}
                placeholder="Enter your email"
                placeholderTextColor={theme.colors.ink400}
                keyboardType="email-address"
                autoCapitalize="none"
              />
            </View>
          </View>
        ) : (
          /* ── Account Menu Card ──────────────────────────────────────── */
          <>
            <Text style={st.sectionLabel}>ACCOUNT & PREFERENCES</Text>
            <View style={st.menuCard}>
              <TouchableOpacity style={st.menuRow} onPress={onOpenOrders} activeOpacity={0.75}>
                <View style={st.menuIconBadge}>
                  <ReceiptIcon size={20} color={theme.colors.brandPrimary} />
                </View>
                <View style={st.menuTextCol}>
                  <Text style={st.menuTitle}>Your Orders</Text>
                  <Text style={st.menuSub}>Track active & past orders</Text>
                </View>
                <Text style={st.chevron}>›</Text>
              </TouchableOpacity>

              <View style={st.rowDivider} />

              <TouchableOpacity
                style={st.menuRow}
                onPress={() => setLocModalVisible(true)}
                activeOpacity={0.75}
              >
                <View style={st.menuIconBadge}>
                  <LocationPinIcon size={20} color={theme.colors.brandPrimary} />
                </View>
                <View style={st.menuTextCol}>
                  <Text style={st.menuTitle}>Saved Addresses</Text>
                  <Text style={st.menuSub}>Manage delivery locations</Text>
                </View>
                <Text style={st.chevron}>›</Text>
              </TouchableOpacity>

              <View style={st.rowDivider} />

              <TouchableOpacity style={st.menuRow} onPress={onApplyPress} activeOpacity={0.75}>
                <View style={[st.menuIconBadge, { backgroundColor: theme.colors.dark }]}>
                  <BriefcaseIcon size={19} color="#FFFFFF" />
                </View>
                <View style={st.menuTextCol}>
                  <Text style={st.menuTitle}>Partner with TownPulse</Text>
                  <Text style={st.menuSub}>Register a restaurant or rider profile</Text>
                </View>
                <Text style={st.chevron}>›</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={[st.logOutBtn, { marginTop: 18 }]}
              onPress={() => setLogoutConfirmVisible(true)}
              disabled={deletingAccount}
              activeOpacity={0.82}
            >
              <Text style={st.logOutText}>Log Out</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[st.deleteAccountBtn, { marginTop: 12 }]}
              onPress={() => setDeleteConfirmVisible(true)}
              disabled={deletingAccount}
              activeOpacity={0.82}
            >
              {deletingAccount ? (
                <ActivityIndicator color={theme.colors.danger} />
              ) : (
                <Text style={st.deleteAccountText}>Delete Account</Text>
              )}
            </TouchableOpacity>
          </>
        )}
      </ScrollView>

      {/* ── Footer (Edit Mode Only) ──────────────────────────────────────── */}
      {isEditing && (
        <View style={st.footer}>
          <PressableScale onPress={handleSave} disabled={saving} style={st.saveBtn}>
            {saving ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={st.saveBtnText}>Save Changes</Text>
            )}
          </PressableScale>
        </View>
      )}

      {/* ── Modals ───────────────────────────────────────────────────────── */}
      <LocationSelectorModal
        visible={locModalVisible}
        idToken={session.idToken}
        onClose={() => setLocModalVisible(false)}
        onSelect={() => {
          setLocModalVisible(false);
        }}
      />

      <ConfirmDialog
        visible={logoutConfirmVisible}
        title="Log Out?"
        message="You will need to sign in again to place orders and view your account."
        confirmLabel="Log Out"
        destructive
        onConfirm={() => {
          setLogoutConfirmVisible(false);
          onSignOut();
        }}
        onCancel={() => setLogoutConfirmVisible(false)}
      />

      <ConfirmDialog
        visible={deleteConfirmVisible}
        title="Delete Account?"
        message="This will permanently delete your account and sign you out. This action cannot be undone."
        confirmLabel="Delete Account"
        destructive
        onConfirm={() => {
          setDeleteConfirmVisible(false);
          handleDeleteAccount();
        }}
        onCancel={() => setDeleteConfirmVisible(false)}
      />
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.brandCanvasDark },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 48,
    paddingHorizontal: 16,
    paddingBottom: 14,
    backgroundColor: theme.colors.white,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineLight,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: theme.colors.lineLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: { fontSize: 17, fontWeight: '900', color: theme.colors.ink900 },
  headerPill: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
  },
  headerPillText: { fontSize: 12, fontWeight: '800', color: theme.colors.brandPrimary },

  scroll: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 120 },

  // Hero Card
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.dark,
    borderRadius: 20,
    padding: 18,
    marginBottom: 20,
    gap: 14,
    borderWidth: 1,
    borderColor: 'rgba(225,29,72,0.28)',
    ...theme.shadow.card,
  },
  avatarRing: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 2,
    borderColor: theme.colors.brandPrimary,
    backgroundColor: theme.colors.brandPrimarySoft,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarImg: { width: '100%', height: '100%' },
  avatarFallback: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  avatarInitials: { fontSize: 22, fontWeight: '900', color: theme.colors.brandPrimary },
  heroInfo: { flex: 1 },
  heroNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 3 },
  heroName: { fontSize: 18, fontWeight: '900', color: '#FFFFFF', flexShrink: 1 },
  heroSub: { fontSize: 12.5, color: '#D4D4D8', fontWeight: '500', marginTop: 1 },
  memberBadge: {
    alignSelf: 'flex-start',
    marginTop: 8,
    backgroundColor: theme.colors.darkElevated,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  memberBadgeText: { fontSize: 10.5, color: '#A1A1AA', fontWeight: '700' },

  sectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: theme.colors.ink500,
    letterSpacing: 0.7,
    marginBottom: 10,
    marginLeft: 4,
  },

  // Menu Card
  menuCard: {
    backgroundColor: theme.colors.white,
    borderRadius: 18,
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    ...theme.shadow.card,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    gap: 12,
  },
  menuIconBadge: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: theme.colors.brandPrimarySoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  menuTextCol: { flex: 1 },
  menuTitle: { fontSize: 14.5, fontWeight: '800', color: theme.colors.ink900 },
  menuSub: { fontSize: 12, color: theme.colors.ink500, fontWeight: '500', marginTop: 1 },
  chevron: { fontSize: 22, color: theme.colors.ink400, fontWeight: '700' },
  rowDivider: { height: 1, backgroundColor: theme.colors.lineLight, marginLeft: 52 },

  // Edit Form Card
  sectionCard: {
    backgroundColor: theme.colors.white,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    gap: 14,
    ...theme.shadow.card,
  },
  sectionHeading: { fontSize: 15, fontWeight: '900', color: theme.colors.ink900, marginBottom: 2 },
  inputGroup: { gap: 6 },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { fontSize: 12, fontWeight: '700', color: theme.colors.ink500 },
  verifiedTag: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  verifiedTagText: { fontSize: 10, fontWeight: '800', color: '#16A34A' },
  input: {
    backgroundColor: theme.colors.brandCanvasDark,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.line,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14.5,
    fontWeight: '700',
    color: theme.colors.ink900,
  },
  inputReadOnly: { color: theme.colors.ink500, backgroundColor: theme.colors.lineLight },

  // Footer
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 92,
    backgroundColor: theme.colors.white,
    borderTopWidth: 1,
    borderTopColor: theme.colors.lineLight,
  },
  saveBtn: {
    backgroundColor: theme.colors.brandPrimary,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    ...theme.shadow.heavy,
  },
  saveBtnText: { color: '#FFFFFF', fontSize: 15.5, fontWeight: '900' },
  logOutBtn: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  logOutText: { color: theme.colors.brandPrimary, fontSize: 15, fontWeight: '800' },
  deleteAccountBtn: {
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.line,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  deleteAccountText: { color: theme.colors.danger, fontSize: 15, fontWeight: '800' },
});
