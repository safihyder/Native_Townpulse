import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { NativeBarChart } from '../../components/NativeBarChart';
import { theme } from '../../theme/tokens';

type Props = {
  dashboard: any;
  restaurantId?: string;
  apiFetch: (path: string, opts?: any) => Promise<any>;
};

type RangeKey = 'today' | '7d' | '30d' | 'all';

const RANGE_OPTIONS: { key: RangeKey; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: '7d', label: '7 Days' },
  { key: '30d', label: '30 Days' },
  { key: 'all', label: 'All Time' },
];

const formatCurrency = (val: number) => `₹${Math.round(Number(val || 0)).toLocaleString('en-IN')}`;
const formatShortDate = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

export function RestaurantAnalyticsTab({ dashboard, restaurantId, apiFetch }: Props) {
  const [range, setRange] = useState<RangeKey>('7d');
  const [analytics, setAnalytics] = useState<any>(dashboard || null);
  const [settlements, setSettlements] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const loadAnalytics = useCallback(
    async (targetRange: RangeKey, isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        let resolvedId = restaurantId;
        if (!resolvedId) {
          const restRes = await apiFetch('/api/restaurants/my/managed').catch(() => null);
          resolvedId = restRes?.restaurant?.restaurantId || restRes?.restaurant?._id;
        }
        const [dashRes, settRes] = await Promise.all([
          resolvedId
            ? apiFetch(`/api/restaurants/${resolvedId}/dashboard?range=${targetRange}`).catch(() => null)
            : Promise.resolve(null),
          apiFetch('/api/payments/settlements/my').catch(() => null),
        ]);
        if (dashRes?.analytics) {
          setAnalytics(dashRes.analytics);
        }
        if (settRes && Array.isArray(settRes.settlements)) {
          setSettlements(settRes.settlements);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [apiFetch, restaurantId],
  );

  useEffect(() => {
    loadAnalytics(range, false);
  }, [loadAnalytics, range]);

  const data = analytics || dashboard || {};
  const grossSales = Number(data.totalSales || 0);
  const netEarnings = Number(data.netEarnings || 0);
  const totalOrders = Number(data.totalOrders || 0);
  const commRate = Number(data.commissionRate ?? 20);
  const avgOrder = totalOrders > 0 ? Math.round(grossSales / totalOrders) : 0;

  const totalAccepted = Number(data.totalAccepted || 0);
  const totalRejected = Number(data.totalRejected || 0);
  const acceptedPct = Number(data.acceptedPct || 0);
  const rejectedPct = Number(data.rejectedPct || 0);

  const dailyRevenue: { date: string; revenue: number }[] = Array.isArray(data.dailyRevenue)
    ? data.dailyRevenue
    : [];
  const topItems: any[] = Array.isArray(data.mostSellingItems) ? data.mostSellingItems : [];
  const maxSold = Math.max(1, ...topItems.map((it) => Number(it.totalSold || 0)));
  const settSummary = data.settlementSummary || {};
  const totalPendingAmount = Number(settSummary.totalPendingAmount || 0);
  const totalPaidAmount = Number(settSummary.totalPaidAmount || 0);
  const unsettledOrdersCount = Number(settSummary.unsettledOrdersCount || 0);
  const unsettledGross = Number(settSummary.unsettledGross || 0);
  const unsettledDeductions = Number(
    (settSummary.unsettledCommission || 0) +
      (settSummary.unsettledTaxes || 0) +
      (settSummary.unsettledRefunds || 0),
  );
  const pendingCarryForward = Number(settSummary.pendingCarryForward || 0);
  const pendingDraftCount = Number(settSummary.pendingDraftCount || 0);
  const paidCount = Number(settSummary.paidCount || 0);

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => loadAnalytics(range, true)}
          tintColor={theme.colors.brandPrimary}
          colors={[theme.colors.brandPrimary]}
        />
      }
    >
      {/* Period Selector */}
      <View style={styles.rangeRow}>
        {RANGE_OPTIONS.map((opt) => {
          const active = range === opt.key;
          return (
            <TouchableOpacity
              key={opt.key}
              activeOpacity={0.75}
              onPress={() => setRange(opt.key)}
              style={[styles.rangePill, active && styles.rangePillActive]}
            >
              <Text style={[styles.rangePillText, active && styles.rangePillTextActive]}>
                {opt.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Hero Earnings Card */}
      <View style={styles.heroCard}>
        <View style={styles.heroTopRow}>
          <View>
            <Text style={styles.heroMicro}>PARTNER EARNINGS</Text>
            <Text style={styles.heroTitle}>{formatCurrency(netEarnings)}</Text>
            <Text style={styles.heroSub}>
              {totalOrders} completed {totalOrders === 1 ? 'order' : 'orders'} · {commRate}% commission
            </Text>
          </View>
          {loading && <ActivityIndicator size="small" color="#FDE68A" />}
        </View>

        <View style={styles.heroMetricsRow}>
          <View style={styles.heroMetricBox}>
            <Text style={styles.heroMetricLabel}>MENU SALES</Text>
            <Text style={[styles.heroMetricValue, { color: '#FDE68A' }]}>
              {formatCurrency(grossSales)}
            </Text>
          </View>
          <View style={styles.heroDivider} />
          <View style={styles.heroMetricBox}>
            <Text style={styles.heroMetricLabel}>AVG ORDER</Text>
            <Text style={[styles.heroMetricValue, { color: '#A7F3D0' }]}>
              {formatCurrency(avgOrder)}
            </Text>
          </View>
          <View style={styles.heroDivider} />
          <View style={styles.heroMetricBox}>
            <Text style={styles.heroMetricLabel}>RATING</Text>
            <Text style={styles.heroMetricValue}>
              {Number(data.rating || 0).toFixed(1)} ★
            </Text>
          </View>
        </View>
      </View>

      {/* Order Acceptance Summary */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.cardTitle}>Order Acceptance</Text>
          <Text style={styles.cardBadge}>{totalAccepted + totalRejected} total</Text>
        </View>
        <View style={styles.pctRow}>
          <View style={[styles.pctPill, { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }]}>
            <Text style={[styles.pctNum, { color: '#15803D' }]}>{acceptedPct}%</Text>
            <Text style={styles.pctLabel}>Accepted ({totalAccepted})</Text>
          </View>
          <View style={[styles.pctPill, { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}>
            <Text style={[styles.pctNum, { color: '#EF4444' }]}>{rejectedPct}%</Text>
            <Text style={styles.pctLabel}>Cancelled ({totalRejected})</Text>
          </View>
        </View>
        {acceptedPct + rejectedPct > 0 && (
          <View style={styles.progressTrack}>
            <View style={[styles.progressAccept, { flex: Math.max(acceptedPct, 0) }]} />
            <View style={[styles.progressReject, { flex: Math.max(rejectedPct, 0) }]} />
          </View>
        )}
      </View>

      {/* Sales Trend */}
      {dailyRevenue.length > 0 && (
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardTitle}>Menu Sales Trend</Text>
            <Text style={styles.cardBadge}>{dailyRevenue.length} {dailyRevenue.length === 1 ? 'day' : 'days'}</Text>
          </View>
          <View style={styles.chartBox}>
            <NativeBarChart
              data={dailyRevenue.map((d) => ({ label: d.date.slice(5), value: d.revenue }))}
              height={155}
            />
          </View>
        </View>
      )}

      {/* Top Selling Items */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.cardTitle}>Top Selling Items</Text>
          {topItems.length > 0 && <Text style={styles.cardBadge}>Top {topItems.length}</Text>}
        </View>
        {topItems.length > 0 ? (
          topItems.map((item, idx) => {
            const pct = Math.max(8, Math.round((Number(item.totalSold || 0) / maxSold) * 100));
            return (
              <View
                key={String(item._id || item.name || idx)}
                style={[styles.listRow, idx === topItems.length - 1 && styles.listRowLast]}
              >
                <View style={[styles.rankBadge, idx < 3 && styles.rankBadgeTop]}>
                  <Text style={[styles.rankText, idx < 3 && styles.rankTextTop]}>#{idx + 1}</Text>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={styles.itemHeaderRow}>
                    <Text style={styles.listMain} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <Text style={styles.listRev}>{formatCurrency(item.revenue)}</Text>
                  </View>
                  <View style={styles.itemBarTrack}>
                    <View style={[styles.itemBarFill, { width: `${pct}%` }]} />
                  </View>
                  <Text style={styles.listSub}>{item.totalSold} sold</Text>
                </View>
              </View>
            );
          })
        ) : (
          <Text style={styles.muted}>No sales data for this period.</Text>
        )}
      </View>

      {/* Settlements & Pending Payouts */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.cardTitle}>Settlements & Payouts</Text>
          <Text style={styles.cardBadge}>
            {settlements.length} {settlements.length === 1 ? 'cycle' : 'cycles'}
          </Text>
        </View>

        <View style={styles.pctRow}>
          <View style={[styles.pctPill, { backgroundColor: '#FFF7ED', borderColor: '#FED7AA' }]}>
            <Text style={styles.settKpiLabel}>PENDING PAYOUT</Text>
            <Text style={[styles.pctNum, { color: '#C2410C', marginTop: 2 }]}>
              {formatCurrency(totalPendingAmount)}
            </Text>
            <Text style={styles.pctLabel} numberOfLines={1}>
              {unsettledOrdersCount} unsettled
              {pendingDraftCount > 0 ? ` · ${pendingDraftCount} draft` : ''}
            </Text>
          </View>
          <View style={[styles.pctPill, { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }]}>
            <Text style={styles.settKpiLabel}>TOTAL SETTLED</Text>
            <Text style={[styles.pctNum, { color: '#15803D', marginTop: 2 }]}>
              {formatCurrency(totalPaidAmount)}
            </Text>
            <Text style={styles.pctLabel} numberOfLines={1}>
              {paidCount} {paidCount === 1 ? 'payout' : 'payouts'}
              {settSummary.lastPaidAt ? ` · ${formatShortDate(settSummary.lastPaidAt)}` : ''}
            </Text>
          </View>
        </View>

        {(unsettledOrdersCount > 0 || pendingCarryForward > 0) && (
          <View style={styles.settBreakdownBox}>
            <View style={styles.settBreakdownRow}>
              <Text style={styles.settBreakdownLabel}>Unsettled Menu Sales ({unsettledOrdersCount})</Text>
              <Text style={styles.settBreakdownValue}>{formatCurrency(unsettledGross)}</Text>
            </View>
            {unsettledDeductions > 0 && (
              <View style={styles.settBreakdownRow}>
                <Text style={styles.settBreakdownLabel}>Commission, Taxes & Refunds</Text>
                <Text style={[styles.settBreakdownValue, { color: '#DC2626' }]}>
                  -{formatCurrency(unsettledDeductions)}
                </Text>
              </View>
            )}
            {pendingCarryForward > 0 && (
              <View style={styles.settBreakdownRow}>
                <Text style={styles.settBreakdownLabel}>Carry-Forward Balance</Text>
                <Text style={[styles.settBreakdownValue, { color: '#C2410C' }]}>
                  +{formatCurrency(pendingCarryForward)}
                </Text>
              </View>
            )}
          </View>
        )}

        {settlements.length > 0 ? (
          settlements.slice(0, 8).map((s, idx) => {
            const isPaid = s.status === 'PAID';
            const isFailed = s.status === 'FAILED';
            const methodLabel =
              s.paymentMethod === 'RAZORPAY' ? 'Razorpay Auto' : s.paymentMethod || 'Manual';
            const cycleStart = formatShortDate(s.billingCycle?.startDate);
            const cycleEnd = formatShortDate(s.billingCycle?.endDate);
            const cycleOrders = Array.isArray(s.ordersIncluded) ? s.ordersIncluded.length : 0;
            const taxTotal = Array.isArray(s.metrics?.appliedTaxes)
              ? s.metrics.appliedTaxes.reduce((sum: number, t: any) => sum + Number(t.amount || 0), 0)
              : 0;
            return (
              <View
                key={s._id || s.settlementId || idx}
                style={[
                  styles.listRow,
                  idx === Math.min(settlements.length, 8) - 1 && styles.listRowLast,
                ]}
              >
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <View style={styles.settTitleRow}>
                    <Text style={styles.listMain} numberOfLines={1}>
                      {s.settlementId}
                    </Text>
                    <View
                      style={[
                        styles.settStatusPill,
                        isPaid
                          ? styles.settStatusPaid
                          : isFailed
                            ? styles.settStatusFailed
                            : styles.settStatusPending,
                      ]}
                    >
                      <Text
                        style={[
                          styles.settStatusText,
                          { color: isPaid ? '#15803D' : isFailed ? '#DC2626' : '#B45309' },
                        ]}
                      >
                        {s.status}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.listSub} numberOfLines={1}>
                    {cycleStart && cycleEnd ? `${cycleStart} – ${cycleEnd}` : methodLabel}
                    {cycleOrders > 0 ? ` · ${cycleOrders} orders` : ''}
                    {cycleStart && cycleEnd ? ` · ${methodLabel}` : ''}
                  </Text>
                  <Text style={styles.listSub} numberOfLines={1}>
                    Sales {formatCurrency(s.metrics?.grossSales || 0)} · Comm -
                    {formatCurrency(s.metrics?.commissionAmount || 0)}
                    {taxTotal > 0 ? ` · Tax -${formatCurrency(taxTotal)}` : ''}
                    {Number(s.metrics?.previousCarryForward) > 0
                      ? ` · Prev CF +${formatCurrency(s.metrics.previousCarryForward)}`
                      : ''}
                  </Text>
                  {(s.transactionReference || Number(s.carryForwardAmount) > 0 || s.payoutAdjustmentMode === 'OVERRIDE') && (
                    <Text style={styles.listSub} numberOfLines={1}>
                      {s.transactionReference ? `Ref: ${s.transactionReference}` : ''}
                      {Number(s.carryForwardAmount) > 0
                        ? `${s.transactionReference ? ' · ' : ''}Carry-Fwd: ${formatCurrency(s.carryForwardAmount)}`
                        : ''}
                      {s.payoutAdjustmentMode === 'OVERRIDE'
                        ? `${s.transactionReference || Number(s.carryForwardAmount) > 0 ? ' · ' : ''}Adjusted`
                        : ''}
                    </Text>
                  )}
                </View>
                <Text
                  style={[
                    styles.settlementAmt,
                    { color: isPaid ? '#15803D' : isFailed ? '#DC2626' : theme.colors.brandPrimary },
                  ]}
                >
                  ₹{Number(s.metrics?.netPayout || 0).toFixed(2)}
                </Text>
              </View>
            );
          })
        ) : (
          <Text style={[styles.muted, { marginTop: 10 }]}>
            No settlement cycles drafted yet. Completed orders above will appear in your next payout cycle.
          </Text>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, paddingBottom: 32, gap: 14 },
  rangeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  rangePill: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    alignItems: 'center',
  },
  rangePillActive: {
    backgroundColor: theme.colors.brandPrimary,
    borderColor: theme.colors.brandPrimary,
  },
  rangePillText: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.ink700,
  },
  rangePillTextActive: {
    color: theme.colors.white,
  },
  heroCard: {
    backgroundColor: '#18181B',
    borderRadius: 20,
    padding: 18,
    gap: 16,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  heroMicro: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    color: '#A1A1AA',
  },
  heroTitle: {
    fontSize: 30,
    fontWeight: '900',
    color: theme.colors.white,
    marginTop: 4,
  },
  heroSub: {
    fontSize: 12,
    color: '#D4D4D8',
    marginTop: 2,
  },
  heroMetricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 10,
  },
  heroMetricBox: {
    flex: 1,
    alignItems: 'center',
  },
  heroMetricLabel: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: '#A1A1AA',
  },
  heroMetricValue: {
    fontSize: 15,
    fontWeight: '800',
    color: theme.colors.white,
    marginTop: 3,
  },
  heroDivider: {
    width: 1,
    height: 28,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  card: {
    backgroundColor: theme.colors.white,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: theme.colors.ink900,
  },
  cardBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.colors.ink500,
    backgroundColor: theme.colors.bgSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  pctRow: {
    flexDirection: 'row',
    gap: 10,
  },
  pctPill: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  pctNum: {
    fontSize: 18,
    fontWeight: '900',
  },
  pctLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: theme.colors.ink700,
    marginTop: 2,
  },
  progressTrack: {
    flexDirection: 'row',
    height: 7,
    borderRadius: 4,
    overflow: 'hidden',
    marginTop: 12,
    backgroundColor: theme.colors.lineLight,
  },
  progressAccept: { backgroundColor: '#22C55E' },
  progressReject: { backgroundColor: '#EF4444' },
  chartBox: {
    marginTop: 4,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineLight,
  },
  listRowLast: {
    borderBottomWidth: 0,
    paddingBottom: 2,
  },
  rankBadge: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#E5E7EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankBadgeTop: {
    backgroundColor: '#F59E0B',
  },
  rankText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#4B5563',
  },
  rankTextTop: {
    color: theme.colors.white,
  },
  itemHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  listMain: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: theme.colors.ink900,
  },
  listRev: {
    fontSize: 13,
    fontWeight: '800',
    color: theme.colors.ink900,
  },
  itemBarTrack: {
    height: 5,
    borderRadius: 3,
    backgroundColor: theme.colors.bgSoft,
    marginTop: 6,
    overflow: 'hidden',
  },
  itemBarFill: {
    height: '100%',
    backgroundColor: theme.colors.brandPrimary,
    borderRadius: 3,
  },
  listSub: {
    fontSize: 11,
    color: theme.colors.ink500,
    marginTop: 3,
  },
  settlementAmt: {
    fontSize: 14,
    fontWeight: '800',
  },
  settKpiLabel: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: theme.colors.ink500,
  },
  settBreakdownBox: {
    marginTop: 10,
    marginBottom: 4,
    padding: 10,
    borderRadius: 12,
    backgroundColor: theme.colors.bgSoft,
    gap: 4,
  },
  settBreakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  settBreakdownLabel: {
    fontSize: 11,
    color: theme.colors.ink700,
    fontWeight: '600',
  },
  settBreakdownValue: {
    fontSize: 12,
    color: theme.colors.ink900,
    fontWeight: '800',
  },
  settTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  settStatusPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  settStatusPaid: { backgroundColor: '#DCFCE7' },
  settStatusPending: { backgroundColor: '#FEF3C7' },
  settStatusFailed: { backgroundColor: '#FEE2E2' },
  settStatusText: {
    fontSize: 9,
    fontWeight: '800',
  },
  muted: {
    fontSize: 12,
    color: theme.colors.ink500,
  },
});
