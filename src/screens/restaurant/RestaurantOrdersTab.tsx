import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SearchIcon } from '../../components/SvgIcons';
import { useToast } from '../../context/ToastContext';
import { theme } from '../../theme/tokens';

type Props = {
  activeOrders: any[];
  setActiveOrders: (orders: any[]) => void;
  apiFetch: (path: string, opts?: any) => Promise<any>;
};

type OrdersView = 'active' | 'history';
type ActiveStageFilter =
  | 'ALL'
  | 'PLACED'
  | 'CONFIRMED'
  | 'PREPARING'
  | 'READY_FOR_PICKUP'
  | 'OUT_FOR_DELIVERY';
type HistoryStatusFilter = 'ALL' | 'DELIVERED' | 'CANCELLED';

const IN_TRANSIT_STATUSES = new Set(['OUT_FOR_DELIVERY', 'DISPATCHED', 'ON_THE_WAY']);

const ACTIVE_FILTERS: { key: ActiveStageFilter; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'PLACED', label: 'New' },
  { key: 'CONFIRMED', label: 'Confirmed' },
  { key: 'PREPARING', label: 'Preparing' },
  { key: 'READY_FOR_PICKUP', label: 'Ready' },
  { key: 'OUT_FOR_DELIVERY', label: 'In Transit' },
];

const HISTORY_FILTERS: { key: HistoryStatusFilter; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'DELIVERED', label: 'Delivered' },
  { key: 'CANCELLED', label: 'Cancelled' },
];

const REJECT_REASON_TEMPLATES = [
  'Items out of stock',
  'Kitchen too busy right now',
  'Restaurant closing soon',
  'Cannot fulfill special instructions',
  'Packaging / preparation issue',
];

export function RestaurantOrdersTab({ activeOrders, setActiveOrders, apiFetch }: Props) {
  const { showToast } = useToast();
  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [activeRefreshing, setActiveRefreshing] = useState(false);

  const [view, setView] = useState<OrdersView>('active');
  const [activeFilter, setActiveFilter] = useState<ActiveStageFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [rejectTarget, setRejectTarget] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [expandedTimelines, setExpandedTimelines] = useState<Record<string, boolean>>({});

  const [historyFilter, setHistoryFilter] = useState<HistoryStatusFilter>('ALL');
  const [historyOrders, setHistoryOrders] = useState<any[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyRefreshing, setHistoryRefreshing] = useState(false);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyHasMore, setHistoryHasMore] = useState(false);

  const refreshActiveOrders = useCallback(async () => {
    try {
      setActiveRefreshing(true);
      const json = await apiFetch('/api/orders/restaurant/active');
      setActiveOrders(json.orders || []);
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Refresh Failed',
        body: err.message || 'Could not refresh active orders.',
      });
    } finally {
      setActiveRefreshing(false);
    }
  }, [apiFetch, setActiveOrders, showToast]);

  const fetchHistory = useCallback(
    async (page = 1, status: HistoryStatusFilter = historyFilter, isRefresh = false) => {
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
        showToast({
          type: 'error',
          title: 'History Error',
          body: err.message || 'Could not load order history.',
        });
      } finally {
        setHistoryLoading(false);
        setHistoryRefreshing(false);
      }
    },
    [apiFetch, historyFilter, showToast],
  );

  useEffect(() => {
    if (view === 'history') {
      fetchHistory(1, historyFilter);
    }
  }, [view, historyFilter, fetchHistory]);

  const handleOrderAction = async (
    orderId: string,
    action: string,
    extraBody?: Record<string, any>,
  ) => {
    if (loadingAction) return;
    setLoadingAction(`${orderId}:${action}`);
    try {
      await apiFetch(`/api/orders/${orderId}/restaurant-status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...(extraBody || {}) }),
      });
      const json = await apiFetch('/api/orders/restaurant/active');
      setActiveOrders(json.orders || []);
    } catch (err: any) {
      showToast({ type: 'error', title: 'Action Failed', body: err.message });
    } finally {
      setLoadingAction(null);
    }
  };

  const stageCounts = useMemo(() => {
    const counts = {
      PLACED: 0,
      CONFIRMED: 0,
      PREPARING: 0,
      READY_FOR_PICKUP: 0,
      OUT_FOR_DELIVERY: 0,
    };
    for (const o of activeOrders) {
      if (IN_TRANSIT_STATUSES.has(o.status)) {
        counts.OUT_FOR_DELIVERY += 1;
      } else if (o.status in counts) {
        counts[o.status as keyof typeof counts] += 1;
      }
    }
    return counts;
  }, [activeOrders]);

  const filteredActiveOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeOrders.filter(o => {
      if (activeFilter === 'OUT_FOR_DELIVERY') {
        if (!IN_TRANSIT_STATUSES.has(o.status)) return false;
      } else if (activeFilter !== 'ALL' && o.status !== activeFilter) {
        return false;
      }
      if (!q) return true;
      const idMatch = String(o.orderId || '').toLowerCase().includes(q);
      const customerName = String(o.customer?.userId?.name || o.customer?.name || '').toLowerCase();
      const itemMatch = Array.isArray(o.items)
        ? o.items.some((it: any) => String(it.name || '').toLowerCase().includes(q))
        : false;
      return idMatch || customerName.includes(q) || itemMatch;
    });
  }, [activeOrders, activeFilter, searchQuery]);

  const toggleTimeline = (key: string) =>
    setExpandedTimelines(prev => ({ ...prev, [key]: !prev[key] }));

  const isActionLoading = (orderId: string, action: string) => loadingAction === `${orderId}:${action}`;
  const isOrderBusy = (orderId: string) => loadingAction?.startsWith(`${orderId}:`);
  const isAnyLoading = !!loadingAction;

  const formatDate = (ds?: string) => {
    if (!ds) return '';
    const d = new Date(ds);
    return `${d.toLocaleDateString()} · ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  };

  const formatDurationBetween = (startTs?: string, endTs?: string) => {
    if (!startTs || !endTs) return '';
    const sec = Math.max(0, Math.floor((new Date(endTs).getTime() - new Date(startTs).getTime()) / 1000));
    if (Number.isNaN(sec)) return '';
    if (sec < 60) return `${sec}s`;
    const mins = Math.floor(sec / 60);
    const remSec = sec % 60;
    if (mins < 60) return remSec > 0 ? `${mins}m ${remSec}s` : `${mins}m`;
    const hrs = Math.floor(mins / 60);
    const remMin = mins % 60;
    return remMin > 0 ? `${hrs}h ${remMin}m` : `${hrs}h`;
  };

  const groupOrderItems = (rawItems: any[] = []) => {
    const groups: Array<{ parent: any; comboChildren: any[]; freebieChildren: any[] }> = [];
    for (const it of rawItems) {
      const nameStr = String(it?.name || '');
      const isComboChild = nameStr.startsWith('Combo Included:');
      const isFreebieChild = nameStr.startsWith('FREE:');
      const isPromo = Boolean(it?.isPromoStored) || ((isComboChild || isFreebieChild) && (it?.itemTotal ?? 0) === 0);

      if (isPromo && groups.length > 0) {
        const last = groups[groups.length - 1];
        if (isFreebieChild) {
          last.freebieChildren.push({ ...it, cleanName: nameStr.replace(/^FREE:\s*/i, '') });
        } else {
          last.comboChildren.push({ ...it, cleanName: nameStr.replace(/^Combo Included:\s*/i, '') });
        }
      } else {
        groups.push({ parent: it, comboChildren: [], freebieChildren: [] });
      }
    }
    return groups;
  };

  const handleCallCustomer = (phone: string) => {
    const cleaned = phone.replace(/[^\d+]/g, '');
    if (cleaned) Linking.openURL(`tel:${cleaned}`).catch(() => {});
  };

  const renderOrderItemsAndMeta = (order: any) => {
    const customerName = order.customer?.userId?.name || order.customer?.name || 'Customer';
    const customerPhone = order.customer?.userId?.phone || order.customer?.phone || '';
    const addressText =
      order.fulfillment?.type === 'DELIVERY' && order.fulfillment?.address
        ? [
            order.fulfillment.address.street || order.fulfillment.address.line1,
            order.fulfillment.address.city,
          ]
            .filter(Boolean)
            .join(', ')
        : '';

    return (
      <>
        <View style={styles.itemsBox}>
          {groupOrderItems(order.items).map(({ parent: it, comboChildren, freebieChildren }, i: number) => (
            <View key={i} style={[styles.orderItemBlock, i > 0 && styles.orderItemDivider]}>
              <View style={styles.orderItemRow}>
                <Text style={styles.orderItemQty}>{it.quantity}×</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.orderItem}>
                    {it.name}
                    {it.variantName ? ` (${it.variantName})` : ''}
                  </Text>
                  {Array.isArray(it.addons) && it.addons.length > 0 && (
                    <View style={styles.addonsList}>
                      {it.addons.map((a: any, ai: number) => {
                        const addonQty = a.quantity || 1;
                        const addonPrice = typeof a.price === 'number' ? a.price * addonQty : null;
                        return (
                          <Text key={ai} style={styles.addonText}>
                            + {addonQty > 1 ? `${addonQty}× ` : ''}
                            {a.name}
                            {addonPrice !== null ? ` (₹${addonPrice})` : ''}
                          </Text>
                        );
                      })}
                    </View>
                  )}
                  {freebieChildren.length > 0 ? (
                    <View style={styles.nestedPromoList}>
                      {freebieChildren.map((fc: any, fi: number) => (
                        <Text key={fi} style={styles.freebieText}>
                          🎁 Free {fc.quantity && fc.quantity > 1 ? `${fc.quantity}× ` : ''}
                          {fc.cleanName}
                        </Text>
                      ))}
                    </View>
                  ) : it.freebie?.name ? (
                    <Text style={styles.freebieText}>
                      🎁 Free {it.freebie.quantity && it.freebie.quantity > 1 ? `${it.freebie.quantity}× ` : ''}
                      {it.freebie.name}
                      {it.freebie.variantName ? ` (${it.freebie.variantName})` : ''}
                    </Text>
                  ) : null}
                  {comboChildren.length > 0 ? (
                    <View style={styles.nestedPromoList}>
                      {comboChildren.map((cc: any, ci: number) => (
                        <Text key={ci} style={styles.comboChildText}>
                          ↳ {cc.quantity && cc.quantity > 1 ? `${cc.quantity}× ` : ''}
                          {cc.cleanName}
                        </Text>
                      ))}
                    </View>
                  ) : Array.isArray(it.comboItems) && it.comboItems.length > 0 ? (
                    <Text style={styles.comboText}>
                      Includes:{' '}
                      {it.comboItems
                        .map(
                          (c: any) =>
                            `${c.quantity && c.quantity > 1 ? `${c.quantity}× ` : ''}${c.name}${
                              c.variantName ? ` (${c.variantName})` : ''
                            }`,
                        )
                        .join(', ')}
                    </Text>
                  ) : null}
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  {typeof it.pricing?.vendorPrice === 'number' ? (
                    <>
                      <Text style={styles.orderItemPrice}>
                        ₹{it.pricing.vendorPrice * (it.quantity || 1)}
                      </Text>
                      {typeof it.itemTotal === 'number' &&
                      it.itemTotal !== it.pricing.vendorPrice * (it.quantity || 1) ? (
                        <Text style={styles.customerSubPrice}>Cust ₹{it.itemTotal}</Text>
                      ) : null}
                    </>
                  ) : (
                    <Text style={styles.orderItemPrice}>₹{it.itemTotal}</Text>
                  )}
                </View>
              </View>
            </View>
          ))}
        </View>

        {(order.notes || order.specialInstructions) ? (
          <View style={styles.notesBox}>
            <Text style={styles.notesLabel}>KITCHEN NOTE</Text>
            <Text style={styles.notesText}>{order.notes || order.specialInstructions}</Text>
          </View>
        ) : null}

        {(order.cancellation?.reason || order.cancellation?.reasonCode) ? (
          <View style={styles.notesBox}>
            <Text style={styles.notesLabel}>CANCELLATION REASON</Text>
            <Text style={styles.notesText}>
              {order.cancellation?.reason || String(order.cancellation?.reasonCode).replace(/_/g, ' ')}
            </Text>
          </View>
        ) : null}

        <View style={styles.metaAndTotalRow}>
          <View style={styles.metaRow}>
            {!!order.fulfillment?.type && (
              <View style={styles.metaChip}>
                <Text style={styles.metaChipText}>
                  {String(order.fulfillment.type).replace(/_/g, ' ')}
                </Text>
              </View>
            )}
            {!!order.payment?.mode && (
              <View style={styles.metaChip}>
                <Text style={styles.metaChipText}>
                  {order.payment.mode}
                  {order.payment.status ? ` · ${order.payment.status}` : ''}
                </Text>
              </View>
            )}
          </View>
          {(() => {
            const hasVendorTotal = typeof order.pricing?.vendorItemsTotal === 'number';
            const payout = hasVendorTotal
              ? order.pricing.vendorItemsTotal + (order.pricing?.packagingFeeTotal || 0)
              : (order.pricing?.grandTotal ?? 0);
            return (
              <View style={styles.totalPill}>
                <Text style={styles.totalPillLabel}>
                  {hasVendorTotal ? 'YOUR PAYOUT' : 'TOTAL'}
                </Text>
                <Text style={styles.totalPillText}>₹{payout}</Text>
              </View>
            );
          })()}
        </View>

        {(typeof order.pricing?.vendorItemsTotal === 'number' ||
          (order.pricing?.packagingFeeTotal ?? 0) > 0 ||
          (order.pricing?.taxTotal ?? 0) > 0) && (
          <Text style={styles.pricingBreakdownText}>
            {[
              typeof order.pricing?.grandTotal === 'number'
                ? `Customer Paid: ₹${order.pricing.grandTotal}`
                : null,
              (order.pricing?.packagingFeeTotal ?? 0) > 0
                ? `Packaging: ₹${order.pricing.packagingFeeTotal}`
                : null,
              (order.pricing?.taxTotal ?? 0) > 0 ? `Tax: ₹${order.pricing.taxTotal}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        )}

        {order.fulfillment?.type === 'DELIVERY' &&
          order.delivery?.assignmentStatus &&
          ['CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY', 'DISPATCHED', 'ON_THE_WAY'].includes(
            order.status,
          ) && (() => {
            const partner =
              order.delivery?.partnerId && typeof order.delivery.partnerId === 'object'
                ? order.delivery.partnerId
                : null;
            const assignStatus = String(order.delivery.assignmentStatus).toUpperCase();
            const assignLabel =
              assignStatus === 'ACCEPTED' || assignStatus === 'ASSIGNED'
                ? 'Rider Assigned'
                : assignStatus === 'SEARCHING' || assignStatus === 'BROADCASTING'
                ? 'Searching for Rider'
                : assignStatus === 'REJECTED'
                ? 'Reassigning Rider'
                : assignStatus;
            return (
              <View style={styles.dispatchStrip}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.dispatchLabel}>DELIVERY DISPATCH</Text>
                  <Text style={styles.dispatchValue}>
                    {assignLabel}
                    {partner?.name ? ` · ${partner.name}` : ''}
                  </Text>
                </View>
                {partner?.phone ? (
                  <TouchableOpacity
                    style={styles.callBtn}
                    onPress={() => handleCallCustomer(partner.phone)}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.callBtnText}>Call Rider</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            );
          })()}

        {Array.isArray(order.statusHistory) && order.statusHistory.length > 0 && (() => {
          const tKey = String(order._id || order.orderId);
          const isOpen = !!expandedTimelines[tKey];
          return (
            <View style={styles.timelineWrap}>
              <TouchableOpacity
                onPress={() => toggleTimeline(tKey)}
                style={styles.timelineToggle}
                activeOpacity={0.75}
              >
                <Text style={styles.timelineToggleText}>
                  Status Timeline ({order.statusHistory.length})
                </Text>
                <Text style={styles.timelineChevron}>{isOpen ? '▲' : '▼'}</Text>
              </TouchableOpacity>
              {isOpen && (
                <View style={styles.timelineList}>
                  {order.statusHistory.map((h: any, hi: number) => {
                    const getTs = (entry: any) => entry?.at || entry?.timestamp || entry?.createdAt;
                    const currTs = getTs(h);
                    const prevTs = hi > 0 ? getTs(order.statusHistory[hi - 1]) : undefined;
                    const stepElapsed = hi > 0 ? formatDurationBetween(prevTs, currTs) : '';
                    return (
                      <View key={hi} style={styles.timelineRow}>
                        <View style={styles.timelineDot} />
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <Text style={styles.timelineStatus}>
                              {String(h.status || '').replace(/_/g, ' ')}
                            </Text>
                            {!!stepElapsed && (
                              <View style={styles.timelineDeltaPill}>
                                <Text style={styles.timelineDeltaText}>+{stepElapsed}</Text>
                              </View>
                            )}
                          </View>
                          {!!currTs && (
                            <Text style={styles.timelineTime}>{formatDate(currTs)}</Text>
                          )}
                        </View>
                      </View>
                    );
                  })}
                  {order.statusHistory.length >= 2 && (() => {
                    const firstTs =
                      order.statusHistory[0]?.at ||
                      order.statusHistory[0]?.timestamp ||
                      order.statusHistory[0]?.createdAt;
                    const lastEntry = order.statusHistory[order.statusHistory.length - 1];
                    const lastTs = lastEntry?.at || lastEntry?.timestamp || lastEntry?.createdAt;
                    const totalElapsed = formatDurationBetween(firstTs, lastTs);
                    return totalElapsed ? (
                      <View style={styles.timelineTotalRow}>
                        <Text style={styles.timelineTotalLabel}>Total Elapsed</Text>
                        <Text style={styles.timelineTotalValue}>{totalElapsed}</Text>
                      </View>
                    ) : null;
                  })()}
                </View>
              )}
            </View>
          );
        })()}

        {(customerName || customerPhone || addressText) && (
          <View style={styles.customerCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.customerName} numberOfLines={1}>
                {customerName}
                {customerPhone ? ` · ${customerPhone}` : ''}
              </Text>
              {!!addressText && (
                <Text style={styles.addressInfo} numberOfLines={2}>
                  {addressText}
                </Text>
              )}
            </View>
            {!!customerPhone && (
              <TouchableOpacity
                style={styles.callBtn}
                onPress={() => handleCallCustomer(customerPhone)}
                activeOpacity={0.8}
              >
                <Text style={styles.callBtnText}>Call</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </>
    );
  };

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={view === 'active' ? activeRefreshing : historyRefreshing}
            onRefresh={() =>
              view === 'active' ? refreshActiveOrders() : fetchHistory(1, historyFilter, true)
            }
            tintColor={theme.colors.brandPrimary}
            colors={[theme.colors.brandPrimary]}
          />
        }
      >
        {/* Active | History Segmented Switch */}
        <View style={styles.segmentWrap}>
          <TouchableOpacity
            style={[styles.segmentBtn, view === 'active' && styles.segmentBtnActive]}
            onPress={() => setView('active')}
            activeOpacity={0.85}
          >
            <View style={styles.segmentInner}>
              <Text style={[styles.segmentText, view === 'active' && styles.segmentTextActive]}>
                Active Orders
              </Text>
              <View
                style={[
                  styles.segmentCount,
                  view === 'active' ? styles.segmentCountActive : styles.segmentCountInactive,
                ]}
              >
                <Text
                  style={[
                    styles.segmentCountText,
                    view === 'active' && { color: '#FFFFFF' },
                  ]}
                >
                  {activeOrders.length}
                </Text>
              </View>
            </View>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.segmentBtn, view === 'history' && styles.segmentBtnActive]}
            onPress={() => setView('history')}
            activeOpacity={0.85}
          >
            <Text style={[styles.segmentText, view === 'history' && styles.segmentTextActive]}>
              Order History
            </Text>
          </TouchableOpacity>
        </View>

        {view === 'history' ? (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterChipsRow}
            >
              {HISTORY_FILTERS.map(f => {
                const active = historyFilter === f.key;
                return (
                  <TouchableOpacity
                    key={f.key}
                    style={[styles.filterChip, active && styles.filterChipActive]}
                    onPress={() => setHistoryFilter(f.key)}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                      {f.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {historyLoading && historyOrders.length === 0 ? (
              <View style={styles.emptyCard}>
                <ActivityIndicator size="large" color={theme.colors.brandPrimary} />
                <Text style={[styles.emptyDesc, { marginTop: 12 }]}>Loading order history...</Text>
              </View>
            ) : historyOrders.length === 0 ? (
              <View style={styles.emptyCard}>
                <View style={styles.emptyIconCircle}>
                  <Text style={styles.emptyIconEmoji}>🧾</Text>
                </View>
                <Text style={styles.emptyTitle}>No Past Orders</Text>
                <Text style={styles.emptyDesc}>
                  Completed and cancelled orders will appear here.
                </Text>
              </View>
            ) : (
              <>
                {historyOrders.map((order: any) => (
                  <View key={order._id || order.orderId} style={styles.orderCard}>
                    <View style={styles.orderHead}>
                      <View style={styles.orderHeadLeft}>
                        <Text
                          style={styles.orderId}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.85}
                        >
                          {order.orderId}
                        </Text>
                        {!!order.createdAt && (
                          <Text style={styles.historyDate}>{formatDate(order.createdAt)}</Text>
                        )}
                      </View>
                      <View style={[styles.statusBadge, statusStyle(order.status).bg]}>
                        <Text style={[styles.statusBadgeText, statusStyle(order.status).text]}>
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
                      <ActivityIndicator size="small" color={theme.colors.brandPrimary} />
                    ) : (
                      <Text style={styles.loadMoreText}>Load More Orders</Text>
                    )}
                  </TouchableOpacity>
                )}
              </>
            )}
          </>
        ) : (
          <>
            {/* Dark Kitchen Summary Card */}
            <View style={styles.summaryBanner}>
              <View style={styles.summaryTopRow}>
                <View>
                  <Text style={styles.summaryMicro}>LIVE KITCHEN QUEUE</Text>
                  <Text style={styles.summaryHeadline}>
                    {activeOrders.length} Active {activeOrders.length === 1 ? 'Order' : 'Orders'}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.refreshPill}
                  onPress={refreshActiveOrders}
                  disabled={activeRefreshing}
                  activeOpacity={0.8}
                >
                  {activeRefreshing ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.refreshPillText}>Refresh</Text>
                  )}
                </TouchableOpacity>
              </View>

              <View style={styles.summaryStatsGrid}>
                <View style={styles.summaryStatTile}>
                  <Text style={[styles.summaryStatNum, { color: '#FB7185' }]}>
                    {stageCounts.PLACED}
                  </Text>
                  <Text style={styles.summaryStatLabel} numberOfLines={1}>New</Text>
                </View>
                <View style={styles.summaryStatTile}>
                  <Text style={styles.summaryStatNum}>{stageCounts.CONFIRMED}</Text>
                  <Text style={styles.summaryStatLabel} numberOfLines={1}>Confirmed</Text>
                </View>
                <View style={styles.summaryStatTile}>
                  <Text style={styles.summaryStatNum}>{stageCounts.PREPARING}</Text>
                  <Text style={styles.summaryStatLabel} numberOfLines={1}>Preparing</Text>
                </View>
                <View style={styles.summaryStatTileWide}>
                  <Text style={[styles.summaryStatNum, { color: '#4ADE80' }]}>
                    {stageCounts.READY_FOR_PICKUP}
                  </Text>
                  <Text style={styles.summaryStatLabel} numberOfLines={1}>Ready</Text>
                </View>
                <View style={styles.summaryStatTileWide}>
                  <Text style={[styles.summaryStatNum, { color: '#60A5FA' }]}>
                    {stageCounts.OUT_FOR_DELIVERY}
                  </Text>
                  <Text style={styles.summaryStatLabel} numberOfLines={1}>In Transit</Text>
                </View>
              </View>
            </View>

            {/* Search Bar */}
            {activeOrders.length > 0 && (
              <View style={styles.searchBox}>
                <SearchIcon size={17} color={theme.colors.ink500} />
                <TextInput
                  style={styles.searchInput}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  placeholder="Search order ID, customer, or item..."
                  placeholderTextColor={theme.colors.ink400}
                  autoCorrect={false}
                />
                {searchQuery.length > 0 && (
                  <TouchableOpacity onPress={() => setSearchQuery('')}>
                    <Text style={styles.clearSearchText}>✕</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

            {/* Stage Filter Pills */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterChipsRow}
            >
              {ACTIVE_FILTERS.map(f => {
                const active = activeFilter === f.key;
                const count =
                  f.key === 'ALL'
                    ? activeOrders.length
                    : stageCounts[f.key as keyof typeof stageCounts];
                return (
                  <TouchableOpacity
                    key={f.key}
                    style={[styles.filterChip, active && styles.filterChipActive]}
                    onPress={() => setActiveFilter(f.key)}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                      {f.label} ({count})
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {filteredActiveOrders.length === 0 ? (
              <View style={styles.emptyCard}>
                <View style={styles.emptyIconCircle}>
                  <Text style={styles.emptyIconEmoji}>🍳</Text>
                </View>
                <Text style={styles.emptyTitle}>
                  {activeOrders.length === 0 ? 'No Active Orders' : 'No Matching Orders'}
                </Text>
                <Text style={styles.emptyDesc}>
                  {activeOrders.length === 0
                    ? 'New orders will appear here automatically. Pull down to refresh.'
                    : 'Try clearing your search or switching the stage filter.'}
                </Text>
              </View>
            ) : (
              filteredActiveOrders.map((order: any) => {
                const st = statusStyle(order.status);
                return (
                  <View key={order.orderId} style={styles.orderCard}>
                    <View style={styles.orderHead}>
                      <View style={styles.orderHeadLeft}>
                        <Text
                          style={styles.orderId}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.85}
                        >
                          {order.orderId}
                        </Text>
                        {!!order.createdAt && (
                          <Text style={styles.historyDate}>{formatDate(order.createdAt)}</Text>
                        )}
                      </View>
                      <View style={[styles.statusBadge, st.bg]}>
                        <Text style={[styles.statusBadgeText, st.text]}>
                          {String(order.status || '').replace(/_/g, ' ')}
                        </Text>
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
                              styles.acceptBtn,
                              isOrderBusy(order.orderId) &&
                                !isActionLoading(order.orderId, 'accept') && { opacity: 0.5 },
                            ]}
                            onPress={() => handleOrderAction(order.orderId, 'accept')}
                            disabled={isAnyLoading}
                            activeOpacity={0.82}
                          >
                            {isActionLoading(order.orderId, 'accept') ? (
                              <ActivityIndicator size="small" color="#FFFFFF" />
                            ) : (
                              <Text style={styles.acceptBtnText}>Accept Order</Text>
                            )}
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={[
                              styles.rejectBtn,
                              isOrderBusy(order.orderId) &&
                                !isActionLoading(order.orderId, 'reject') && { opacity: 0.5 },
                            ]}
                            onPress={() => {
                              setRejectReason(REJECT_REASON_TEMPLATES[0]);
                              setRejectTarget(order.orderId);
                            }}
                            disabled={isAnyLoading}
                            activeOpacity={0.82}
                          >
                            {isActionLoading(order.orderId, 'reject') ? (
                              <ActivityIndicator size="small" color={theme.colors.brandPrimary} />
                            ) : (
                              <Text style={styles.rejectBtnText}>Reject</Text>
                            )}
                          </TouchableOpacity>
                        </>
                      )}

                      {order.status === 'CONFIRMED' && (
                        <TouchableOpacity
                          style={[
                            styles.darkActionBtn,
                            isOrderBusy(order.orderId) &&
                              !isActionLoading(order.orderId, 'preparing') && { opacity: 0.5 },
                          ]}
                          onPress={() => handleOrderAction(order.orderId, 'preparing')}
                          disabled={isAnyLoading}
                          activeOpacity={0.82}
                        >
                          {isActionLoading(order.orderId, 'preparing') ? (
                            <ActivityIndicator size="small" color="#FFFFFF" />
                          ) : (
                            <Text style={styles.darkActionBtnText}>Start Preparing</Text>
                          )}
                        </TouchableOpacity>
                      )}

                      {order.status === 'PREPARING' && (
                        <TouchableOpacity
                          style={[
                            styles.primaryActionBtn,
                            isOrderBusy(order.orderId) &&
                              !isActionLoading(order.orderId, 'ready') && { opacity: 0.5 },
                          ]}
                          onPress={() => handleOrderAction(order.orderId, 'ready')}
                          disabled={isAnyLoading}
                          activeOpacity={0.82}
                        >
                          {isActionLoading(order.orderId, 'ready') ? (
                            <ActivityIndicator size="small" color="#FFFFFF" />
                          ) : (
                            <Text style={styles.primaryActionBtnText}>Mark Ready for Pickup</Text>
                          )}
                        </TouchableOpacity>
                      )}

                      {order.status === 'READY_FOR_PICKUP' && (
                        <View style={styles.readyBanner}>
                          <Text style={styles.readyBannerText}>
                            Ready for {order.fulfillment?.type === 'DELIVERY' ? 'Rider Pickup' : 'Customer Pickup'}
                          </Text>
                        </View>
                      )}

                      {IN_TRANSIT_STATUSES.has(order.status) && (
                        <View style={styles.transitBanner}>
                          <Text style={styles.transitBannerText}>
                            Out for Delivery — Rider En Route to Customer
                          </Text>
                        </View>
                      )}
                    </View>
                  </View>
                );
              })
            )}
          </>
        )}

        <View style={{ height: 24 }} />
      </ScrollView>

      <Modal
        visible={rejectTarget !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setRejectTarget(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.rejectModalCard}>
            <Text style={styles.rejectModalTitle}>Reject Order {rejectTarget || ''}</Text>
            <Text style={styles.rejectModalSub}>
              Select a reason or type a custom message for the customer:
            </Text>

            <View style={styles.templateWrap}>
              {REJECT_REASON_TEMPLATES.map(tpl => {
                const active = rejectReason.trim() === tpl;
                return (
                  <TouchableOpacity
                    key={tpl}
                    style={[styles.templateChip, active && styles.templateChipActive]}
                    onPress={() => setRejectReason(tpl)}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.templateChipText, active && styles.templateChipTextActive]}>
                      {tpl}
                    </Text>
                  </TouchableOpacity>
                );
              })}
              <TouchableOpacity
                style={[
                  styles.templateChip,
                  !REJECT_REASON_TEMPLATES.includes(rejectReason.trim()) && styles.templateChipActive,
                ]}
                onPress={() => setRejectReason('')}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.templateChipText,
                    !REJECT_REASON_TEMPLATES.includes(rejectReason.trim()) &&
                      styles.templateChipTextActive,
                  ]}
                >
                  Other reason
                </Text>
              </TouchableOpacity>
            </View>

            <TextInput
              style={styles.rejectReasonInput}
              value={rejectReason}
              onChangeText={setRejectReason}
              placeholder="Enter reason for customer..."
              placeholderTextColor={theme.colors.ink400}
              maxLength={200}
              multiline
            />

            <View style={styles.rejectModalActions}>
              <TouchableOpacity
                style={styles.keepOrderBtn}
                onPress={() => setRejectTarget(null)}
                activeOpacity={0.8}
              >
                <Text style={styles.keepOrderBtnText}>Keep Order</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.confirmRejectBtn,
                  !rejectReason.trim() && { opacity: 0.45 },
                ]}
                disabled={!rejectReason.trim()}
                onPress={() => {
                  const targetId = rejectTarget;
                  const reasonText = rejectReason.trim();
                  setRejectTarget(null);
                  if (targetId && reasonText) {
                    handleOrderAction(targetId, 'reject', {
                      reason: reasonText,
                      reasonCode: 'RESTAURANT_REJECTED',
                    });
                  }
                }}
                activeOpacity={0.85}
              >
                <Text style={styles.confirmRejectBtnText}>Reject Order</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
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
  const accent = isHot ? theme.colors.brandPrimary : isMed ? '#D97706' : theme.colors.dark;
  const bgColor = isHot ? theme.colors.brandPrimarySoft : isMed ? '#FFFBEB' : '#F4F4F5';
  const borderColor = isHot ? theme.colors.brandRedBorder : isMed ? '#FDE68A' : theme.colors.line;

  return (
    <View style={[styles.timerBox, { backgroundColor: bgColor, borderColor }]}>
      <Text style={[styles.timerLabel, { color: accent }]}>PREPARING FOR</Text>
      <View style={styles.timerDigitsRow}>
        {elapsed.h > 0 && (
          <>
            <View style={[styles.timerPill, { backgroundColor: accent }]}>
              <Text style={styles.timerDigit}>{pad(elapsed.h)}</Text>
            </View>
            <Text style={[styles.timerColon, { color: accent }]}>:</Text>
          </>
        )}
        <View style={[styles.timerPill, { backgroundColor: accent }]}>
          <Text style={styles.timerDigit}>{pad(elapsed.m)}</Text>
        </View>
        <Text style={[styles.timerColon, { color: accent }]}>:</Text>
        <View style={[styles.timerPill, { backgroundColor: accent }]}>
          <Text style={styles.timerDigit}>{pad(elapsed.s)}</Text>
        </View>
      </View>
      <Text style={[styles.timerHint, { color: accent }]}>
        {isHot ? 'Running Long — Prioritize' : isMed ? 'Taking a while...' : 'On Track'}
      </Text>
    </View>
  );
}

function statusStyle(status: string) {
  const m: Record<string, { bg: { backgroundColor: string }; text: { color: string } }> = {
    PLACED: {
      bg: { backgroundColor: theme.colors.brandPrimarySoft },
      text: { color: theme.colors.brandPrimary },
    },
    CONFIRMED: {
      bg: { backgroundColor: '#EFF6FF' },
      text: { color: '#1D4ED8' },
    },
    PREPARING: {
      bg: { backgroundColor: '#FFFBEB' },
      text: { color: '#B45309' },
    },
    READY_FOR_PICKUP: {
      bg: { backgroundColor: '#ECFDF5' },
      text: { color: '#15803D' },
    },
    OUT_FOR_DELIVERY: {
      bg: { backgroundColor: '#EFF6FF' },
      text: { color: '#1D4ED8' },
    },
    DISPATCHED: {
      bg: { backgroundColor: '#EFF6FF' },
      text: { color: '#1D4ED8' },
    },
    ON_THE_WAY: {
      bg: { backgroundColor: '#EFF6FF' },
      text: { color: '#1D4ED8' },
    },
    DELIVERED: {
      bg: { backgroundColor: '#ECFDF5' },
      text: { color: '#15803D' },
    },
    COMPLETED: {
      bg: { backgroundColor: '#ECFDF5' },
      text: { color: '#15803D' },
    },
    CANCELLED: {
      bg: { backgroundColor: theme.colors.brandPrimarySoft },
      text: { color: theme.colors.brandPrimary },
    },
    REJECTED: {
      bg: { backgroundColor: theme.colors.brandPrimarySoft },
      text: { color: theme.colors.brandPrimary },
    },
  };
  return (
    m[status] || {
      bg: { backgroundColor: theme.colors.lineLight },
      text: { color: theme.colors.ink900 },
    }
  );
}

// ─── Styles ────────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.brandCanvasDark },
  scroll: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 32 },

  segmentWrap: {
    flexDirection: 'row',
    backgroundColor: theme.colors.lineLight,
    borderRadius: 14,
    padding: 4,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: theme.colors.line,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBtnActive: {
    backgroundColor: theme.colors.white,
    ...theme.shadow.card,
  },
  segmentInner: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  segmentText: { color: theme.colors.ink500, fontSize: 13, fontWeight: '700' },
  segmentTextActive: { color: theme.colors.ink900, fontWeight: '900' },
  segmentCount: {
    minWidth: 22,
    height: 20,
    borderRadius: 999,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentCountActive: { backgroundColor: theme.colors.brandPrimary },
  segmentCountInactive: { backgroundColor: theme.colors.line },
  segmentCountText: { fontSize: 11, fontWeight: '900', color: theme.colors.ink500 },

  summaryBanner: {
    backgroundColor: theme.colors.dark,
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: 'rgba(225,29,72,0.35)',
  },
  summaryTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  summaryMicro: {
    color: '#FB7185',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  summaryHeadline: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
    marginTop: 2,
  },
  refreshPill: {
    backgroundColor: theme.colors.darkElevated,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  refreshPillText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  summaryStatsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  summaryStatTile: {
    width: '31.5%',
    flexGrow: 1,
    alignItems: 'center',
    backgroundColor: theme.colors.darkElevated,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 6,
  },
  summaryStatTileWide: {
    width: '48%',
    flexGrow: 1,
    alignItems: 'center',
    backgroundColor: theme.colors.darkElevated,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 6,
  },
  summaryStatNum: { color: '#FFFFFF', fontSize: 17, fontWeight: '900' },
  summaryStatLabel: { color: theme.colors.ink400, fontSize: 11, fontWeight: '700', marginTop: 2 },

  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.colors.line,
    paddingHorizontal: 12,
    height: 44,
    gap: 8,
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: '500',
    color: theme.colors.ink900,
    paddingVertical: 0,
  },
  clearSearchText: { color: theme.colors.ink500, fontSize: 13, fontWeight: '800', padding: 4 },

  filterChipsRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.line,
  },
  filterChipActive: {
    backgroundColor: theme.colors.brandPrimary,
    borderColor: theme.colors.brandPrimary,
  },
  filterChipText: { color: theme.colors.ink500, fontSize: 12, fontWeight: '700' },
  filterChipTextActive: { color: '#FFFFFF', fontWeight: '800' },

  emptyCard: {
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    padding: 36,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    ...theme.shadow.card,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  emptyIconEmoji: { fontSize: 24 },
  emptyTitle: { color: theme.colors.ink900, fontSize: 18, fontWeight: '900', marginBottom: 6 },
  emptyDesc: { color: theme.colors.ink500, fontSize: 13, textAlign: 'center', lineHeight: 19 },

  orderCard: {
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    ...theme.shadow.card,
  },
  orderHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  orderHeadLeft: { flex: 1, marginRight: 8 },
  orderId: { color: theme.colors.ink900, fontSize: 14.5, fontWeight: '900' },
  historyDate: { color: theme.colors.ink500, fontSize: 11, fontWeight: '600', marginTop: 2 },
  statusBadge: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 8, flexShrink: 0 },
  statusBadgeText: { fontSize: 10.5, fontWeight: '900', letterSpacing: 0.4 },

  itemsBox: {
    backgroundColor: theme.colors.brandCanvasDark,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
  },
  orderItemBlock: { paddingVertical: 7 },
  orderItemDivider: { borderTopWidth: 1, borderTopColor: theme.colors.lineLight },
  orderItemRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  orderItemQty: { fontSize: 13.5, fontWeight: '900', color: theme.colors.brandPrimary, minWidth: 24 },
  orderItem: { color: theme.colors.ink900, fontSize: 13.5, fontWeight: '700' },
  orderItemPrice: { color: theme.colors.ink900, fontSize: 13, fontWeight: '800' },
  customerSubPrice: { color: theme.colors.ink400, fontSize: 10, fontWeight: '600' },
  addonsList: { marginTop: 3, gap: 2 },
  addonText: { color: theme.colors.ink500, fontSize: 11.5, fontWeight: '600' },
  freebieText: { color: '#15803D', fontSize: 11.5, fontWeight: '800', marginTop: 3 },
  comboText: { color: theme.colors.ink500, fontSize: 11.5, fontWeight: '600', marginTop: 3 },
  nestedPromoList: { marginTop: 4, gap: 2, paddingLeft: 2 },
  comboChildText: { color: theme.colors.ink500, fontSize: 12, fontWeight: '600' },

  notesBox: {
    marginTop: 10,
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  notesLabel: {
    color: theme.colors.brandPrimary,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  notesText: { color: theme.colors.ink900, fontSize: 12.5, fontWeight: '600' },

  metaAndTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    marginTop: 12,
    gap: 8,
  },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, flex: 1 },
  metaChip: {
    backgroundColor: theme.colors.lineLight,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
  },
  metaChipText: { color: theme.colors.ink500, fontSize: 10.5, fontWeight: '800' },
  totalPill: {
    backgroundColor: theme.colors.dark,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    alignItems: 'flex-end',
  },
  totalPillLabel: { color: '#FB7185', fontSize: 8.5, fontWeight: '900', letterSpacing: 0.5 },
  totalPillText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  pricingBreakdownText: {
    color: theme.colors.ink500,
    fontSize: 11,
    fontWeight: '600',
    marginTop: 6,
  },
  dispatchStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 10,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  dispatchLabel: { color: '#1D4ED8', fontSize: 9, fontWeight: '900', letterSpacing: 0.6 },
  dispatchValue: { color: theme.colors.ink900, fontSize: 12, fontWeight: '700', marginTop: 1 },
  timelineWrap: {
    marginTop: 10,
    backgroundColor: theme.colors.brandCanvasDark,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  timelineToggle: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  timelineToggleText: { color: theme.colors.ink500, fontSize: 11.5, fontWeight: '800' },
  timelineChevron: { color: theme.colors.ink400, fontSize: 10, fontWeight: '800' },
  timelineList: { marginTop: 8, gap: 8 },
  timelineRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  timelineDot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: theme.colors.brandPrimary, marginTop: 4 },
  timelineStatus: { color: theme.colors.ink900, fontSize: 11.5, fontWeight: '800' },
  timelineDeltaPill: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
  },
  timelineDeltaText: { color: theme.colors.brandPrimary, fontSize: 10, fontWeight: '800' },
  timelineTime: { color: theme.colors.ink500, fontSize: 10.5, fontWeight: '600', marginTop: 1 },
  timelineTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: theme.colors.lineLight,
    paddingTop: 6,
    marginTop: 2,
  },
  timelineTotalLabel: { color: theme.colors.ink500, fontSize: 11, fontWeight: '700' },
  timelineTotalValue: { color: theme.colors.ink900, fontSize: 11.5, fontWeight: '900' },

  customerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: theme.colors.lineLight,
  },
  customerName: { color: theme.colors.ink900, fontSize: 12.5, fontWeight: '700' },
  addressInfo: { color: theme.colors.ink500, fontSize: 11.5, fontWeight: '500', marginTop: 2 },
  callBtn: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  callBtnText: { color: theme.colors.brandPrimary, fontSize: 11.5, fontWeight: '800' },

  orderBtns: { flexDirection: 'row', gap: 10, marginTop: 12 },
  acceptBtn: {
    flex: 1.5,
    backgroundColor: '#16A34A',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  acceptBtnText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '900' },
  rejectBtn: {
    flex: 1,
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rejectBtnText: { color: theme.colors.brandPrimary, fontSize: 13.5, fontWeight: '800' },
  darkActionBtn: {
    flex: 1,
    backgroundColor: theme.colors.dark,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  darkActionBtnText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '900' },
  primaryActionBtn: {
    flex: 1,
    backgroundColor: theme.colors.brandPrimary,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryActionBtnText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '900' },
  readyBanner: {
    flex: 1,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  readyBannerText: { color: '#15803D', fontSize: 12.5, fontWeight: '800' },
  transitBanner: {
    flex: 1,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  transitBannerText: { color: '#1D4ED8', fontSize: 12.5, fontWeight: '800' },

  loadMoreBtn: {
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.line,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 6,
  },
  loadMoreText: { color: theme.colors.ink900, fontSize: 13, fontWeight: '800' },

  timerBox: {
    borderRadius: 14,
    padding: 12,
    marginTop: 12,
    alignItems: 'center',
    borderWidth: 1,
  },
  timerLabel: { fontSize: 9.5, fontWeight: '900', letterSpacing: 1.2, marginBottom: 6 },
  timerDigitsRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  timerPill: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5 },
  timerDigit: { color: '#FFFFFF', fontSize: 24, fontWeight: '900', letterSpacing: 1 },
  timerColon: { fontSize: 20, fontWeight: '900' },
  timerHint: { fontSize: 10.5, fontWeight: '800', marginTop: 6 },

  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(24,24,27,0.62)',
    justifyContent: 'center',
    padding: 20,
  },
  rejectModalCard: {
    backgroundColor: theme.colors.white,
    borderRadius: 20,
    padding: 18,
    ...theme.shadow.heavy,
  },
  rejectModalTitle: { fontSize: 17, fontWeight: '900', color: theme.colors.ink900 },
  rejectModalSub: { fontSize: 12.5, color: theme.colors.ink500, marginTop: 4, marginBottom: 12 },
  templateWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  templateChip: {
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.line,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  templateChipActive: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderColor: theme.colors.brandPrimary,
  },
  templateChipText: { fontSize: 12, fontWeight: '700', color: theme.colors.ink500 },
  templateChipTextActive: { color: theme.colors.brandPrimary, fontWeight: '800' },
  rejectReasonInput: {
    backgroundColor: theme.colors.brandCanvasDark,
    borderWidth: 1,
    borderColor: theme.colors.line,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
    color: theme.colors.ink900,
    minHeight: 72,
    textAlignVertical: 'top',
  },
  rejectModalActions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  keepOrderBtn: {
    flex: 1,
    backgroundColor: theme.colors.lineLight,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  keepOrderBtnText: { color: theme.colors.ink900, fontSize: 13.5, fontWeight: '800' },
  confirmRejectBtn: {
    flex: 1.2,
    backgroundColor: theme.colors.brandPrimary,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  confirmRejectBtnText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '900' },
});
