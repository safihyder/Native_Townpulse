import React, { useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SafeTopSpacer } from '../../components/SafeTopSpacer';
import type { SyncedTownPulseSession } from '../../services/backendAuth';
import { getFreshFirebaseIdToken } from '../../services/firebaseAuth';
import { DeliveryHomeTab } from './DeliveryHomeTab';
import { DeliveryWalletTab } from './DeliveryWalletTab';
import { DeliveryAnalyticsTab } from './DeliveryAnalyticsTab';
import { DeliverySettingsTab } from './DeliverySettingsTab';


import { ChartIcon, HomeIcon, SettingsIcon, WalletIcon } from '../../components/SvgIcons';

type Tab = 'home' | 'wallet' | 'analytics' | 'settings';

type Props = {
  session: SyncedTownPulseSession;
  onSignOut: () => void;
};

const TABS: { key: Tab; label: string; icon: (color: string) => React.ReactNode }[] = [
  { key: 'home', label: 'Home', icon: (color) => <HomeIcon size={26} color={color} strokeWidth={2.5} /> },
  { key: 'wallet', label: 'Wallet', icon: (color) => <WalletIcon size={26} color={color} strokeWidth={2.5} /> },
  { key: 'analytics', label: 'Stats', icon: (color) => <ChartIcon size={26} color={color} strokeWidth={2.5} /> },
  { key: 'settings', label: 'Settings', icon: (color) => <SettingsIcon size={26} color={color} strokeWidth={2.5} /> },
];

export function DeliveryDashboardScreen({ session, onSignOut }: Props) {
  const [activeTab, setActiveTab] = useState<Tab>('home');
  const [activeOrder, setActiveOrder] = useState<any>(null);
  // Lift mode state up to Dashboard so it persists across tab switches
  const [mode, setMode] = useState<'OFFLINE' | 'ONLINE_AVAILABLE' | 'ONLINE_BUSY' | 'PAUSED'>('OFFLINE');
  const [idToken] = useState<string>(() => {
    // Token is fetched fresh each time to avoid expiry issues
    // We'll store it in state and refresh lazily
    return '';
  });

  // Use a ref-style approach: get a fresh token before each API call
  // The child tabs call the service which calls getFreshFirebaseIdToken internally.
  // For simplicity, we pass a token-getter pattern by using a hook here.
  const [token, setToken] = React.useState('');
  const [tokenLoading, setTokenLoading] = React.useState(true);

  React.useEffect(() => {
    (async () => {
      try {
        const t = await getFreshFirebaseIdToken();
        setToken(t);
      } catch { /* handled by child */ }
      finally { setTokenLoading(false); }
    })();

    // Refresh token every 50 minutes (Firebase tokens expire in 60 min)
    const interval = setInterval(async () => {
      try { setToken(await getFreshFirebaseIdToken()); } catch { /* silent */ }
    }, 50 * 60 * 1000);

    return () => clearInterval(interval);
  }, []);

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
            partnerName={session.user.name}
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
            partnerName={session.user.name}
            partnerRole={session.user.role}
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
      <SafeTopSpacer />
      {/* Top Bar */}
      <View style={styles.topBar}>
        <Image
          source={require('../../assets/images/townpulse_logo.png')}
          style={styles.brandLogo}
          resizeMode="contain"
        />
        <Text style={styles.brandName} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>TownPulse</Text>
        <View style={styles.brandBadge}>
          <Text style={styles.brandSub}>Delivery</Text>
        </View>
      </View>

      {/* Tab Content */}
      <View style={styles.content}>{renderTabs()}</View>

      {/* Bottom Nav */}
      <View style={styles.bottomNav}>
        {TABS.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              style={styles.navItem}
              onPress={() => setActiveTab(tab.key)}>
              <View style={[styles.navIcon, active && styles.navIconActive]}>
                {tab.icon(active ? '#F5A623' : '#6B7280')}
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
  root: { flex: 1, backgroundColor: '#F7F8FA' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
    gap: 10,
  },
  brandLogo: { width: 34, height: 34, borderRadius: 8 },
  brandName: { color: '#1C2434', fontSize: 20, fontWeight: '900', letterSpacing: 0.5 },
  brandBadge: {
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  brandSub: {
    color: '#6B7280',
    fontSize: 11,
    fontWeight: '700',
  },
  content: { flex: 1 },
  tabContainer: { flex: 1 },
  hiddenTab: { display: 'none' },
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingText: { color: '#9CA3AF', fontSize: 15 },
  bottomNav: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    paddingBottom: 8,
    elevation: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
  },
  navItem: { flex: 1, alignItems: 'center', paddingTop: 10, position: 'relative' },
  navIcon: { alignItems: 'center', justifyContent: 'center', height: 24 },
  navIconActive: { },
  navLabel: { fontSize: 10, color: '#9CA3AF', fontWeight: '600', marginTop: 2 },
  navLabelActive: { color: '#F5A623', fontWeight: '700' },
  navDot: {
    position: 'absolute',
    bottom: 0,
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#F5A623',
  },
});