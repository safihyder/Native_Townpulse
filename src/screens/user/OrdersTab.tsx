/**
 * OrdersTab.tsx — Order history list for user dashboard
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  PermissionsAndroid,
  Platform,
  Image,
  TextInput,
} from 'react-native';
import Share from 'react-native-share';
import { appConfig } from '../../config/appConfig';
import { generateInvoicePdf, InvoiceOrderData } from '../../utils/InvoiceGenerator';
import { SearchIcon } from '../../components/SvgIcons';
import { useToast } from '../../context/ToastContext';
import { cancelOrder } from '../../services/userApi';

// ── Types ──────────────────────────────────────────────────────────────────────
interface OrderItem {
  name: string;
  quantity: number;
  image?: string;
  variantName?: string;
  price?: number;
}
interface OrderDoc {
  _id: string;
  orderId: string;
  status: string;
  items: OrderItem[];
  pricing: {
    itemsTotal?: number;
    grandTotal?: number;
  };
  payment: {
    mode: string;
    status: string;
  };
  delivery?: {
    otpCode?: string;
    tracking?: {
      stage?: string;
      lastKnownLocation?: { lat: number; lng: number };
      etaMinutes?: number;
    };
  };
  fulfillment?: {
    type?: string;
    address?: { street?: string; city?: string; coordinates?: { lat: number; lng: number } };
    pickup?: { coordinates?: { lat: number; lng: number } };
  };
  hasRated?: boolean;
  createdAt: string;
}

type Props = {
  idToken: string;
  onOpenTracking: (order: OrderDoc) => void;
  onOpenReview: (order: OrderDoc) => void;
  onBack?: () => void;
};

function formatDate(iso: string) {
  const d = new Date(iso);
  const day = String(d.getDate()).padStart(2, '0');
  const mon = String(d.getMonth() + 1).padStart(2, '0');
  const yr = d.getFullYear();
  return `${day}/${mon}/${yr}`;
}

export default function OrdersTab({ idToken, onOpenTracking, onOpenReview, onBack }: Props) {
  const { showToast } = useToast();
  const [orders, setOrders] = useState<OrderDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [generatingInvoice, setGeneratingInvoice] = useState(false);
  const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(null);

  // Tabs state
  type TabType = 'Delivery' | 'History' | 'Rating';
  type HistoryFilter = 'All' | 'Delivered' | 'Cancelled';
  const [activeTab, setActiveTab] = useState<TabType>('History');
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('All');

  const isTerminalStatus = (status?: string) => {
    const s = (status || '').toUpperCase();
    return s === 'DELIVERED' || s === 'CANCELLED' || s === 'CANCELED' || s === 'REJECTED';
  };

  // Search state
  const [isSearching, setIsSearching] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [fetchError, setFetchError] = useState<string | null>(null);

  const handleCancelOrder = (order: OrderDoc) => {
    Alert.alert(
      'Cancel Order',
      'Are you sure you want to cancel this order? This can only be done before the restaurant accepts your order.',
      [
        { text: 'Keep Order', style: 'cancel' },
        {
          text: 'Cancel Order',
          style: 'destructive',
          onPress: async () => {
            try {
              setCancellingOrderId(order._id);
              const targetId = order._id || order.orderId;
              const res = await cancelOrder(idToken, targetId, 'Customer cancelled before acceptance');
              if (res?.success) {
                showToast({
                  type: 'success',
                  title: 'Order Cancelled',
                  body: res.message || 'Your order has been cancelled.',
                });
                fetchOrders();
              } else {
                throw new Error(res?.message || 'Failed to cancel order');
              }
            } catch (err: any) {
              showToast({
                type: 'error',
                title: 'Cannot Cancel Order',
                body: err.message || 'Restaurant may have already accepted the order.',
              });
              fetchOrders();
            } finally {
              setCancellingOrderId(null);
            }
          },
        },
      ]
    );
  };

  const fetchOrders = useCallback(async () => {
    try {
      setFetchError(null);
      console.log('[OrdersTab] Fetching orders with token:', idToken?.slice(0, 20) + '...');
      const res = await fetch(`${appConfig.apiBaseUrl}/api/orders/my-orders?t=${Date.now()}`, {
        headers: { 
          Authorization: `Bearer ${idToken}`,
          'Cache-Control': 'no-cache',
          'Pragma': 'no-cache'
        },
      });
      const json = await res.json();
      console.log('[OrdersTab] Response status:', res.status, 'success:', json.success, 'count:', json.orders?.length ?? json.data?.length ?? json.count ?? 0);
      if (json.success) {
        // Backend may return orders in `orders` or `data` field
        const orderList = json.orders ?? json.data ?? [];
        setOrders(orderList);
        if (orderList.length === 0) {
          console.log('[OrdersTab] API returned 0 orders');
        }
      } else {
        console.error('[OrdersTab] API error:', json.message);
        setFetchError(json.message || 'Failed to load orders');
      }
    } catch (e: any) {
      console.error('[OrdersTab] Network error:', e.message);
      setFetchError(e.message || 'Network error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [idToken]);

  useEffect(() => { fetchOrders(); }, [fetchOrders]);

  // Auto-refresh every 30s if there are active orders
  const hasActiveOrders = orders.some(o => !isTerminalStatus(o.status));
  useEffect(() => {
    if (!hasActiveOrders) return;
    const interval = setInterval(fetchOrders, 30000);
    return () => clearInterval(interval);
  }, [orders, fetchOrders]);

  // Default to Delivery tab if there are active orders and we haven't manually switched
  useEffect(() => {
    if (hasActiveOrders && activeTab === 'History') {
      setActiveTab('Delivery');
    }
  }, [hasActiveOrders]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchOrders();
  };

  // Filter orders based on active tab and search query
  const filteredOrders = orders.filter(o => {
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      const matchOrderId = o.orderId?.toLowerCase().includes(query);
      const matchItemName = o.items.some(item => item.name?.toLowerCase().includes(query));
      if (!matchOrderId && !matchItemName) return false;
    }

    const upperStatus = (o.status || '').toUpperCase();
    const isActive = !isTerminalStatus(upperStatus);
    if (activeTab === 'Delivery') return isActive;
    if (activeTab === 'History') {
      if (isActive) return false;
      if (historyFilter === 'Delivered') return upperStatus === 'DELIVERED';
      if (historyFilter === 'Cancelled') return upperStatus !== 'DELIVERED';
      return true;
    }
    if (activeTab === 'Rating') return upperStatus === 'DELIVERED' && !o.hasRated;
    return true;
  });

  const handleOrderPress = async (order: OrderDoc) => {
    const upperStatus = (order.status || '').toUpperCase();
    if (!isTerminalStatus(upperStatus)) {
      onOpenTracking(order);
      return;
    }

    if (upperStatus === 'CANCELLED' || upperStatus === 'CANCELED' || upperStatus === 'REJECTED') {
      showToast({
        type: 'info',
        title: upperStatus === 'REJECTED' ? 'Order Rejected' : 'Order Cancelled',
        body: `Order #${order.orderId.slice(-8)} was ${upperStatus === 'REJECTED' ? 'rejected by the restaurant' : 'cancelled'}.`,
      });
      return;
    }

    const downloadInvoice = async () => {
      try {
        setGeneratingInvoice(true);
        const pdfPath = await generateInvoicePdf({
          orderId: order.orderId,
          createdAt: order.createdAt,
          paymentMode: order.payment?.mode || 'Unknown',
          items: order.items.map(i => ({
            name: i.name,
            quantity: i.quantity,
            pricing: { finalPrice: (i as any).finalPrice ?? (i as any).unitPrice ?? i.price ?? 0 }
          })),
          pricing: order.pricing
        });
        if (pdfPath) {
          await Share.open({
            url: `file://${pdfPath}`,
            type: 'application/pdf',
            title: `Invoice_${order.orderId}`,
          });
        }
      } catch (e) {
        showToast({ type: 'error', title: 'Error', body: 'Failed to generate invoice.' });
      } finally {
        setGeneratingInvoice(false);
      }
    };

    if (order.status === 'DELIVERED' && !order.hasRated) {
      // If unrated, open review directly; user can download invoice from history tab
      onOpenReview(order);
    } else {
      downloadInvoice();
    }
  };

  if (loading) {
    return (
      <View style={st.center}>
        <ActivityIndicator color="#FBC02D" size="large" />
      </View>
    );
  }

  return (
    <View style={st.root}>
      {/* ── HEADER ───────────────────────────────────────────────────────── */}
      <View style={st.header}>
        {isSearching ? (
          <>
            <TouchableOpacity style={st.iconBtn} onPress={() => { setIsSearching(false); setSearchQuery(''); }} hitSlop={{ top: 20, bottom: 20, left: 20, right: 20 }}>
              <Text style={[st.headerIcon, { fontSize: 24, fontWeight: '800' }]}>‹</Text>
            </TouchableOpacity>
            <TextInput 
              style={st.searchInput}
              placeholder="Search items or order ID..."
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoFocus
              placeholderTextColor="#9CA3AF"
            />
          </>
        ) : (
          <>
            <TouchableOpacity style={st.iconBtn} onPress={onBack} hitSlop={{ top: 20, bottom: 20, left: 20, right: 20 }}>
              <Text style={[st.headerIcon, { fontSize: 24, fontWeight: '800' }]}>‹</Text>
            </TouchableOpacity>
            <Text style={st.headerTitle}>Your order</Text>
            <TouchableOpacity style={st.iconBtn} onPress={() => setIsSearching(true)} hitSlop={{ top: 20, bottom: 20, left: 20, right: 20 }}>
              <SearchIcon size={22} color="#4B5563" />
            </TouchableOpacity>
          </>
        )}
      </View>

      {/* ── TABS ─────────────────────────────────────────────────────────── */}
      <View style={st.tabsContainer}>
        {hasActiveOrders && (
          <TouchableOpacity 
            style={[st.tabBtn, activeTab === 'Delivery' && st.tabBtnActive]} 
            onPress={() => setActiveTab('Delivery')}
            activeOpacity={0.8}
          >
            <Text style={[st.tabText, activeTab === 'Delivery' && st.tabTextActive]}>Delivery</Text>
          </TouchableOpacity>
        )}
        
        <TouchableOpacity 
          style={[st.tabBtn, activeTab === 'History' && st.tabBtnActive]} 
          onPress={() => setActiveTab('History')}
          activeOpacity={0.8}
        >
          <Text style={[st.tabText, activeTab === 'History' && st.tabTextActive]}>History</Text>
        </TouchableOpacity>

        <TouchableOpacity 
          style={[st.tabBtn, activeTab === 'Rating' && st.tabBtnActive]} 
          onPress={() => setActiveTab('Rating')}
          activeOpacity={0.8}
        >
          <Text style={[st.tabText, activeTab === 'Rating' && st.tabTextActive]}>Rating</Text>
        </TouchableOpacity>
      </View>

      {activeTab === 'History' && (
        <View style={st.historyFilterRow}>
          {(['All', 'Delivered', 'Cancelled'] as HistoryFilter[]).map(f => (
            <TouchableOpacity
              key={f}
              style={[st.historyFilterChip, historyFilter === f && st.historyFilterChipActive]}
              onPress={() => setHistoryFilter(f)}
              activeOpacity={0.8}
            >
              <Text style={[st.historyFilterText, historyFilter === f && st.historyFilterTextActive]}>
                {f}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* ── LIST ─────────────────────────────────────────────────────────── */}
      <FlatList
        data={filteredOrders}
        keyExtractor={o => o._id}
        contentContainerStyle={st.list}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#111" />}
        renderItem={({ item }) => {
          const firstItem = item.items[0]; // Assuming we only show the first item like the mockup
          const upperStatus = (item.status || '').toUpperCase();
          const isActive = !isTerminalStatus(upperStatus);
          const isCancelled = upperStatus === 'CANCELLED' || upperStatus === 'CANCELED' || upperStatus === 'REJECTED';
          
          let etaStr = 'Delivered';
          if (upperStatus === 'CANCELLED' || upperStatus === 'CANCELED') {
            etaStr = 'Cancelled';
          } else if (upperStatus === 'REJECTED') {
            etaStr = 'Rejected';
          } else if (isActive) {
            const etaMinutes = item.delivery?.tracking?.etaMinutes;
            if (etaMinutes) {
              const d = new Date();
              d.setMinutes(d.getMinutes() + etaMinutes);
              etaStr = `Est. Time ${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
            } else {
              etaStr = 'Preparing...';
            }
          }

          return (
            <TouchableOpacity style={st.card} onPress={() => handleOrderPress(item)} activeOpacity={0.9}>
              
              {/* Order ID & Date Row */}
              <View style={st.cardHeaderRow}>
                <View style={st.orderIdCol}>
                  <Text style={st.receiptIcon}>🧾</Text>
                  <Text style={st.orderId}># {item.orderId.slice(-8)}</Text>
                </View>
                <Text style={st.dateText}>{formatDate(item.createdAt)}</Text>
              </View>

              {/* Item Details Row */}
              {firstItem && (
                <View style={st.itemContentRow}>
                  
                  <View style={st.itemImageWrap}>
                    {firstItem.image ? (
                      <Image source={{ uri: firstItem.image }} style={st.itemImage} />
                    ) : (
                      <Text style={{fontSize: 24}}>🍲</Text>
                    )}
                  </View>

                  <Text style={st.itemQty}>{firstItem.quantity} x</Text>
                  
                  <View style={st.itemInfo}>
                    <Text style={st.itemName}>{firstItem.name}</Text>
                    {firstItem.variantName ? (
                      <Text style={st.itemVariant}>{firstItem.variantName}</Text>
                    ) : (
                      <Text style={st.itemVariant}>Standard</Text>
                    )}
                  </View>

                  <View style={st.priceCol}>
                    <Text style={st.itemPrice}>₹{item.pricing?.grandTotal ?? item.pricing?.itemsTotal ?? 0}</Text>
                  </View>

                </View>
              )}

              {/* ETA Pill Row & Cancel Action */}
              <View style={st.etaPillContainer}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={[st.etaPill, isCancelled && st.cancelledPill]}>
                     <Text style={[st.etaPillText, isCancelled && st.cancelledPillText]}>{etaStr}</Text>
                  </View>
                  {item.items.length > 1 && (
                    <Text style={st.moreItemsText}>+ {item.items.length - 1} more items</Text>
                  )}
                </View>
                {item.status === 'PLACED' && (
                  <TouchableOpacity
                    style={st.cardCancelBtn}
                    onPress={() => handleCancelOrder(item)}
                    disabled={cancellingOrderId === item._id}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    {cancellingOrderId === item._id ? (
                      <ActivityIndicator size="small" color="#DC2626" />
                    ) : (
                      <Text style={st.cardCancelBtnText}>Cancel</Text>
                    )}
                  </TouchableOpacity>
                )}
              </View>

            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={
          <View style={st.empty}>
            <Text style={{ fontSize: 56 }}>📦</Text>
            <Text style={st.emptyTitle}>{fetchError ? 'Failed to load orders' : 'No orders found'}</Text>
            {fetchError && <Text style={{ color: '#EF4444', marginTop: 8, textAlign: 'center', paddingHorizontal: 20 }}>{fetchError}</Text>}
            <TouchableOpacity onPress={onRefresh} style={{ marginTop: 16, backgroundColor: '#4F46E5', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 8 }}>
              <Text style={{ color: '#FFF', fontWeight: '700' }}>Retry</Text>
            </TouchableOpacity>
          </View>
        }
      />
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F9FAFB' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },

  // Header
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 60,
    paddingBottom: 20,
    backgroundColor: '#F9FAFB',
  },
  iconBtn: { padding: 4 },
  headerIcon: { fontSize: 24, color: '#111827', fontWeight: '500' },
  headerTitle: { fontSize: 18, fontWeight: '800', color: '#111827' },
  searchInput: {
    flex: 1,
    height: 40,
    backgroundColor: '#F3F4F6',
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 16,
    color: '#111827',
    marginRight: 16,
  },

  // Tabs
  tabsContainer: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    marginBottom: 20,
    gap: 12,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
  },
  tabBtnActive: {
    backgroundColor: '#E0E7FF',
  },
  tabText: {
    color: '#6B7280',
    fontSize: 14,
    fontWeight: '700',
  },
  tabTextActive: {
    color: '#4F46E5',
  },

  // List
  list: { padding: 20, paddingTop: 0, paddingBottom: 80, gap: 16 },

  // Card
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    shadowColor: '#000', shadowOpacity: 0.03, shadowRadius: 8, elevation: 2,
    shadowOffset: { width: 0, height: 2 },
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  orderIdCol: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  receiptIcon: { fontSize: 18, color: '#F5A623' },
  orderId: { fontSize: 15, fontWeight: '800', color: '#111827' },
  dateText: { fontSize: 13, color: '#9CA3AF', fontWeight: '500' },

  itemContentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  itemImageWrap: {
    width: 48, height: 48, borderRadius: 12,
    backgroundColor: '#F3F4F6',
    justifyContent: 'center', alignItems: 'center',
    marginRight: 16, overflow: 'hidden'
  },
  itemImage: { width: '100%', height: '100%' },
  itemQty: { fontSize: 14, fontWeight: '800', color: '#111827', width: 28 },
  
  itemInfo: { flex: 1 },
  itemName: { fontSize: 15, fontWeight: '800', color: '#111827', marginBottom: 2 },
  itemVariant: { fontSize: 12, color: '#9CA3AF' },
  
  priceCol: { alignItems: 'flex-end', justifyContent: 'center' },
  itemPrice: { fontSize: 16, fontWeight: '800', color: '#111827' },

  etaPillContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  etaPill: {
    backgroundColor: '#1F2937',
    paddingHorizontal: 12, paddingVertical: 6,
    borderRadius: 8, alignSelf: 'flex-start'
  },
  etaPillText: { color: '#FFF', fontSize: 11, fontWeight: '700' },
  cancelledPill: {
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  cancelledPillText: { color: '#DC2626' },
  historyFilterRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 20,
    paddingBottom: 10,
  },
  historyFilterChip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#E5E7EB',
  },
  historyFilterChipActive: {
    backgroundColor: '#111827',
  },
  historyFilterText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#4B5563',
  },
  historyFilterTextActive: {
    color: '#FFFFFF',
  },
  moreItemsText: { color: '#9CA3AF', fontSize: 12, fontWeight: '500' },

  cardCancelBtn: {
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardCancelBtnText: {
    color: '#DC2626',
    fontSize: 12,
    fontWeight: '700',
  },

  // Empty
  empty: { paddingVertical: 60, alignItems: 'center' },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: '#111', marginTop: 12 },
});
