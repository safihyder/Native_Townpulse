import React, { useState } from 'react';
import { Image, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SafeTopSpacer } from '../../components/SafeTopSpacer';
import type { SyncedTownPulseSession } from '../../services/backendAuth';
import { getFreshFirebaseIdToken } from '../../services/firebaseAuth';
import { DeliveryHomeTab } from './DeliveryHomeTab';
import { DeliveryWalletTab } from './DeliveryWalletTab';
import { DeliveryAnalyticsTab } from './DeliveryAnalyticsTab';
import { DeliverySettingsTab } from './DeliverySettingsTab';
import { theme } from '../../theme/tokens';
import {
  ChartIcon,
  HomeIcon,
  LocationPinIcon,
  SettingsIcon,
  WalletIcon,
} from '../../components/SvgIcons';

type Tab = 'home' | 'wallet' | 'analytics' | 'settings';

type Props = {
  session: SyncedTownPulseSession;
  onSignOut: () => void;
};

const TABS: { key: Tab; label: string; icon: (color: string) => React.ReactNode }[] = [
  { key: 'home', label: 'Home', icon: color => <HomeIcon size={24} color={color} strokeWidth={2.4} /> },
  { key: 'wallet', label: 'Wallet', icon: color => <WalletIcon size={24} color={color} strokeWidth={2.4} /> },
  { key: 'analytics', label: 'Stats', icon: color => <ChartIcon size={24} color={color} strokeWidth={2.4} /> },
  { key: 'settings', label: 'Settings', icon: color => <SettingsIcon size={24} color={color} strokeWidth={2.4} /> },
];

export function DeliveryDashboardScreen({ session, onSignOut }: Props) {
  const [activeTab, setActiveTab] = useState<Tab>('home');
  const [activeOrder, setActiveOrder] = useState<any>(null);
  const [mode, setMode] = useState<'OFFLINE' | 'ONLINE_AVAILABLE' | 'ONLINE_BUSY' | 'PAUSED'>('OFFLINE');
  const [partnerName, setPartnerName] = useState(session.user.name || 'Rider');
  const [token, setToken] = React.useState('');
  const [tokenLoading, setTokenLoading] = React.useState(true);

  React.useEffect(() => {
    setPartnerName(session.user.name || 'Rider');
  }, [session.user.name]);

  React.useEffect(() => {
    (async () => {
      try {
        const t = await getFreshFirebaseIdToken();
        setToken(t);
      } catch {
        // handled by child
      } finally {
        setTokenLoading(false);
      }
    })();

    const interval = setInterval(async () => {
      try {
        setToken(await getFreshFirebaseIdToken());
      } catch {
        // silent
      }
    }, 50 * 60 * 1000);

    return () => clearInterval(interval);
  }, []);

  const isOnline = mode !== 'OFFLINE';
  const assignedCity = (session.user as any)?.deliveryProfile?.assignedCity;

  const renderTabs = () => {
    if (tokenLoading || !token) {
      return (
        <View style={styles.loading}>
          <Text style={styles.loadingText}>Loading...</Text>
        </View>
      );
    }

    return (
      <View style={{ flex: 1 }}>
        <View style={[styles.tabContainer, activeTab !== 'home' && styles.hiddenTab]}>
          <DeliveryHomeTab
            idToken={token}
            partnerName={partnerName}
            partnerUser={session.user}
            mode={mode}
            setMode={setMode}
            activeOrder={activeOrder}
            setActiveOrder={setActiveOrder}
            onNewDispatchArrived={() => {
              setActiveTab('home');
            }}
          />
        </View>
        <View style={[styles.tabContainer, activeTab !== 'wallet' && styles.hiddenTab]}>
          <DeliveryWalletTab idToken={token} />
        </View>
        <View style={[styles.tabContainer, activeTab !== 'analytics' && styles.hiddenTab]}>
          <DeliveryAnalyticsTab idToken={token} />
        </View>
        <View style={[styles.tabContainer, activeTab !== 'settings' && styles.hiddenTab]}>
          <DeliverySettingsTab
            idToken={token}
            partnerName={partnerName}
            partnerRole={session.user.role}
            onPartnerNameUpdate={setPartnerName}
            onSignOut={onSignOut}
            mode={mode}
            setMode={setMode}
          />
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView edges={['bottom']} style={styles.root}>
      <StatusBar barStyle="dark-content" backgroundColor={theme.colors.white} />
      <SafeTopSpacer />

      {/* Clean Light Header matching UserHomeTab */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Image
            source={require('../../../assets/images/logo.png')}
            style={styles.brandLogo}
            resizeMode="contain"
          />
          <LocationPinIcon size={20} color={theme.colors.brandPrimary} />
          <View style={styles.headerInfoCol}>
            <Text style={styles.microLabel} numberOfLines={1}>
              {assignedCity ? `DELIVERY · ${assignedCity}` : 'DELIVERY PARTNER'}
            </Text>
            <Text style={styles.partnerTitle} numberOfLines={1}>
              {partnerName}
            </Text>
          </View>
        </View>

        <View style={styles.headerRight}>
          <View style={[styles.statusPill, isOnline ? styles.statusPillOnline : styles.statusPillOffline]}>
            <View
              style={[
                styles.statusDot,
                { backgroundColor: isOnline ? '#16A34A' : theme.colors.brandPrimary },
              ]}
            />
            <Text
              style={[
                styles.statusPillText,
                { color: isOnline ? '#15803D' : theme.colors.brandPrimary },
              ]}
            >
              {isOnline ? 'ONLINE' : 'OFFLINE'}
            </Text>
          </View>
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={() => setActiveTab('settings')}
            activeOpacity={0.75}
          >
            <SettingsIcon size={19} color={theme.colors.dark} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Tab Content */}
      <View style={styles.content}>{renderTabs()}</View>

      {/* Bottom Nav */}
      <View style={styles.bottomNav}>
        {TABS.map(tab => {
          const active = activeTab === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              style={styles.navItem}
              onPress={() => setActiveTab(tab.key)}
              activeOpacity={0.8}
            >
              <View style={styles.navIcon}>
                {tab.icon(active ? theme.colors.brandPrimary : theme.colors.ink500)}
              </View>
              <Text style={[styles.navLabel, active && styles.navLabelActive]}>{tab.label}</Text>
              {active && <View style={styles.navDot} />}
            </TouchableOpacity>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.brandCanvasDark },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: theme.colors.white,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineLight,
    gap: 10,
  },
  headerLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 0 },
  brandLogo: { width: 42, height: 42 },
  headerInfoCol: { flex: 1, minWidth: 0 },
  microLabel: {
    color: theme.colors.brandPrimary,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  partnerTitle: {
    color: theme.colors.ink900,
    fontSize: 13.5,
    fontWeight: '800',
    marginTop: 1,
  },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  statusPillOnline: { backgroundColor: '#DCFCE7' },
  statusPillOffline: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
  },
  statusDot: { width: 7, height: 7, borderRadius: 3.5 },
  statusPillText: { fontSize: 10.5, fontWeight: '900', letterSpacing: 0.4 },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: theme.colors.lineLight,
    justifyContent: 'center',
    alignItems: 'center',
  },

  content: { flex: 1 },
  tabContainer: { flex: 1 },
  hiddenTab: { display: 'none' },
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingText: { color: theme.colors.ink400, fontSize: 15, fontWeight: '600' },

  bottomNav: {
    flexDirection: 'row',
    backgroundColor: theme.colors.white,
    borderTopWidth: 1,
    borderTopColor: theme.colors.lineLight,
    paddingBottom: 8,
    elevation: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
  },
  navItem: { flex: 1, alignItems: 'center', paddingTop: 10, position: 'relative' },
  navIcon: { alignItems: 'center', justifyContent: 'center', height: 24 },
  navLabel: { fontSize: 10.5, color: theme.colors.ink500, fontWeight: '600', marginTop: 2 },
  navLabelActive: { color: theme.colors.brandPrimary, fontWeight: '800' },
  navDot: {
    position: 'absolute',
    bottom: 0,
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.colors.brandPrimary,
  },
});
