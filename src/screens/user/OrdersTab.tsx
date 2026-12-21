/**
 * OrdersTab.tsx — Modern Light Red & Light Black order history, live tracking & ratings
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  FlatList,
  Image,
  RefreshControl,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Share from 'react-native-share';
import { appConfig } from '../../config/appConfig';
import { generateInvoicePdf } from '../../utils/InvoiceGenerator';
import { ChevronLeftIcon, ReceiptIcon, SearchIcon, StarIcon } from '../../components/SvgIcons';
import { useToast } from '../../context/ToastContext';
import { cancelOrder } from '../../services/userApi';
import { theme } from '../../theme/tokens';

// ── Types ──────────────────────────────────────────────────────────────────────
interface OrderItem {
  name: string;
  quantity: number;
  image?: string;
  variantName?: string;
  price?: number;
  finalPrice?: number;
  unitPrice?: number;
  itemTotal?: number;
  isPromoStored?: boolean;
  addons?: Array<{ name: string; quantity?: number }>;
  pricing?: { finalPrice?: number; unitPrice?: number };
}

interface OrderDoc {
  _id: string;
  orderId: string;
  status: string;
  restaurantId?: { _id?: string; name?: string; logo?: string } | string;
  items: OrderItem[];
  pricing: {
    itemsTotal?: number;
    packagingFeeTotal?: number;
    platformFee?: number;
    deliveryFee?: number;
    taxTotal?: number;
    discountTotal?: number;
    promoDiscount?: number;
    grandTotal?: number;
    appliedCustomerTaxes?: Array<{
      name?: string;
      code?: string;
      amount?: number;
      rate?: number;
      isWaived?: boolean;
    }>;
  };
  payment: {
    mode: string;
    status: string;
    paidAmount?: number;
    refundReason?: string;
    refundStatus?: string;
    refundedAmount?: number;
  };
  cancellation?: {
    isCancelled?: boolean;
    cancelledAt?: string;
    reasonCode?: string;
    reason?: string;
    refund?: {
      eligible?: boolean;
      amount?: number;
      status?: string;
      processedAt?: string;
    };
  };
  promoCode?: string;
  coupon?: string | { code?: string };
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
  isRated?: boolean;
  rated?: boolean;
  createdAt: string;
}

type Props = {
  idToken: string;
  ratedOrderIds?: string[];
  onOpenTracking: (order: OrderDoc) => void;
  onOpenReview: (order: OrderDoc) => void;
  onBack?: () => void;
};

type TabType = 'Delivery' | 'History' | 'Rating';
type HistoryFilter = 'All' | 'Delivered' | 'Cancelled';

function formatDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const day = String(d.getDate()).padStart(2, '0');
  const mon = String(d.getMonth() + 1).padStart(2, '0');
  const yr = d.getFullYear();
  return `${day}/${mon}/${yr}`;
}

export default function OrdersTab({
  idToken,
  ratedOrderIds = [],
  onOpenTracking,
  onOpenReview,
  onBack,
}: Props) {
  const { showToast } = useToast();
  const [orders, setOrders] = useState<OrderDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [generatingInvoiceId, setGeneratingInvoiceId] = useState<string | null>(null);
  const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<TabType>('History');
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('All');
  const [hasAutoSwitchedTab, setHasAutoSwitchedTab] = useState(false);

  const [isSearching, setIsSearching] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [fetchError, setFetchError] = useState<string | null>(null);

  const isTerminalStatus = (status?: string) => {
    const s = (status || '').toUpperCase();
    return s === 'DELIVERED' || s === 'CANCELLED' || s === 'CANCELED' || s === 'REJECTED';
  };

  const isOrderRated = useCallback(
    (o: OrderDoc) =>
      Boolean(o.hasRated || o.isRated || o.rated || ratedOrderIds.includes(o.orderId) || ratedOrderIds.includes(o._id)),
    [ratedOrderIds],
  );

  useEffect(() => {
    if (!isSearching) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setIsSearching(false);
      setSearchQuery('');
      return true;
    });
    return () => sub.remove();
  }, [isSearching]);

  const fetchOrders = useCallback(async () => {
    try {
      setFetchError(null);
      const res = await fetch(`${appConfig.apiBaseUrl}/api/orders/my-orders?t=${Date.now()}`, {
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Cache-Control': 'no-cache',
          Pragma: 'no-cache',
        },
      });
      const json = await res.json();
      if (json.success) {
        const orderList = json.orders ?? json.data ?? [];
        setOrders(Array.isArray(orderList) ? orderList : []);
      } else {
        setFetchError(json.message || 'Failed to load orders');
      }
    } catch (e: any) {
      setFetchError(e.message || 'Network error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [idToken]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  const hasActiveOrders = useMemo(
    () => orders.some(o => !isTerminalStatus(o.status)),
    [orders],
  );

  const unratedCount = useMemo(
    () => orders.filter(o => (o.status || '').toUpperCase() === 'DELIVERED' && !isOrderRated(o)).length,
    [orders, isOrderRated],
  );

  useEffect(() => {
    if (!hasActiveOrders) return;
    const interval = setInterval(fetchOrders, 30000);
    return () => clearInterval(interval);
  }, [hasActiveOrders, fetchOrders]);

  useEffect(() => {
    if (hasActiveOrders && !hasAutoSwitchedTab) {
      setActiveTab('Delivery');
      setHasAutoSwitchedTab(true);
    }
  }, [hasActiveOrders, hasAutoSwitchedTab]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchOrders();
  };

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
      ],
    );
  };

  const handleDownloadInvoice = async (order: OrderDoc) => {
    try {
      setGeneratingInvoiceId(order._id);
      const pdfPath = await generateInvoicePdf({
        orderId: order.orderId,
        createdAt: order.createdAt,
        status: order.status,
        paymentMode: order.payment?.mode || 'CASH',
        paymentStatus: order.payment?.status,
        paidAmount: order.payment?.paidAmount,
        items: order.items,
        pricing: order.pricing,
        promoCode: order.promoCode,
        coupon: order.coupon,
        restaurantName: typeof order.restaurantId === 'object' ? order.restaurantId?.name : undefined,
        cancellation: order.cancellation,
        refundReason: order.payment?.refundReason,
        refundStatus: order.payment?.refundStatus,
        refundedAmount: order.payment?.refundedAmount,
      });
      if (pdfPath) {
        await Share.open({
          url: `file://${pdfPath}`,
          type: 'application/pdf',
          title: `Invoice_${order.orderId}`,
        });
      }
    } catch {
      showToast({ type: 'error', title: 'Error', body: 'Failed to generate invoice.' });
    } finally {
      setGeneratingInvoiceId(null);
    }
  };

  const filteredOrders = orders.filter(o => {
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchOrderId = o.orderId?.toLowerCase().includes(q);
      const matchItem = o.items.some(item => item.name?.toLowerCase().includes(q));
      const restName = typeof o.restaurantId === 'object' ? o.restaurantId?.name : '';
      const matchRest = restName?.toLowerCase().includes(q);
      if (!matchOrderId && !matchItem && !matchRest) return false;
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
    if (activeTab === 'Rating') return upperStatus === 'DELIVERED' && !isOrderRated(o);
    return true;
  });

  const handleOrderPress = (order: OrderDoc) => {
    const upperStatus = (order.status || '').toUpperCase();
    if (!isTerminalStatus(upperStatus)) {
      onOpenTracking(order);
      return;
    }

    if (upperStatus === 'CANCELLED' || upperStatus === 'CANCELED' || upperStatus === 'REJECTED') {
      const reasonText =
        order.cancellation?.reason ||
        order.payment?.refundReason ||
        `Order #${order.orderId.slice(-8)} was ${upperStatus === 'REJECTED' ? 'rejected by the restaurant' : 'cancelled'}.`;
      showToast({
        type: 'info',
        title: upperStatus === 'REJECTED' ? 'Order Rejected' : 'Order Cancelled',
        body: reasonText,
      });
      return;
    }

    if (activeTab === 'Rating') {
      onOpenReview(order);
    } else {
      handleDownloadInvoice(order);
    }
  };

  if (loading) {
    return (
      <View style={st.center}>
        <StatusBar barStyle="dark-content" backgroundColor={theme.colors.white} />
        <ActivityIndicator color={theme.colors.brandPrimary} size="large" />
      </View>
    );
  }

  return (
    <View style={st.root}>
      <StatusBar barStyle="dark-content" backgroundColor={theme.colors.white} />

      {/* ── Header ───────────────────────────────────────────────────────── */}
      <View style={st.header}>
        {isSearching ? (
          <>
            <TouchableOpacity
              style={st.backBtn}
              onPress={() => {
                setIsSearching(false);
                setSearchQuery('');
              }}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <ChevronLeftIcon size={20} color={theme.colors.ink900} />
            </TouchableOpacity>
            <TextInput
              style={st.searchInput}
              placeholder="Search items, restaurant or order ID..."
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoFocus
              placeholderTextColor={theme.colors.ink400}
            />
          </>
        ) : (
          <>
            <TouchableOpacity
              style={st.backBtn}
              onPress={onBack}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <ChevronLeftIcon size={20} color={theme.colors.ink900} />
            </TouchableOpacity>
            <Text style={st.headerTitle}>Your Orders</Text>
            <TouchableOpacity
              style={st.searchBtn}
              onPress={() => setIsSearching(true)}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <SearchIcon size={19} color={theme.colors.brandPrimary} />
            </TouchableOpacity>
          </>
        )}
      </View>

      {/* ── Segmented Tabs ───────────────────────────────────────────────── */}
      <View style={st.tabsWrap}>
        <View style={st.tabsBar}>
          {hasActiveOrders && (
            <TouchableOpacity
              style={[st.tabBtn, activeTab === 'Delivery' && st.tabBtnActive]}
              onPress={() => setActiveTab('Delivery')}
              activeOpacity={0.85}
            >
              <Text style={[st.tabText, activeTab === 'Delivery' && st.tabTextActive]}>Active</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={[st.tabBtn, activeTab === 'History' && st.tabBtnActive]}
            onPress={() => setActiveTab('History')}
            activeOpacity={0.85}
          >
            <Text style={[st.tabText, activeTab === 'History' && st.tabTextActive]}>History</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[st.tabBtn, activeTab === 'Rating' && st.tabBtnActive]}
            onPress={() => setActiveTab('Rating')}
            activeOpacity={0.85}
          >
            <View style={st.tabLabelRow}>
              <Text style={[st.tabText, activeTab === 'Rating' && st.tabTextActive]}>Rate</Text>
              {unratedCount > 0 && (
                <View style={[st.countBadge, activeTab === 'Rating' && st.countBadgeActive]}>
                  <Text style={st.countBadgeText}>{unratedCount}</Text>
                </View>
              )}
            </View>
          </TouchableOpacity>
        </View>
      </View>

      {activeTab === 'History' && (
        <View style={st.historyFilterRow}>
          {(['All', 'Delivered', 'Cancelled'] as HistoryFilter[]).map(f => (
            <TouchableOpacity
              key={f}
              style={[st.filterChip, historyFilter === f && st.filterChipActive]}
              onPress={() => setHistoryFilter(f)}
              activeOpacity={0.8}
            >
              <Text style={[st.filterChipText, historyFilter === f && st.filterChipTextActive]}>
                {f}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* ── Orders List ──────────────────────────────────────────────────── */}
      <FlatList
        data={filteredOrders}
        keyExtractor={o => o._id}
        contentContainerStyle={st.list}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={theme.colors.brandPrimary}
          />
        }
        renderItem={({ item }) => {
          const mainItems = item.items.filter(
            (i: any) =>
              !i?.isPromoStored &&
              !String(i?.name || '').startsWith('Combo Included:') &&
              !String(i?.name || '').startsWith('FREE:'),
          );
          const displayItems = mainItems.length > 0 ? mainItems : item.items;
          const firstItem = displayItems[0];
          const totalItems = displayItems.reduce((sum, i) => sum + (i.quantity || 1), 0);
          const upperStatus = (item.status || '').toUpperCase();
          const isActive = !isTerminalStatus(upperStatus);
          const isCancelled =
            upperStatus === 'CANCELLED' || upperStatus === 'CANCELED' || upperStatus === 'REJECTED';
          const isDelivered = upperStatus === 'DELIVERED';
          const restaurantName =
            typeof item.restaurantId === 'object' ? item.restaurantId?.name : undefined;
          const rated = isOrderRated(item);

          let statusLabel = 'Delivered';
          if (upperStatus === 'CANCELLED' || upperStatus === 'CANCELED') {
            statusLabel = 'Cancelled';
          } else if (upperStatus === 'REJECTED') {
            statusLabel = 'Rejected';
          } else if (isActive) {
            const etaMinutes = item.delivery?.tracking?.etaMinutes;
            if (etaMinutes) {
              const d = new Date();
              d.setMinutes(d.getMinutes() + etaMinutes);
              statusLabel = `ETA ${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
            } else {
              statusLabel = upperStatus.replace(/_/g, ' ');
            }
          }

          return (
            <TouchableOpacity
              style={st.card}
              onPress={() => handleOrderPress(item)}
              activeOpacity={0.88}
            >
              {/* Header Row */}
              <View style={st.cardHeader}>
                <View style={st.orderIdRow}>
                  <ReceiptIcon size={15} color={theme.colors.brandPrimary} />
                  <Text style={st.orderId}>#{item.orderId.slice(-8)}</Text>
                  {restaurantName ? (
                    <Text style={st.restName} numberOfLines={1}>
                      • {restaurantName}
                    </Text>
                  ) : null}
                </View>
                <Text style={st.dateText}>{formatDate(item.createdAt)}</Text>
              </View>

              {/* Item Row */}
              {firstItem && (
                <View style={st.itemRow}>
                  <View style={st.itemImgWrap}>
                    {firstItem.image ? (
                      <Image source={{ uri: firstItem.image }} style={st.itemImg} />
                    ) : (
                      <Text style={st.itemImgLetter}>
                        {(firstItem.name || 'O')[0].toUpperCase()}
                      </Text>
                    )}
                  </View>

                  <View style={st.itemInfo}>
                    <Text style={st.itemName} numberOfLines={1}>
                      {firstItem.quantity}× {firstItem.name}
                    </Text>
                    <Text style={st.itemSub} numberOfLines={1}>
                      {[
                        firstItem.variantName,
                        totalItems > firstItem.quantity ? `+${totalItems - firstItem.quantity} more` : null,
                        item.payment?.mode,
                      ]
                        .filter(Boolean)
                        .join(' • ')}
                    </Text>
                  </View>

                  <Text style={st.totalPrice}>
                    ₹{item.pricing?.grandTotal ?? item.pricing?.itemsTotal ?? 0}
                  </Text>
                </View>
              )}

              {isCancelled && (item.cancellation?.reason || item.cancellation?.reasonCode || item.payment?.refundReason) && (
                <View style={st.cancelReasonBanner}>
                  <Text style={st.cancelReasonBannerText} numberOfLines={2}>
                    Reason: {item.cancellation?.reason || item.payment?.refundReason || String(item.cancellation?.reasonCode).replace(/_/g, ' ')}
                  </Text>
                  {(item.cancellation?.refund?.status || item.payment?.refundStatus) &&
                    (item.cancellation?.refund?.status || item.payment?.refundStatus) !== 'NONE' && (
                      <Text style={st.refundStatusNote}>
                        Refund: {item.cancellation?.refund?.status || item.payment?.refundStatus}
                      </Text>
                    )}
                </View>
              )}

              {/* Footer Row */}
              <View style={st.cardFooter}>
                <View
                  style={[
                    st.statusPill,
                    isActive && st.statusPillActive,
                    isCancelled && st.statusPillCancelled,
                  ]}
                >
                  <Text
                    style={[
                      st.statusPillText,
                      isActive && st.statusPillTextActive,
                      isCancelled && st.statusPillTextCancelled,
                    ]}
                  >
                    {statusLabel}
                  </Text>
                </View>

                <View style={st.actionsRow}>
                  {upperStatus === 'PLACED' && (
                    <TouchableOpacity
                      style={st.cancelPill}
                      onPress={() => handleCancelOrder(item)}
                      disabled={cancellingOrderId === item._id}
                    >
                      {cancellingOrderId === item._id ? (
                        <ActivityIndicator size="small" color={theme.colors.brandPrimary} />
                      ) : (
                        <Text style={st.cancelPillText}>Cancel</Text>
                      )}
                    </TouchableOpacity>
                  )}

                  {isActive && (
                    <TouchableOpacity
                      style={st.trackPill}
                      onPress={() => onOpenTracking(item)}
                      activeOpacity={0.85}
                    >
                      <Text style={st.trackPillText}>Track Order ›</Text>
                    </TouchableOpacity>
                  )}

                  {isTerminalStatus(upperStatus) && activeTab === 'History' && (
                    <TouchableOpacity
                      style={st.invoicePill}
                      onPress={() => handleDownloadInvoice(item)}
                      disabled={generatingInvoiceId === item._id}
                      activeOpacity={0.85}
                    >
                      {generatingInvoiceId === item._id ? (
                        <ActivityIndicator size="small" color={theme.colors.ink900} />
                      ) : (
                        <Text style={st.invoicePillText}>Invoice</Text>
                      )}
                    </TouchableOpacity>
                  )}

                  {isDelivered && !rated && (
                    <TouchableOpacity
                      style={st.ratePill}
                      onPress={() => onOpenReview(item)}
                      activeOpacity={0.85}
                    >
                      <StarIcon size={12} color="#FFFFFF" />
                      <Text style={st.ratePillText}>Rate Order</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={
          <View style={st.empty}>
            <View style={st.emptyIconWrap}>
              <ReceiptIcon size={34} color={theme.colors.brandPrimary} />
            </View>
            <Text style={st.emptyTitle}>
              {fetchError
                ? 'Failed to load orders'
                : activeTab === 'Rating'
                ? 'All caught up!'
                : 'No orders found'}
            </Text>
            <Text style={st.emptySub}>
              {fetchError
                ? fetchError
                : activeTab === 'Rating'
                ? 'You have rated all of your delivered orders.'
                : 'Your order history and live deliveries will appear here.'}
            </Text>
            {fetchError ? (
              <TouchableOpacity onPress={onRefresh} style={st.retryBtn} activeOpacity={0.85}>
                <Text style={st.retryBtnText}>Retry</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        }
      />
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.brandCanvasDark },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.colors.brandCanvasDark },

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
    gap: 12,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: theme.colors.lineLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  searchBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: { fontSize: 17, fontWeight: '900', color: theme.colors.ink900 },
  searchInput: {
    flex: 1,
    height: 40,
    backgroundColor: theme.colors.brandCanvasDark,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.line,
    paddingHorizontal: 14,
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.ink900,
  },

  tabsWrap: {
    backgroundColor: theme.colors.white,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineLight,
  },
  tabsBar: {
    flexDirection: 'row',
    backgroundColor: theme.colors.lineLight,
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBtnActive: { backgroundColor: theme.colors.dark },
  tabLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tabText: { fontSize: 13.5, fontWeight: '700', color: theme.colors.ink500 },
  tabTextActive: { color: '#FFFFFF', fontWeight: '800' },
  countBadge: {
    backgroundColor: theme.colors.brandPrimary,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
  },
  countBadgeActive: { backgroundColor: theme.colors.brandPrimary },
  countBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900' },

  historyFilterRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 4,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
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

  list: { padding: 16, paddingBottom: 40, gap: 12 },

  card: {
    backgroundColor: theme.colors.white,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    gap: 12,
    ...theme.shadow.card,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineLight,
  },
  orderIdRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, marginRight: 8 },
  orderId: { fontSize: 13, fontWeight: '900', color: theme.colors.ink900 },
  restName: { fontSize: 12.5, fontWeight: '700', color: theme.colors.ink500, flexShrink: 1 },
  dateText: { fontSize: 11.5, fontWeight: '600', color: theme.colors.ink400 },

  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  itemImgWrap: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: theme.colors.brandPrimarySoft,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  itemImg: { width: '100%', height: '100%' },
  itemImgLetter: { fontSize: 19, fontWeight: '900', color: theme.colors.brandPrimary },
  itemInfo: { flex: 1 },
  itemName: { fontSize: 14, fontWeight: '800', color: theme.colors.ink900 },
  itemSub: { fontSize: 11.5, color: theme.colors.ink500, fontWeight: '600', marginTop: 2 },
  totalPrice: { fontSize: 15.5, fontWeight: '900', color: theme.colors.ink900 },

  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  statusPill: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  statusPillActive: {
    backgroundColor: theme.colors.dark,
  },
  statusPillCancelled: {
    backgroundColor: theme.colors.brandPrimarySoft,
  },
  statusPillText: { fontSize: 11, fontWeight: '800', color: '#16A34A' },
  statusPillTextActive: { color: '#FFFFFF' },
  statusPillTextCancelled: { color: theme.colors.brandPrimary },

  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cancelPill: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  cancelPillText: { fontSize: 11.5, fontWeight: '800', color: theme.colors.brandPrimary },
  cancelReasonBanner: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginBottom: 10,
    gap: 2,
  },
  cancelReasonBannerText: { fontSize: 12, fontWeight: '700', color: theme.colors.ink900 },
  refundStatusNote: { fontSize: 11, fontWeight: '800', color: theme.colors.brandPrimary },
  trackPill: {
    backgroundColor: theme.colors.brandPrimary,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  trackPillText: { fontSize: 11.5, fontWeight: '800', color: '#FFFFFF' },
  invoicePill: {
    backgroundColor: theme.colors.lineLight,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  invoicePillText: { fontSize: 11.5, fontWeight: '800', color: theme.colors.ink900 },
  ratePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: theme.colors.brandPrimary,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  ratePillText: { fontSize: 11.5, fontWeight: '800', color: '#FFFFFF' },

  empty: { alignItems: 'center', paddingVertical: 64, paddingHorizontal: 28, gap: 8 },
  emptyIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: theme.colors.brandPrimarySoft,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 6,
  },
  emptyTitle: { fontSize: 17, fontWeight: '900', color: theme.colors.ink900, textAlign: 'center' },
  emptySub: { fontSize: 13, color: theme.colors.ink500, textAlign: 'center', lineHeight: 19 },
  retryBtn: {
    marginTop: 10,
    backgroundColor: theme.colors.brandPrimary,
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 12,
  },
  retryBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13.5 },
});
