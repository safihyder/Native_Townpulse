import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Image,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  Vibration,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SafeTopSpacer } from '../../components/SafeTopSpacer';
import type { SyncedTownPulseSession } from '../../services/backendAuth';
import { getFreshFirebaseIdToken } from '../../services/firebaseAuth';
import { appConfig } from '../../config/appConfig';
import { useRestaurantSocket } from '../../hooks/useRestaurantSocket';
import { useToast } from '../../context/ToastContext';
import { theme } from '../../theme/tokens';

import { RestaurantAnalyticsTab } from './RestaurantAnalyticsTab';
import { RestaurantMenuTab } from './RestaurantMenuTab';
import { RestaurantOrdersTab } from './RestaurantOrdersTab';
import { RestaurantSettingsTab } from './RestaurantSettingsTab';
import { RestaurantHistoryReviewsModal } from './RestaurantHistoryReviewsModal';

import { ChartIcon, MenuBookIcon, BellIcon, SettingsIcon, InfoIcon } from '../../components/SvgIcons';

type Tab = 'analytics' | 'menu' | 'orders' | 'settings';

type Props = {
  currentStepLabel: string;
  onSignOut: () => void;
  session: SyncedTownPulseSession;
};

const TABS: { key: Tab; label: string; icon: (color: string) => React.ReactNode }[] = [
  { key: 'analytics', label: 'Analytics', icon: (c) => <ChartIcon size={26} color={c} strokeWidth={2.5} /> },
  { key: 'menu', label: 'Menu', icon: (c) => <MenuBookIcon size={26} color={c} strokeWidth={2.5} /> },
  { key: 'orders', label: 'Orders', icon: (c) => <BellIcon size={26} color={c} strokeWidth={2.5} /> },
  { key: 'settings', label: 'Settings', icon: (c) => <SettingsIcon size={26} color={c} strokeWidth={2.5} /> },
];

export function RestaurantDashboardScreen({ currentStepLabel, onSignOut, session }: Props) {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<Tab>('analytics');
  const [token, setToken] = useState('');
  const [tokenLoading, setTokenLoading] = useState(true);

  // Shared data
  const [restaurant, setRestaurant] = useState<any>(null);
  const [dashboard, setDashboard] = useState<any>(null);
  const [activeOrders, setActiveOrders] = useState<any[]>([]);
  const [myItems, setMyItems] = useState<any[]>([]);
  const [isBusy, setIsBusy] = useState(true);

  // Info Modal state
  const [infoMenuOpen, setInfoMenuOpen] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [modalInitialTab, setModalInitialTab] = useState<'history' | 'reviews'>('history');
  const lastBackPressRef = useRef(0);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (infoMenuOpen) {
        setInfoMenuOpen(false);
        return true;
      }
      if (activeTab !== 'analytics') {
        setActiveTab('analytics');
        return true;
      }
      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        return false;
      }
      lastBackPressRef.current = now;
      showToast({ type: 'info', title: 'Exit App', body: 'Press back again to exit' });
      return true;
    });
    return () => sub.remove();
  }, [activeTab, infoMenuOpen, showToast]);

  // WebSocket
  const { statusMap, onNewOrder, onRestaurantUpdate } = useRestaurantSocket();

  // Token management
  useEffect(() => {
    (async () => {
      try {
        const t = await getFreshFirebaseIdToken();
        setToken(t);
      } catch { /* handled by child */ }
      finally { setTokenLoading(false); }
    })();
    const interval = setInterval(async () => {
      try { setToken(await getFreshFirebaseIdToken()); } catch { /* silent */ }
    }, 50 * 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  // API helper
  const apiFetch = useCallback(async (path: string, opts?: any) => {
    const t = token || await getFreshFirebaseIdToken();
    const res = await fetch(`${appConfig.apiBaseUrl}${path}`, {
      ...opts,
      headers: { Authorization: `Bearer ${t}`, ...(opts?.headers || {}) },
    });
    const text = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      // response was not JSON
    }
    if (!res.ok) {
      const errMsg = json?.message || json?.error || (typeof text === 'string' && text.length > 0 && text.length < 200 ? text : `Server error (${res.status})`);
      throw new Error(errMsg);
    }
    return json;
  }, [token]);

  // Fetch all data
  const fetchAll = useCallback(async () => {
    try {
      setIsBusy(true);
      const restJson = await apiFetch('/api/restaurants/my/managed');
      const r = restJson.restaurant;
      setRestaurant(r);
      try {
        const dashJson = await apiFetch(`/api/restaurants/${r.restaurantId}/dashboard`);
        setDashboard(dashJson.analytics);
      } catch { }
      try {
        const ordersJson = await apiFetch('/api/orders/restaurant/active');
        setActiveOrders(ordersJson.orders || []);
      } catch { }
      try {
        const itemsJson = await apiFetch('/api/items/my-items');
        setMyItems(itemsJson.items || []);
      } catch { }
    } catch (err: any) {
      showToast({ type: 'error', title: 'Error', body: err.message });
    } finally {
      setIsBusy(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    if (token) fetchAll();
  }, [token, fetchAll]);

  // WebSocket: new order → vibrate like delivery boy & refresh orders
  useEffect(() => {
    onNewOrder.current = async (data) => {
      if (data.restaurantId !== restaurant?.restaurantId) return;
      Vibration.vibrate([0, 800, 400, 800]); // Strong vibration alert like delivery boy!
      showToast({
        type: 'success',
        title: '🔔 New Order Received!',
        body: `Order #${data.orderId || ''} received! Total: ₹${data.total || ''}`,
      });
      try {
        const json = await apiFetch('/api/orders/restaurant/active');
        setActiveOrders(json.orders || []);
      } catch { }
    };
  }, [apiFetch, restaurant?.restaurantId, onNewOrder, showToast]);

  // WebSocket: restaurant updated → full refresh
  useEffect(() => {
    onRestaurantUpdate.current = async (data) => {
      if (data.restaurantId !== restaurant?.restaurantId) return;
      await fetchAll();
    };
  }, [fetchAll, restaurant?.restaurantId, onRestaurantUpdate]);

  // Listen for new-order events from the centralized FCM handler (no duplicate onMessage)
  useEffect(() => {
    const { DeviceEventEmitter } = require('react-native');
    const sub = DeviceEventEmitter.addListener('tp:new_order', async () => {
      Vibration.vibrate([0, 800, 400, 800]);
      showToast({
        type: 'success',
        title: '🔔 New Order Received!',
        body: 'A new order has arrived. Please check orders tab!',
      });
      try {
        const json = await apiFetch('/api/orders/restaurant/active');
        setActiveOrders(json.orders || []);
      } catch { }
    });
    return () => sub.remove();
  }, [apiFetch, showToast]);

  // Poll active orders every 15s with vibration if order count increases
  useEffect(() => {
    if (!token) return;
    const interval = setInterval(async () => {
      try {
        const json = await apiFetch('/api/orders/restaurant/active');
        const newOrders = json.orders || [];
        setActiveOrders(prev => {
          if (newOrders.length > prev.length && prev.length > 0) {
            Vibration.vibrate([0, 800, 400, 800]);
            showToast({
              type: 'success',
              title: '🔔 New Order Received!',
              body: 'A new order is waiting in your kitchen queue!',
            });
          }
          return newOrders;
        });
      } catch { }
    }, 15_000);
    return () => clearInterval(interval);
  }, [apiFetch, token, showToast]);

  // Live open/close status
  const isManuallyClosed = Boolean(
    restaurant?.manualStatus?.isClosed &&
    restaurant?.manualStatus?.closedSince &&
    (Date.now() - new Date(restaurant.manualStatus.closedSince).getTime()) / (1000 * 60 * 60) <= 24,
  );
  const liveIsOpen = restaurant?.restaurantId !== undefined
    ? statusMap[restaurant.restaurantId]
    : undefined;
  const isRestaurantOpen = isManuallyClosed
    ? false
    : restaurant?.isOpen !== undefined
    ? Boolean(restaurant.isOpen)
    : liveIsOpen !== undefined
    ? liveIsOpen
    : true;

  const renderTab = () => {
    if (tokenLoading || !token || isBusy) {
      return (
        <View style={styles.loading}>
          <ActivityIndicator size="large" color={theme.colors.brandPrimary} />
          <Text style={styles.loadingText}>Loading Dashboard...</Text>
        </View>
      );
    }

    switch (activeTab) {
      case 'analytics':
        return (
          <RestaurantAnalyticsTab
            dashboard={dashboard}
            restaurantId={restaurant?.restaurantId || restaurant?._id}
            apiFetch={apiFetch}
          />
        );
      case 'menu':
        return (
          <RestaurantMenuTab
            restaurant={restaurant}
            myItems={myItems}
            setMyItems={setMyItems}
            apiFetch={apiFetch}
          />
        );
      case 'orders':
        return (
          <RestaurantOrdersTab
            activeOrders={activeOrders}
            setActiveOrders={setActiveOrders}
            apiFetch={apiFetch}
          />
        );
      case 'settings':
        return (
          <RestaurantSettingsTab
            restaurant={restaurant}
            setRestaurant={setRestaurant}
            isRestaurantOpen={isRestaurantOpen}
            apiFetch={apiFetch}
            onSignOut={onSignOut}
          />
        );
    }
  };

  return (
    <SafeAreaView edges={['bottom']} style={styles.root}>
      <StatusBar barStyle="dark-content" backgroundColor={theme.colors.white} />
      <SafeTopSpacer />
      {/* Clean Light Header (matching UserHomeTab) */}
      <View style={styles.topBar}>
        <View style={styles.headerLeft}>
          <Image
            source={require('../../../assets/images/logo.png')}
            style={styles.brandLogo}
            resizeMode="contain"
          />
          <View style={styles.headerBrandCol}>
            <Text style={styles.partnerLabel}>PARTNER KITCHEN</Text>
            <Text style={styles.brandName} numberOfLines={1}>
              {restaurant?.name || 'TownPulse Kitchen'}
            </Text>
          </View>
        </View>

        <View style={styles.headerRight}>
          <View
            style={[
              styles.statusPill,
              isRestaurantOpen ? styles.statusPillOpen : styles.statusPillClosed,
            ]}
          >
            <View
              style={[
                styles.statusDot,
                { backgroundColor: isRestaurantOpen ? '#16A34A' : theme.colors.brandPrimary },
              ]}
            />
            <Text
              style={[
                styles.statusText,
                { color: isRestaurantOpen ? '#16A34A' : theme.colors.brandPrimary },
              ]}
            >
              {isRestaurantOpen ? 'OPEN' : 'CLOSED'}
            </Text>
          </View>

          {/* Info Menu Toggle */}
          <View style={{ position: 'relative', zIndex: 50 }}>
            <TouchableOpacity
              style={styles.infoBtn}
              onPress={() => setInfoMenuOpen(!infoMenuOpen)}
              activeOpacity={0.75}
            >
              <InfoIcon size={20} color={theme.colors.brandPrimary} />
            </TouchableOpacity>

            {infoMenuOpen && (
              <View style={styles.infoDropdown}>
                <TouchableOpacity
                  style={styles.dropdownItem}
                  onPress={() => {
                    setInfoMenuOpen(false);
                    setModalInitialTab('reviews');
                    setModalVisible(true);
                  }}
                >
                  <Text style={styles.dropdownText}>Reviews</Text>
                </TouchableOpacity>
                <View style={styles.dropdownDivider} />
                <TouchableOpacity
                  style={styles.dropdownItem}
                  onPress={() => {
                    setInfoMenuOpen(false);
                    setModalInitialTab('history');
                    setModalVisible(true);
                  }}
                >
                  <Text style={styles.dropdownText}>Order History</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </View>

      {/* History / Reviews Modal */}
      <RestaurantHistoryReviewsModal
        visible={modalVisible}
        onClose={() => setModalVisible(false)}
        apiFetch={apiFetch}
        restaurantId={restaurant?.restaurantId || null}
        initialTab={modalInitialTab}
      />

      {/* Tab Content */}
      <View style={styles.content}>{renderTab()}</View>

      {/* Bottom Nav */}
      <View style={styles.bottomNav}>
        {TABS.map((tab) => {
          const active = activeTab === tab.key;
          const badgeCount = tab.key === 'orders' ? activeOrders.length : 0;
          return (
            <TouchableOpacity
              key={tab.key}
              style={styles.navItem}
              onPress={() => setActiveTab(tab.key)}>
              <View style={[styles.navIcon, active && styles.navIconActive]}>
                {tab.icon(active ? theme.colors.brandPrimary : theme.colors.ink500)}
                {badgeCount > 0 && (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{badgeCount}</Text>
                  </View>
                )}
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
  topBar: {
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
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  brandLogo: { width: 42, height: 42 },
  headerBrandCol: { flex: 1 },
  partnerLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    color: theme.colors.brandPrimary,
    letterSpacing: 0.7,
  },
  brandName: {
    color: theme.colors.ink900,
    fontSize: 15,
    fontWeight: '800',
    marginTop: 1,
  },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  infoBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    justifyContent: 'center',
    alignItems: 'center',
  },
  infoDropdown: {
    position: 'absolute',
    top: 44,
    right: 0,
    backgroundColor: theme.colors.white,
    borderRadius: 14,
    width: 150,
    ...theme.shadow.card,
    elevation: 10,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    overflow: 'hidden',
  },
  dropdownItem: { paddingVertical: 12, paddingHorizontal: 14 },
  dropdownDivider: { height: 1, backgroundColor: theme.colors.lineLight },
  dropdownText: { fontSize: 13.5, fontWeight: '700', color: theme.colors.ink900 },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    flexShrink: 0,
  },
  statusPillOpen: { backgroundColor: '#DCFCE7' },
  statusPillClosed: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
  },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  statusText: { fontSize: 10.5, fontWeight: '900', letterSpacing: 0.5 },
  content: { flex: 1 },
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  loadingText: { color: theme.colors.ink500, fontSize: 14.5, fontWeight: '600' },
  bottomNav: {
    flexDirection: 'row',
    backgroundColor: theme.colors.white,
    borderTopWidth: 1,
    borderTopColor: theme.colors.lineLight,
    paddingBottom: 8,
    elevation: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
  },
  navItem: { flex: 1, alignItems: 'center', paddingTop: 10, position: 'relative' },
  navIcon: { alignItems: 'center', justifyContent: 'center', height: 24, position: 'relative' },
  navIconActive: {},
  navLabel: { fontSize: 10.5, color: theme.colors.ink500, fontWeight: '600', marginTop: 3 },
  navLabelActive: { color: theme.colors.brandPrimary, fontWeight: '800' },
  navDot: {
    position: 'absolute',
    bottom: 0,
    width: 16,
    height: 3,
    borderRadius: 2,
    backgroundColor: theme.colors.brandPrimary,
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -10,
    backgroundColor: theme.colors.brandPrimary,
    borderRadius: 10,
    minWidth: 16,
    height: 16,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  badgeText: { color: '#FFF', fontSize: 9, fontWeight: '800' },
});
