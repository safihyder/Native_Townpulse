import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useToast } from '../../context/ToastContext';

type Props = {
  activeOrders: any[];
  setActiveOrders: (orders: any[]) => void;
  apiFetch: (path: string, opts?: any) => Promise<any>;
};

type OrdersView = 'active' | 'history';
type HistoryStatusFilter = 'ALL' | 'DELIVERED' | 'CANCELLED';

export function RestaurantOrdersTab({ activeOrders, setActiveOrders, apiFetch }: Props) {
  const { showToast } = useToast();
  const [loadingAction, setLoadingAction] = useState<string | null>(null);

  const [view, setView] = useState<OrdersView>('active');
  const [historyFilter, setHistoryFilter] = useState<HistoryStatusFilter>('ALL');
  const [historyOrders, setHistoryOrders] = useState<any[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyRefreshing, setHistoryRefreshing] = useState(false);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyHasMore, setHistoryHasMore] = useState(false);

  const fetchHistory = useCallback(async (page = 1, status: HistoryStatusFilter = historyFilter, isRefresh = false) => {
    try {
      if (isRefresh) setHistoryRefreshing(true);
      else setHistoryLoading(true);

      const json = await apiFetch(`/api/orders/restaurant/history?page=${page}&limit=25&status=${status}`);
      const list = json.orders || [];
      if (page === 1) {
        setHistoryOrders(list);
      } else {
        setHistoryOrders(prev => [...prev, ...list]);
      }
      setHistoryPage(page);
      const totalPages = json.totalPages || json.pagination?.totalPages || 1;
      setHistoryHasMore(json.pagination?.hasMore ?? page < totalPages);
    } catch (err: any) {
      showToast({ type: 'error', title: 'History Error', body: err.message || 'Could not load order history.' });
    } finally {
      setHistoryLoading(false);
      setHistoryRefreshing(false);
    }
  }, [apiFetch, historyFilter, showToast]);

  useEffect(() => {
    if (view === 'history') {
      fetchHistory(1, historyFilter);
    }
  }, [view, historyFilter, fetchHistory]);

  const handleOrderAction = async (orderId: string, action: string) => {
    if (loadingAction) return;
    setLoadingAction(`${orderId}:${action}`);
    try {
      await apiFetch(`/api/orders/${orderId}/restaurant-status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const json = await apiFetch('/api/orders/restaurant/active');
      setActiveOrders(json.orders || []);
    } catch (err: any) {
      showToast({ type: 'error', title: 'Error', body: err.message });
    } finally {
      setLoadingAction(null);
    }
  };

  const isActionLoading = (orderId: string, action: string) => loadingAction === `${orderId}:${action}`;
  const isOrderBusy = (orderId: string) => loadingAction?.startsWith(`${orderId}:`);
  const isAnyLoading = !!loadingAction;

  const formatDate = (ds?: string) => {
    if (!ds) return '';
    const d = new Date(ds);
    return `${d.toLocaleDateString()} · ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  };

  const renderOrderItemsAndMeta = (order: any) => (
    <>
      {order.items?.map((it: any, i: number) => (
        <View key={i} style={styles.orderItemBlock}>
          <Text style={styles.orderItem}>
            {it.quantity}{'\u00D7'} {it.name}
            {it.variantName ? ` (${it.variantName})` : ''} — {'\u20B9'}{it.itemTotal}
          </Text>
          {Array.isArray(it.addons) && it.addons.length > 0 && (
            <View style={styles.addonsList}>
              {it.addons.map((a: any, ai: number) => {
                const addonQty = a.quantity || 1;
                const addonPrice = typeof a.price === 'number' ? a.price * addonQty : null;
                return (
                  <Text key={ai} style={styles.addonText}>
                    + {addonQty > 1 ? `${addonQty}\u00D7 ` : ''}{a.name}
                    {addonPrice !== null ? ` (\u20B9${addonPrice})` : ''}
                  </Text>
                );
              })}
            </View>
          )}
        </View>
      ))}

      <View style={styles.metaRow}>
        {!!order.fulfillment?.type && (
          <View style={styles.metaChip}>
            <Text style={styles.metaChipText}>{String(order.fulfillment.type).replace(/_/g, ' ')}</Text>
          </View>
        )}
        {!!order.payment?.mode && (
          <View style={styles.metaChip}>
            <Text style={styles.metaChipText}>
              {order.payment.mode}{order.payment.status ? ` · ${order.payment.status}` : ''}
            </Text>
          </View>
        )}
      </View>

      {(order.notes || order.specialInstructions) ? (
        <Text style={styles.notesText}>
          Note: {order.notes || order.specialInstructions}
        </Text>
      ) : null}

      <Text style={styles.orderTotal}>Total: {'\u20B9'}{order.pricing?.grandTotal}</Text>

      {(order.customer?.userId || order.customer?.name || order.customer?.phone) && (
        <Text style={styles.customerInfo}>
          {order.customer?.userId?.name || order.customer?.name || 'Customer'}
          {(order.customer?.userId?.phone || order.customer?.phone) ? ` · ${order.customer?.userId?.phone || order.customer?.phone}` : ''}
        </Text>
      )}

      {order.fulfillment?.type === 'DELIVERY' && order.fulfillment?.address && (
        <Text style={styles.addressInfo} numberOfLines={2}>
          {[order.fulfillment.address.street || order.fulfillment.address.line1, order.fulfillment.address.city].filter(Boolean).join(', ')}
        </Text>
      )}
    </>
  );

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      showsVerticalScrollIndicator={false}
      refreshControl={
        view === 'history' ? (
          <RefreshControl
            refreshing={historyRefreshing}
            onRefresh={() => fetchHistory(1, historyFilter, true)}
            tintColor="#F5A623"
          />
        ) : undefined
      }
    >
      {/* Active | History Segmented Switch */}
      <View style={styles.segmentWrap}>
        <TouchableOpacity
          style={[styles.segmentBtn, view === 'active' && styles.segmentBtnActive]}
          onPress={() => setView('active')}
          activeOpacity={0.8}
        >
          <Text style={[styles.segmentText, view === 'active' && styles.segmentTextActive]}>
            Active ({activeOrders.length})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.segmentBtn, view === 'history' && styles.segmentBtnActive]}
          onPress={() => setView('history')}
          activeOpacity={0.8}
        >
          <Text style={[styles.segmentText, view === 'history' && styles.segmentTextActive]}>
            Order History
          </Text>
        </TouchableOpacity>
      </View>

      {view === 'history' ? (
        <>
          <View style={styles.filterChipsRow}>
            {(['ALL', 'DELIVERED', 'CANCELLED'] as HistoryStatusFilter[]).map(st => (
              <TouchableOpacity
                key={st}
                style={[styles.filterChip, historyFilter === st && styles.filterChipActive]}
                onPress={() => setHistoryFilter(st)}
                activeOpacity={0.8}
              >
                <Text style={[styles.filterChipText, historyFilter === st && styles.filterChipTextActive]}>
                  {st === 'ALL' ? 'All' : st === 'DELIVERED' ? 'Delivered' : 'Cancelled'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {historyLoading && historyOrders.length === 0 ? (
            <View style={styles.emptyCard}>
              <ActivityIndicator size="large" color="#F5A623" />
              <Text style={[styles.emptyDesc, { marginTop: 12 }]}>Loading order history...</Text>
            </View>
          ) : historyOrders.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>No Past Orders</Text>
              <Text style={styles.emptyDesc}>Completed and cancelled orders will appear here.</Text>
            </View>
          ) : (
            <>
              {historyOrders.map((order: any) => (
                <View key={order._id || order.orderId} style={styles.orderCard}>
                  <View style={styles.orderHead}>
                    <View>
                      <Text style={styles.orderId}>{order.orderId}</Text>
                      {!!order.createdAt && <Text style={styles.historyDate}>{formatDate(order.createdAt)}</Text>}
                    </View>
                    <View style={[styles.statusBadge, statusColor(order.status)]}>
                      <Text style={[styles.statusBadgeText, statusTextColor(order.status)]}>
                        {String(order.status || '').replace(/_/g, ' ')}
                      </Text>
                    </View>
                  </View>

                  {renderOrderItemsAndMeta(order)}
                </View>
              ))}

              {historyHasMore && (
                <TouchableOpacity
                  style={styles.loadMoreBtn}
                  onPress={() => fetchHistory(historyPage + 1, historyFilter)}
                  disabled={historyLoading}
                  activeOpacity={0.8}
                >
                  {historyLoading ? (
                    <ActivityIndicator size="small" color="#1C2434" />
                  ) : (
                    <Text style={styles.loadMoreText}>Load More Orders</Text>
                  )}
                </TouchableOpacity>
              )}
            </>
          )}
        </>
      ) : activeOrders.length === 0 ? (
        <View style={styles.emptyCard}>
          <View style={styles.emptyIconBox}>
            <Text style={styles.emptyIcon}>No Orders</Text>
          </View>
          <Text style={styles.emptyTitle}>No Active Orders</Text>
          <Text style={styles.emptyDesc}>New orders will appear here automatically.</Text>
        </View>
      ) : (
        <>
          <View style={styles.headerCard}>
            <Text style={styles.headerTitle}>Active Orders</Text>
            <View style={styles.countBadge}>
              <Text style={styles.countText}>{activeOrders.length}</Text>
            </View>
          </View>

          {activeOrders.map((order: any) => (
            <View key={order.orderId} style={styles.orderCard}>
              <View style={styles.orderHead}>
                <Text style={styles.orderId}>{order.orderId}</Text>
                <View style={[styles.statusBadge, statusColor(order.status)]}>
                  <Text style={styles.statusBadgeText}>{order.status.replace(/_/g, ' ')}</Text>
                </View>
              </View>

              {renderOrderItemsAndMeta(order)}

              {order.status === 'PREPARING' && order.preparation?.startedAt && (
                <PreparationTimer startedAt={order.preparation.startedAt} />
              )}

              <View style={styles.orderBtns}>
                {order.status === 'PLACED' && (
                  <>
                    <TouchableOpacity
                      style={[
                        styles.actionBtn,
                        { backgroundColor: '#ECFDF5' },
                        isOrderBusy(order.orderId) && !isActionLoading(order.orderId, 'accept') && { opacity: 0.5 },
                      ]}
                      onPress={() => handleOrderAction(order.orderId, 'accept')}
                      disabled={isAnyLoading}
                      activeOpacity={0.7}
                    >
                      {isActionLoading(order.orderId, 'accept') ? (
                        <ActivityIndicator size="small" color="#15803D" />
                      ) : (
                        <Text style={[styles.actionBtnText, { color: '#15803D' }]}>Accept</Text>
                      )}
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.actionBtn,
                        { backgroundColor: '#FEF2F2' },
                        isOrderBusy(order.orderId) && !isActionLoading(order.orderId, 'reject') && { opacity: 0.5 },
                      ]}
                      onPress={() => handleOrderAction(order.orderId, 'reject')}
                      disabled={isAnyLoading}
                      activeOpacity={0.7}
                    >
                      {isActionLoading(order.orderId, 'reject') ? (
                        <ActivityIndicator size="small" color="#EF4444" />
                      ) : (
                        <Text style={[styles.actionBtnText, { color: '#EF4444' }]}>Reject</Text>
                      )}
                    </TouchableOpacity>
                  </>
                )}

                {order.status === 'CONFIRMED' && (
                  <TouchableOpacity
                    style={[
                      styles.actionBtn,
                      { backgroundColor: '#EFF6FF' },
                      isOrderBusy(order.orderId) && !isActionLoading(order.orderId, 'preparing') && { opacity: 0.5 },
                    ]}
                    onPress={() => handleOrderAction(order.orderId, 'preparing')}
                    disabled={isAnyLoading}
                    activeOpacity={0.7}
                  >
                    {isActionLoading(order.orderId, 'preparing') ? (
                      <ActivityIndicator size="small" color="#2563EB" />
                    ) : (
                      <Text style={[styles.actionBtnText, { color: '#2563EB' }]}>Start Preparing</Text>
                    )}
                  </TouchableOpacity>
                )}

                {order.status === 'PREPARING' && (
                  <TouchableOpacity
                    style={[
                      styles.actionBtn,
                      { backgroundColor: '#FFF7ED' },
                      isOrderBusy(order.orderId) && !isActionLoading(order.orderId, 'ready') && { opacity: 0.5 },
                    ]}
                    onPress={() => handleOrderAction(order.orderId, 'ready')}
                    disabled={isAnyLoading}
                    activeOpacity={0.7}
                  >
                    {isActionLoading(order.orderId, 'ready') ? (
                      <ActivityIndicator size="small" color="#F5A623" />
                    ) : (
                      <Text style={[styles.actionBtnText, { color: '#F5A623' }]}>Mark Ready for Pickup</Text>
                    )}
                  </TouchableOpacity>
                )}
              </View>
            </View>
          ))}
        </>
      )}

      <View style={{ height: 20 }} />
    </ScrollView>
  );
}

// ─── Preparation Timer ────────────────────────────────────────────────────────
function PreparationTimer({ startedAt }: { startedAt: string }) {
  const calc = () => {
    const diff = Math.max(0, Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000));
    return { h: Math.floor(diff / 3600), m: Math.floor((diff % 3600) / 60), s: diff % 60 };
  };
  const [elapsed, setElapsed] = useState(calc);
  useEffect(() => {
    const id = setInterval(() => setElapsed(calc()), 1000);
    return () => clearInterval(id);
  }, [startedAt]);
  const pad = (n: number) => String(n).padStart(2, '0');
  const isHot = elapsed.m >= 20;
  const isMed = elapsed.m >= 10 && !isHot;
  const accent = isHot ? '#EF4444' : isMed ? '#F59E0B' : '#2563EB';
  const bgColor = isHot ? '#FEF2F2' : isMed ? '#FFFBEB' : '#EFF6FF';
  return (
    <View style={{ backgroundColor: bgColor, borderRadius: 14, padding: 14, marginVertical: 10, alignItems: 'center', borderWidth: 1.5, borderColor: accent }}>
      <Text style={{ fontSize: 10, fontWeight: '800', letterSpacing: 1.5, color: accent, textTransform: 'uppercase', marginBottom: 6 }}>Preparing For</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        {elapsed.h > 0 && (
          <>
            <View style={{ backgroundColor: accent, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 }}>
              <Text style={{ color: '#FFF', fontSize: 28, fontWeight: '900', letterSpacing: 1 }}>{pad(elapsed.h)}</Text>
            </View>
            <Text style={{ color: accent, fontSize: 22, fontWeight: '900' }}>:</Text>
          </>
        )}
        <View style={{ backgroundColor: accent, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 }}>
          <Text style={{ color: '#FFF', fontSize: 28, fontWeight: '900', letterSpacing: 1 }}>{pad(elapsed.m)}</Text>
        </View>
        <Text style={{ color: accent, fontSize: 22, fontWeight: '900' }}>:</Text>
        <View style={{ backgroundColor: accent, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 }}>
          <Text style={{ color: '#FFF', fontSize: 28, fontWeight: '900', letterSpacing: 1 }}>{pad(elapsed.s)}</Text>
        </View>
      </View>
      <Text style={{ fontSize: 10, color: accent, marginTop: 6, fontWeight: '700' }}>
        {isHot ? 'Running Long!' : isMed ? 'Taking a while...' : 'On Track'}
      </Text>
    </View>
  );
}

function statusColor(status: string) {
  const m: Record<string, any> = {
    PLACED: { backgroundColor: '#FFF7ED' },
    CONFIRMED: { backgroundColor: '#EFF6FF' },
    PREPARING: { backgroundColor: '#F5F3FF' },
    READY_FOR_PICKUP: { backgroundColor: '#ECFDF5' },
    DELIVERED: { backgroundColor: '#ECFDF5' },
    COMPLETED: { backgroundColor: '#ECFDF5' },
    CANCELLED: { backgroundColor: '#FEF2F2' },
    REJECTED: { backgroundColor: '#FEF2F2' },
  };
  return m[status] || { backgroundColor: '#F3F4F6' };
}

function statusTextColor(status: string) {
  if (status === 'DELIVERED' || status === 'COMPLETED') return { color: '#15803D' };
  if (status === 'CANCELLED' || status === 'REJECTED') return { color: '#DC2626' };
  return { color: '#1C2434' };
}

// ─── Styles ────────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  scroll: { padding: 16, paddingBottom: 32 },
  segmentWrap: {
    flexDirection: 'row',
    backgroundColor: '#E5E7EB',
    borderRadius: 12,
    padding: 4,
    marginBottom: 14,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9,
    alignItems: 'center',
  },
  segmentBtnActive: {
    backgroundColor: '#FFFFFF',
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
  segmentText: { color: '#6B7280', fontSize: 13, fontWeight: '700' },
  segmentTextActive: { color: '#1C2434', fontWeight: '900' },
  filterChipsRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  filterChipActive: { backgroundColor: '#1C2434', borderColor: '#1C2434' },
  filterChipText: { color: '#4B5563', fontSize: 12, fontWeight: '700' },
  filterChipTextActive: { color: '#FFFFFF' },
  historyDate: { color: '#9CA3AF', fontSize: 11, fontWeight: '600', marginTop: 2 },
  loadMoreBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 6,
  },
  loadMoreText: { color: '#1C2434', fontSize: 13, fontWeight: '800' },
  emptyCard: {
    backgroundColor: '#FFFFFF', borderRadius: 16, padding: 40, alignItems: 'center',
    borderWidth: 1, borderColor: '#F3F4F6', elevation: 2,
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.04, shadowRadius: 8,
  },
  emptyIconBox: { marginBottom: 16 },
  emptyIcon: { fontSize: 18, fontWeight: '700', color: '#9CA3AF' },
  emptyTitle: { color: '#1C2434', fontSize: 20, fontWeight: '900', marginBottom: 6 },
  emptyDesc: { color: '#9CA3AF', fontSize: 13 },
  headerCard: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: '#FFFFFF', borderRadius: 16, padding: 18, marginBottom: 12,
    borderWidth: 1, borderColor: '#F3F4F6', elevation: 2,
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.04, shadowRadius: 8,
  },
  headerTitle: { color: '#1C2434', fontSize: 18, fontWeight: '900' },
  countBadge: { backgroundColor: '#F5A623', borderRadius: 10, minWidth: 28, height: 28, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 8 },
  countText: { color: '#FFF', fontSize: 13, fontWeight: '900' },
  orderCard: {
    backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16, marginBottom: 10,
    borderWidth: 1, borderColor: '#F3F4F6', elevation: 2,
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.04, shadowRadius: 8,
  },
  orderHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  orderId: { color: '#1C2434', fontSize: 14, fontWeight: '900' },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  statusBadgeText: { fontSize: 9, fontWeight: '800', color: '#1C2434', textTransform: 'uppercase', letterSpacing: 0.5 },
  orderItemBlock: { marginBottom: 4 },
  orderItem: { color: '#374151', fontSize: 13, fontWeight: '600', lineHeight: 20 },
  addonsList: { paddingLeft: 14, marginTop: 1 },
  addonText: { color: '#6B7280', fontSize: 12, lineHeight: 17 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  metaChip: { backgroundColor: '#F3F4F6', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  metaChipText: { color: '#4B5563', fontSize: 10, fontWeight: '700', textTransform: 'uppercase' },
  notesText: { color: '#B45309', backgroundColor: '#FFFBEB', fontSize: 12, fontWeight: '600', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, marginTop: 8 },
  orderTotal: { color: '#1C2434', fontSize: 15, fontWeight: '800', marginTop: 8 },
  customerInfo: { color: '#6B7280', fontSize: 12, marginTop: 4 },
  addressInfo: { color: '#9CA3AF', fontSize: 11, marginTop: 2 },
  orderBtns: { flexDirection: 'row', gap: 8, marginTop: 12 },
  actionBtn: { flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: 'center', justifyContent: 'center', minHeight: 44 },
  actionBtnText: { fontSize: 13, fontWeight: '800' },
});
