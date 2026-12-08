import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '../../theme/tokens';

type Tab = 'history' | 'reviews';
type HistoryFilter = 'ALL' | 'DELIVERED' | 'CANCELLED';
type ReviewFilter = 'ALL' | '5' | '4' | 'LOW';

type Props = {
  visible: boolean;
  onClose: () => void;
  apiFetch: (path: string, opts?: any) => Promise<any>;
  restaurantId: string | null;
  initialTab?: Tab;
};

const HISTORY_FILTERS: { key: HistoryFilter; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'DELIVERED', label: 'Delivered' },
  { key: 'CANCELLED', label: 'Cancelled' },
];

const REVIEW_FILTERS: { key: ReviewFilter; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: '5', label: '5 ★' },
  { key: '4', label: '4 ★' },
  { key: 'LOW', label: '3 ★ & below' },
];

function groupOrderItems(rawItems: any[] = []) {
  const groups: Array<{ parent: any; comboChildren: any[]; freebieChildren: any[] }> = [];
  for (const it of rawItems) {
    const nameStr = String(it?.name || '');
    const isComboChild = nameStr.startsWith('Combo Included:');
    const isFreebieChild = nameStr.startsWith('FREE:');
    const isPromo =
      Boolean(it?.isPromoStored) || ((isComboChild || isFreebieChild) && (it?.itemTotal ?? 0) === 0);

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
}

export function RestaurantHistoryReviewsModal({
  visible,
  onClose,
  apiFetch,
  restaurantId,
  initialTab = 'history',
}: Props) {
  const [activeTab, setActiveTab] = useState<Tab>(initialTab);
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('ALL');
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>('ALL');

  const [orders, setOrders] = useState<any[]>([]);
  const [reviews, setReviews] = useState<any[]>([]);
  const [ordersPage, setOrdersPage] = useState(1);
  const [reviewsPage, setReviewsPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [ordersHasMore, setOrdersHasMore] = useState(true);
  const [reviewsHasMore, setReviewsHasMore] = useState(true);

  useEffect(() => {
    if (visible) {
      setActiveTab(initialTab);
    }
  }, [visible, initialTab]);

  const fetchOrders = useCallback(
    async (page: number, status: HistoryFilter = historyFilter, isRefresh = false) => {
      if (!restaurantId) return;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        const json = await apiFetch(
          `/api/orders/restaurant/history?page=${page}&limit=50&status=${status}`,
        );
        const list = json.orders || [];
        if (page === 1) {
          setOrders(list);
        } else {
          setOrders(prev => [...prev, ...list]);
        }
        setOrdersPage(page);
        const totalPages = json.totalPages || json.pagination?.totalPages || 1;
        setOrdersHasMore(json.pagination?.hasMore ?? page < totalPages);
      } catch (err: any) {
        console.error(err);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [apiFetch, historyFilter, restaurantId],
  );

  const fetchReviews = useCallback(
    async (page: number, isRefresh = false) => {
      if (!restaurantId) return;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        const json = await apiFetch(`/api/reviews/${restaurantId}?page=${page}&limit=50`);
        const list = json.reviews || [];
        if (page === 1) {
          setReviews(list);
        } else {
          setReviews(prev => [...prev, ...list]);
        }
        setReviewsPage(page);
        const totalPages = json.totalPages || json.pagination?.totalPages || 1;
        setReviewsHasMore(json.pagination?.hasMore ?? page < totalPages);
      } catch (err: any) {
        console.error(err);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [apiFetch, restaurantId],
  );

  useEffect(() => {
    if (!visible || !restaurantId) return;
    if (activeTab === 'history') {
      fetchOrders(1, historyFilter);
    } else if (activeTab === 'reviews') {
      fetchReviews(1);
    }
  }, [visible, activeTab, restaurantId, historyFilter, fetchOrders, fetchReviews]);

  const handleRefresh = () => {
    if (activeTab === 'history') {
      fetchOrders(1, historyFilter, true);
    } else {
      fetchReviews(1, true);
    }
  };

  const handleShowMore = () => {
    if (loading) return;
    if (activeTab === 'history' && ordersHasMore) {
      fetchOrders(ordersPage + 1, historyFilter);
    } else if (activeTab === 'reviews' && reviewsHasMore) {
      fetchReviews(reviewsPage + 1);
    }
  };

  const reviewStats = useMemo(() => {
    const counts: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    let sum = 0;
    for (const r of reviews) {
      const rating = Math.min(5, Math.max(1, Math.round(Number(r.rating) || 0)));
      counts[rating] = (counts[rating] || 0) + 1;
      sum += Number(r.rating) || 0;
    }
    const total = reviews.length;
    const avg = total > 0 ? (sum / total).toFixed(1) : '0.0';
    return { counts, total, avg };
  }, [reviews]);

  const filteredReviews = useMemo(() => {
    if (reviewFilter === 'ALL') return reviews;
    if (reviewFilter === '5') return reviews.filter(r => Math.round(Number(r.rating) || 0) === 5);
    if (reviewFilter === '4') return reviews.filter(r => Math.round(Number(r.rating) || 0) === 4);
    return reviews.filter(r => Math.round(Number(r.rating) || 0) <= 3);
  }, [reviews, reviewFilter]);

  const formatDate = (ds?: string) => {
    if (!ds) return '';
    const d = new Date(ds);
    if (Number.isNaN(d.getTime())) return '';
    return `${d.toLocaleDateString()} · ${d.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  };

  const renderOrder = ({ item }: { item: any }) => {
    const upperStatus = String(item.status || '').toUpperCase();
    const isDelivered = upperStatus === 'DELIVERED' || upperStatus === 'COMPLETED';
    const isCancelled = upperStatus === 'CANCELLED' || upperStatus === 'REJECTED';
    const hasVendorTotal = typeof item.pricing?.vendorItemsTotal === 'number';
    const payout = hasVendorTotal
      ? item.pricing.vendorItemsTotal + (item.pricing?.packagingFeeTotal || 0)
      : (item.pricing?.grandTotal ?? 0);

    return (
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.cardHeaderLeft}>
            <Text
              style={styles.orderId}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              {item.orderId || `#${String(item._id || '').slice(-6).toUpperCase()}`}
            </Text>
            {!!item.createdAt && <Text style={styles.date}>{formatDate(item.createdAt)}</Text>}
          </View>
          <View
            style={[
              styles.statusBadge,
              isDelivered
                ? styles.badgeGreen
                : isCancelled
                ? styles.badgeRed
                : styles.badgeNeutral,
            ]}
          >
            <Text
              style={[
                styles.statusText,
                isDelivered
                  ? styles.badgeGreenText
                  : isCancelled
                  ? styles.badgeRedText
                  : styles.badgeNeutralText,
              ]}
            >
              {upperStatus.replace(/_/g, ' ')}
            </Text>
          </View>
        </View>

        <Text style={styles.customerName}>
          {item.customer?.userId?.name || item.customer?.name || 'Guest'}
          {item.fulfillment?.type ? ` · ${String(item.fulfillment.type).replace(/_/g, ' ')}` : ''}
        </Text>

        {Array.isArray(item.items) && item.items.length > 0 && (
          <View style={styles.itemsBox}>
            {groupOrderItems(item.items).map(({ parent: it, comboChildren, freebieChildren }, idx) => (
              <View key={idx} style={[styles.itemBlock, idx > 0 && styles.itemBlockDivider]}>
                <View style={styles.itemRow}>
                  <Text style={styles.itemQty}>{it.quantity}×</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemName}>
                      {it.name}
                      {it.variantName ? ` (${it.variantName})` : ''}
                    </Text>
                    {Array.isArray(it.addons) && it.addons.length > 0 && (
                      <Text style={styles.itemSub}>
                        + {it.addons.map((a: any) => a.name).join(', ')}
                      </Text>
                    )}
                    {freebieChildren.map((fc: any, fi: number) => (
                      <Text key={fi} style={styles.freebieLine}>
                        🎁 Free {fc.quantity && fc.quantity > 1 ? `${fc.quantity}× ` : ''}
                        {fc.cleanName}
                      </Text>
                    ))}
                    {comboChildren.map((cc: any, ci: number) => (
                      <Text key={ci} style={styles.comboLine}>
                        ↳ {cc.quantity && cc.quantity > 1 ? `${cc.quantity}× ` : ''}
                        {cc.cleanName}
                      </Text>
                    ))}
                  </View>
                </View>
              </View>
            ))}
          </View>
        )}

        {(item.cancellation?.reason || item.cancellation?.reasonCode) && (
          <View style={styles.cancelBox}>
            <Text style={styles.cancelLabel}>CANCELLATION REASON</Text>
            <Text style={styles.cancelText}>
              {item.cancellation?.reason ||
                String(item.cancellation?.reasonCode || '').replace(/_/g, ' ')}
            </Text>
          </View>
        )}

        <View style={styles.orderFooter}>
          <View>
            {hasVendorTotal && typeof item.pricing?.grandTotal === 'number' && (
              <Text style={styles.customerPaid}>
                Customer Paid: ₹{item.pricing.grandTotal.toFixed(0)}
              </Text>
            )}
            {!!item.payment?.mode && (
              <Text style={styles.paymentMeta}>
                {item.payment.mode}
                {item.payment.status ? ` · ${item.payment.status}` : ''}
              </Text>
            )}
          </View>
          <View style={styles.payoutPill}>
            <Text style={styles.payoutLabel}>{hasVendorTotal ? 'YOUR PAYOUT' : 'TOTAL'}</Text>
            <Text style={styles.payoutAmount}>₹{Number(payout || 0).toFixed(0)}</Text>
          </View>
        </View>
      </View>
    );
  };

  const renderReview = ({ item }: { item: any }) => {
    const reviewerName =
      item.userId?.name || item.user?.name || item.customerName || 'Verified Customer';
    const initial = reviewerName.trim()[0]?.toUpperCase() || 'C';
    const ratingVal = Number(item.rating || 0).toFixed(1);

    return (
      <View style={styles.card}>
        <View style={styles.reviewTop}>
          <View style={styles.avatarCircle}>
            <Text style={styles.avatarInitial}>{initial}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.reviewerName} numberOfLines={1}>
              {reviewerName}
            </Text>
            {!!item.createdAt && <Text style={styles.date}>{formatDate(item.createdAt)}</Text>}
          </View>
          <View style={styles.ratingBadge}>
            <Text style={styles.ratingBadgeText}>★ {ratingVal}</Text>
          </View>
        </View>
        {!!item.comment && <Text style={styles.reviewComment}>“{item.comment}”</Text>}
      </View>
    );
  };

  const renderListHeader = () => {
    if (activeTab === 'history') {
      return (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {HISTORY_FILTERS.map(f => {
            const active = historyFilter === f.key;
            return (
              <TouchableOpacity
                key={f.key}
                style={[styles.filterPill, active && styles.filterPillActive]}
                onPress={() => setHistoryFilter(f.key)}
                activeOpacity={0.8}
              >
                <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>
                  {f.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      );
    }

    return (
      <View>
        {reviews.length > 0 && (
          <View style={styles.ratingHero}>
            <View style={styles.ratingHeroLeft}>
              <Text style={styles.ratingHeroScore}>★ {reviewStats.avg}</Text>
              <Text style={styles.ratingHeroCount}>
                {reviewStats.total} {reviewStats.total === 1 ? 'Review' : 'Reviews'}
              </Text>
            </View>
            <View style={styles.ratingHeroBars}>
              {[5, 4, 3, 2, 1].map(star => {
                const count = reviewStats.counts[star] || 0;
                const pct = reviewStats.total > 0 ? Math.round((count / reviewStats.total) * 100) : 0;
                return (
                  <View key={star} style={styles.barRow}>
                    <Text style={styles.barStar}>{star}★</Text>
                    <View style={styles.barTrack}>
                      <View style={[styles.barFill, { width: `${pct}%` }]} />
                    </View>
                    <Text style={styles.barCount}>{count}</Text>
                  </View>
                );
              })}
            </View>
          </View>
        )}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {REVIEW_FILTERS.map(f => {
            const active = reviewFilter === f.key;
            return (
              <TouchableOpacity
                key={f.key}
                style={[styles.filterPill, active && styles.filterPillActive]}
                onPress={() => setReviewFilter(f.key)}
                activeOpacity={0.8}
              >
                <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>
                  {f.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>
    );
  };

  const renderFooter = () => {
    if (loading && !refreshing) {
      return (
        <ActivityIndicator
          size="small"
          color={theme.colors.brandPrimary}
          style={{ marginVertical: 20 }}
        />
      );
    }
    const hasMore = activeTab === 'history' ? ordersHasMore : reviewsHasMore;
    const itemsLen = activeTab === 'history' ? orders.length : filteredReviews.length;

    if (hasMore && itemsLen > 0) {
      return (
        <TouchableOpacity
          style={styles.showMoreButton}
          onPress={handleShowMore}
          activeOpacity={0.8}
        >
          <Text style={styles.showMoreText}>Load More</Text>
        </TouchableOpacity>
      );
    }
    if (itemsLen > 0) {
      return <Text style={styles.endText}>You're all caught up.</Text>;
    }
    return null;
  };

  const data = activeTab === 'history' ? orders : filteredReviews;
  const renderItem = activeTab === 'history' ? renderOrder : renderReview;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView edges={['top', 'bottom']} style={styles.safeArea}>
        <StatusBar barStyle="dark-content" backgroundColor={theme.colors.white} />

        {/* Clean Light Header */}
        <View style={styles.header}>
          <View style={styles.headerSpacer} />
          <Text style={styles.headerTitle}>History & Reviews</Text>
          <TouchableOpacity onPress={onClose} style={styles.closeIconBtn} activeOpacity={0.8}>
            <Text style={styles.closeIconText}>✕</Text>
          </TouchableOpacity>
        </View>

        {/* Segmented Tab Switcher */}
        <View style={styles.segmentOuter}>
          <View style={styles.segmentTrack}>
            <TouchableOpacity
              style={[styles.segmentBtn, activeTab === 'history' && styles.segmentBtnActive]}
              onPress={() => setActiveTab('history')}
              activeOpacity={0.85}
            >
              <Text style={[styles.segmentText, activeTab === 'history' && styles.segmentTextActive]}>
                Order History
              </Text>
              <View
                style={[
                  styles.segmentBadge,
                  activeTab === 'history' ? styles.segmentBadgeActive : styles.segmentBadgeIdle,
                ]}
              >
                <Text
                  style={[
                    styles.segmentBadgeText,
                    activeTab === 'history' && { color: '#FFFFFF' },
                  ]}
                >
                  {orders.length}
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.segmentBtn, activeTab === 'reviews' && styles.segmentBtnActive]}
              onPress={() => setActiveTab('reviews')}
              activeOpacity={0.85}
            >
              <Text style={[styles.segmentText, activeTab === 'reviews' && styles.segmentTextActive]}>
                Reviews
              </Text>
              <View
                style={[
                  styles.segmentBadge,
                  activeTab === 'reviews' ? styles.segmentBadgeActive : styles.segmentBadgeIdle,
                ]}
              >
                <Text
                  style={[
                    styles.segmentBadgeText,
                    activeTab === 'reviews' && { color: '#FFFFFF' },
                  ]}
                >
                  {reviews.length}
                </Text>
              </View>
            </TouchableOpacity>
          </View>
        </View>

        {/* List Content */}
        <FlatList
          data={data}
          keyExtractor={(item, idx) => String(item._id || item.orderId || idx)}
          renderItem={renderItem}
          ListHeaderComponent={renderListHeader}
          ListFooterComponent={renderFooter}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={theme.colors.brandPrimary}
              colors={[theme.colors.brandPrimary]}
            />
          }
          ListEmptyComponent={
            !loading ? (
              <View style={styles.emptyCard}>
                <View style={styles.emptyIconCircle}>
                  <Text style={styles.emptyIconEmoji}>
                    {activeTab === 'history' ? '🧾' : '⭐'}
                  </Text>
                </View>
                <Text style={styles.emptyTitle}>
                  {activeTab === 'history' ? 'No Past Orders' : 'No Reviews Yet'}
                </Text>
                <Text style={styles.emptyDesc}>
                  {activeTab === 'history'
                    ? 'Completed and cancelled orders will appear here.'
                    : 'Customer ratings and feedback will show up here.'}
                </Text>
              </View>
            ) : null
          }
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: theme.colors.brandCanvasDark },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: theme.colors.white,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineLight,
  },
  headerSpacer: { width: 36 },
  headerTitle: { fontSize: 17, fontWeight: '900', color: theme.colors.ink900 },
  closeIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: theme.colors.lineLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeIconText: { color: theme.colors.ink900, fontSize: 15, fontWeight: '800' },

  segmentOuter: {
    backgroundColor: theme.colors.white,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineLight,
  },
  segmentTrack: {
    flexDirection: 'row',
    backgroundColor: theme.colors.lineLight,
    borderRadius: 14,
    padding: 4,
    borderWidth: 1,
    borderColor: theme.colors.line,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
  },
  segmentBtnActive: {
    backgroundColor: theme.colors.white,
    ...theme.shadow.card,
  },
  segmentText: { fontSize: 13, fontWeight: '700', color: theme.colors.ink500 },
  segmentTextActive: { color: theme.colors.ink900, fontWeight: '900' },
  segmentBadge: {
    minWidth: 22,
    height: 20,
    borderRadius: 999,
    paddingHorizontal: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  segmentBadgeActive: { backgroundColor: theme.colors.brandPrimary },
  segmentBadgeIdle: { backgroundColor: theme.colors.line },
  segmentBadgeText: { fontSize: 11, fontWeight: '900', color: theme.colors.ink500 },

  listContent: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 32 },

  filterRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.line,
  },
  filterPillActive: {
    backgroundColor: theme.colors.brandPrimary,
    borderColor: theme.colors.brandPrimary,
  },
  filterPillText: { fontSize: 12, fontWeight: '700', color: theme.colors.ink500 },
  filterPillTextActive: { color: '#FFFFFF', fontWeight: '800' },

  ratingHero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    backgroundColor: theme.colors.dark,
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: 'rgba(225,29,72,0.35)',
  },
  ratingHeroLeft: { alignItems: 'center', minWidth: 82 },
  ratingHeroScore: { color: '#FFFFFF', fontSize: 24, fontWeight: '900' },
  ratingHeroCount: { color: '#FB7185', fontSize: 11, fontWeight: '800', marginTop: 3 },
  ratingHeroBars: { flex: 1, gap: 4 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  barStar: { color: theme.colors.ink400, fontSize: 10.5, fontWeight: '800', width: 22 },
  barTrack: {
    flex: 1,
    height: 6,
    borderRadius: 999,
    backgroundColor: theme.colors.darkElevated,
    overflow: 'hidden',
  },
  barFill: { height: '100%', backgroundColor: theme.colors.brandPrimary, borderRadius: 999 },
  barCount: { color: '#FFFFFF', fontSize: 10.5, fontWeight: '700', width: 20, textAlign: 'right' },

  card: {
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    padding: 15,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    ...theme.shadow.card,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 6,
  },
  cardHeaderLeft: { flex: 1, marginRight: 8 },
  orderId: { fontSize: 14.5, fontWeight: '900', color: theme.colors.ink900 },
  date: { fontSize: 11, fontWeight: '600', color: theme.colors.ink500, marginTop: 2 },
  statusBadge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8, flexShrink: 0 },
  badgeGreen: { backgroundColor: '#ECFDF5' },
  badgeGreenText: { color: '#15803D' },
  badgeRed: { backgroundColor: theme.colors.brandPrimarySoft },
  badgeRedText: { color: theme.colors.brandPrimary },
  badgeNeutral: { backgroundColor: theme.colors.lineLight },
  badgeNeutralText: { color: theme.colors.ink900 },
  statusText: { fontSize: 10.5, fontWeight: '900', letterSpacing: 0.4 },

  customerName: {
    fontSize: 12.5,
    fontWeight: '700',
    color: theme.colors.ink500,
    marginBottom: 10,
  },
  itemsBox: {
    backgroundColor: theme.colors.brandCanvasDark,
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    marginBottom: 10,
  },
  itemBlock: { paddingVertical: 6 },
  itemBlockDivider: { borderTopWidth: 1, borderTopColor: theme.colors.lineLight },
  itemRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  itemQty: { fontSize: 13, fontWeight: '900', color: theme.colors.brandPrimary, minWidth: 22 },
  itemName: { fontSize: 13, fontWeight: '700', color: theme.colors.ink900 },
  itemSub: { fontSize: 11.5, color: theme.colors.ink500, marginTop: 2 },
  freebieLine: { fontSize: 11.5, fontWeight: '800', color: '#15803D', marginTop: 2 },
  comboLine: { fontSize: 11.5, fontWeight: '600', color: theme.colors.ink500, marginTop: 2 },

  cancelBox: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginBottom: 10,
  },
  cancelLabel: {
    color: theme.colors.brandPrimary,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  cancelText: { color: theme.colors.ink900, fontSize: 12, fontWeight: '700', marginTop: 2 },

  orderFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: theme.colors.lineLight,
  },
  customerPaid: { fontSize: 11.5, fontWeight: '700', color: theme.colors.ink500 },
  paymentMeta: { fontSize: 11, fontWeight: '600', color: theme.colors.ink400, marginTop: 2 },
  payoutPill: {
    backgroundColor: theme.colors.dark,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    alignItems: 'flex-end',
  },
  payoutLabel: { color: '#FB7185', fontSize: 8.5, fontWeight: '900', letterSpacing: 0.5 },
  payoutAmount: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '900' },

  reviewTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatarCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarInitial: { color: theme.colors.brandPrimary, fontSize: 15, fontWeight: '900' },
  reviewerName: { fontSize: 14, fontWeight: '800', color: theme.colors.ink900 },
  ratingBadge: {
    backgroundColor: theme.colors.dark,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  ratingBadgeText: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '900' },
  reviewComment: {
    fontSize: 13.5,
    color: theme.colors.ink900,
    marginTop: 10,
    lineHeight: 20,
    fontStyle: 'italic',
  },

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
  emptyTitle: { fontSize: 18, fontWeight: '900', color: theme.colors.ink900, marginBottom: 6 },
  emptyDesc: { fontSize: 13, color: theme.colors.ink500, textAlign: 'center', lineHeight: 19 },

  showMoreButton: {
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.line,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  showMoreText: { fontSize: 13.5, fontWeight: '800', color: theme.colors.ink900 },
  endText: {
    textAlign: 'center',
    color: theme.colors.ink400,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 12,
  },
});
