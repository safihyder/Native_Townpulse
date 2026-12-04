import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, TouchableOpacity, View, Vibration } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SafeTopSpacer } from '../../components/SafeTopSpacer';
import type { SyncedTownPulseSession } from '../../services/backendAuth';
import { getFreshFirebaseIdToken } from '../../services/firebaseAuth';
import { appConfig } from '../../config/appConfig';
import { useRestaurantSocket } from '../../hooks/useRestaurantSocket';
import { useToast } from '../../context/ToastContext';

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
  const liveIsOpen = restaurant?.restaurantId !== undefined
    ? statusMap[restaurant.restaurantId]
    : undefined;
  const isRestaurantOpen = liveIsOpen !== undefined
    ? liveIsOpen
    : restaurant?.isOpen !== false;

  const renderTab = () => {
    if (tokenLoading || !token || isBusy) {
      return (
        <View style={styles.loading}>
          <ActivityIndicator size="large" color="#F5A623" />
          <Text style={styles.loadingText}>Loading Dashboard...</Text>
        </View>
      );
    }

    switch (activeTab) {
      case 'analytics':
        return <RestaurantAnalyticsTab dashboard={dashboard} apiFetch={apiFetch} />;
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
          <Text style={styles.brandSub}>Restaurant</Text>
        </View>
        <View style={{ flex: 1 }} />

        {/* Info Menu Toggle */}
        <View style={{ position: 'relative', zIndex: 50, marginRight: 8 }}>
          <TouchableOpacity 
            style={styles.infoBtn}
            onPress={() => setInfoMenuOpen(!infoMenuOpen)}
          >
            <InfoIcon size={24} color="#1C2434" />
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

        <View style={[styles.statusPill, { backgroundColor: isRestaurantOpen ? '#ECFDF5' : '#FEF2F2' }]}>
          <View style={[styles.statusDot, { backgroundColor: isRestaurantOpen ? '#22C55E' : '#EF4444' }]} />
          <Text style={[styles.statusText, { color: isRestaurantOpen ? '#15803D' : '#EF4444' }]}>
            {isRestaurantOpen ? 'OPEN' : 'CLOSED'}
          </Text>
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
                {tab.icon(active ? '#F5A623' : '#6B7280')}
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
  root: { flex: 1, backgroundColor: '#F7F8FA' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
    gap: 6,
  },
  brandLogo: { width: 30, height: 30, borderRadius: 8 },
  brandName: { color: '#1C2434', fontSize: 17, fontWeight: '900', letterSpacing: 0.2, flexShrink: 1 },
  brandBadge: {
    backgroundColor: '#FFF7ED',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
  },
  brandSub: { color: '#F5A623', fontSize: 10.5, fontWeight: '700' },
  infoBtn: {
    padding: 4,
    borderRadius: 20,
  },
  infoDropdown: {
    position: 'absolute',
    top: 36,
    right: 0,
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    width: 140,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  dropdownItem: {
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  dropdownDivider: {
    height: 1,
    backgroundColor: '#F3F4F6',
  },
  dropdownText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    flexShrink: 0,
  },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  statusText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  content: { flex: 1 },
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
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
  navIcon: { alignItems: 'center', justifyContent: 'center', height: 24, position: 'relative' },
  navIconActive: {},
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
  badge: {
    position: 'absolute',
    top: -6,
    right: -10,
    backgroundColor: '#EF4444',
    borderRadius: 10,
    minWidth: 16,
    height: 16,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  badgeText: { color: '#FFF', fontSize: 9, fontWeight: '800' },
});
