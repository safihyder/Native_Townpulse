import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { getMyAnalytics } from '../../services/deliveryApi';
import {
  BankIcon,
  ClockIcon,
  LocationPinIcon,
  MoneyIcon,
  ScooterIcon,
  WalletIcon,
} from '../../components/SvgIcons';
import { theme } from '../../theme/tokens';

type Props = { idToken: string };

function StatCard({
  label,
  value,
  sub,
  color,
}: {
  label: string;
  value: string;
  sub?: string;
  color?: string;
}) {
  return (
    <View style={styles.statCard}>
      <Text style={[styles.statValue, color ? { color } : undefined]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
      {sub ? <Text style={styles.statSub}>{sub}</Text> : null}
    </View>
  );
}

function TripRow({ trip, index }: { trip: any; index: number }) {
  const durationSeconds = trip.metrics?.durationSeconds ?? trip.durationSeconds;
  const distanceMeters = trip.metrics?.distanceMeters ?? trip.distanceMeters;
  const deliveredAt = trip.timeline?.deliveredAt ?? trip.deliveredAt ?? trip.timeline?.assignedAt;
  const mins = durationSeconds ? Math.floor(durationSeconds / 60) : null;
  const secs = durationSeconds ? durationSeconds % 60 : null;
  const km = distanceMeters ? (distanceMeters / 1000).toFixed(1) : null;

  const title =
    trip.pickup?.label ||
    (trip.orderCode ? `Order #${trip.orderCode}` : trip.orderId ? `Order #${String(trip.orderId).slice(-6)}` : `Trip #${index + 1}`);

  return (
    <View style={styles.tripRow}>
      <View style={styles.tripIndex}>
        <Text style={styles.tripIndexText}>#{index + 1}</Text>
      </View>
      <View style={styles.tripBody}>
        <View style={styles.tripTopRow}>
          <Text style={styles.tripTitle} numberOfLines={1}>
            {title}
          </Text>
          {trip.status && (
            <View style={styles.tripStatusPill}>
              <Text style={styles.tripStatusText}>{String(trip.status).replace(/_/g, ' ')}</Text>
            </View>
          )}
        </View>
        <Text style={styles.tripDate}>
          {deliveredAt
            ? new Date(deliveredAt).toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              })
            : '--'}
          {trip.orderCode && trip.pickup?.label ? ` · #${trip.orderCode}` : ''}
        </Text>
        <View style={styles.tripMetaRow}>
          {mins !== null && (
            <View style={styles.tripMetaItem}>
              <ClockIcon size={12} color={theme.colors.ink500} />
              <Text style={styles.tripMeta}>
                {mins}m {secs}s
              </Text>
            </View>
          )}
          {km && (
            <View style={styles.tripMetaItem}>
              <LocationPinIcon size={12} color={theme.colors.brandPrimary} />
              <Text style={styles.tripMeta}>{km} km</Text>
            </View>
          )}
        </View>
      </View>
    </View>
  );
}

export function DeliveryAnalyticsTab({ idToken }: Props) {
  const [analytics, setAnalytics] = useState<any>(null);
  const [partnerRatings, setPartnerRatings] = useState<any>(null);
  const [trips, setTrips] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadAnalytics = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        const res = await getMyAnalytics(idToken);
        setAnalytics(res?.analytics || {});
        setPartnerRatings(res?.partnerRatings || {});
        setTrips(res?.recentTrips || []);
      } catch {
        // silent
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [idToken],
  );

  useEffect(() => {
    loadAnalytics(false);
  }, [loadAnalytics]);

  if (loading && !analytics) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={theme.colors.brandPrimary} size="large" />
      </View>
    );
  }

  const a = analytics || {};

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => loadAnalytics(true)}
          colors={[theme.colors.brandPrimary]}
          tintColor={theme.colors.brandPrimary}
        />
      }
    >
      <View style={styles.headerBlock}>
        <Text style={styles.headerMicro}>PERFORMANCE</Text>
        <Text style={styles.pageTitle}>Delivery Analytics</Text>
      </View>

      {/* Dark Hero Stat Card */}
      <View style={styles.heroCard}>
        <Text style={styles.heroMicro}>TOTAL DISTANCE TRAVELLED</Text>
        <Text style={styles.heroValue}>{Number(a.totalDistanceKm ?? 0).toFixed(1)} km</Text>
        <Text style={styles.heroSub}>
          Total Earnings: ₹{Number(a.totalEarnings ?? 0).toFixed(0)} ({Number(a.totalDistanceKm ?? 0).toFixed(1)} km × ₹{a.perKmRate ?? 10}/km)
        </Text>

        <View style={styles.heroDivider} />

        <View style={styles.heroBottomRow}>
          <View>
            <Text style={styles.heroBottomLabel}>AVG. DELIVERY TIME</Text>
            <Text style={styles.heroBottomValue}>{a.avgDeliveryFormatted ?? '--'}</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.heroBottomLabel}>COMPLETED</Text>
            <Text style={styles.heroBottomValue}>{a.totalDeliveries ?? 0} trips</Text>
          </View>
        </View>
      </View>

      {/* Grid Stats */}
      <View style={styles.statsGrid}>
        <StatCard label="Total Deliveries" value={String(a.totalDeliveries ?? 0)} />
        <StatCard label="Online Orders" value={String(a.totalOnlineOrders ?? 0)} />
        <StatCard label="COD Orders" value={String(a.totalCODOrders ?? 0)} />
        <StatCard
          label="Customer Rating"
          value={Number(partnerRatings?.averageRating ?? 0).toFixed(1)}
          sub={`${partnerRatings?.reviewCount ?? 0} reviews`}
          color={theme.colors.brandPrimary}
        />
        <StatCard
          label="Total Earnings"
          value={`₹${Number(a.totalEarnings ?? 0).toFixed(0)}`}
          color={theme.colors.success}
        />
      </View>

      {/* Cash Tracking */}
      <View style={styles.cashTrackCard}>
        <View style={styles.cashTrackRow}>
          <View style={styles.cashTrackLeft}>
            <MoneyIcon size={18} color={theme.colors.ink500} />
            <Text style={styles.cashTrackLabel}>Total Cash Collected</Text>
          </View>
          <Text style={styles.cashTrackValue}>
            ₹{Number(a.totalCashCollected ?? 0).toFixed(2)}
          </Text>
        </View>
        <View style={styles.cashTrackRow}>
          <View style={styles.cashTrackLeft}>
            <WalletIcon size={18} color={theme.colors.brandPrimary} />
            <Text style={styles.cashTrackLabel}>Current Cash in Hand</Text>
          </View>
          <Text style={[styles.cashTrackValue, { color: theme.colors.brandPrimary }]}>
            ₹{Number(a.currentCashInHand ?? 0).toFixed(2)}
          </Text>
        </View>
        <View style={[styles.cashTrackRow, { borderBottomWidth: 0 }]}>
          <View style={styles.cashTrackLeft}>
            <BankIcon size={18} color={theme.colors.success} />
            <Text style={styles.cashTrackLabel}>Earnings Balance</Text>
          </View>
          <Text style={[styles.cashTrackValue, { color: theme.colors.success }]}>
            ₹{Number(a.currentEarningsBalance ?? 0).toFixed(2)}
          </Text>
        </View>
      </View>

      {partnerRatings?.recentReviews?.length > 0 && (
        <>
          <Text style={styles.sectionTitle}>Customer Feedback</Text>
          <View style={styles.tripList}>
            {partnerRatings.recentReviews.map((review: any, index: number) => (
              <View key={`${review._id || review.createdAt || index}`} style={styles.tripRow}>
                <View style={styles.tripBody}>
                  <Text style={styles.tripTitle}>{review.rating} / 5 stars</Text>
                  <Text style={styles.tripDate}>
                    {review.comment || 'No written feedback'}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        </>
      )}

      {/* Recent Trips */}
      <Text style={styles.sectionTitle}>Recent Trips</Text>
      {trips.length === 0 ? (
        <View style={styles.emptyBox}>
          <ScooterIcon size={40} color={theme.colors.ink400} />
          <Text style={styles.emptyText}>No completed trips yet</Text>
        </View>
      ) : (
        <View style={styles.tripList}>
          {trips.map((t: any, i: number) => (
            <TripRow key={t.tripId || t.orderId || t.id || i} trip={t} index={i} />
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.brandCanvasDark },
  scrollContent: { paddingBottom: 100, paddingTop: 16 },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: theme.colors.brandCanvasDark,
  },
  headerBlock: { marginHorizontal: 20, marginBottom: 16 },
  headerMicro: {
    fontSize: 11,
    fontWeight: '800',
    color: theme.colors.brandPrimary,
    letterSpacing: 0.8,
  },
  pageTitle: {
    fontSize: 26,
    fontWeight: '900',
    color: theme.colors.ink900,
    marginTop: 2,
  },

  heroCard: {
    marginHorizontal: 20,
    borderRadius: 20,
    backgroundColor: theme.colors.dark,
    padding: 20,
    marginBottom: 14,
    ...theme.shadow.card,
  },
  heroMicro: {
    color: theme.colors.brandRedLight,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 6,
  },
  heroValue: { color: theme.colors.white, fontSize: 34, fontWeight: '900' },
  heroSub: { color: theme.colors.ink400, fontSize: 12, marginTop: 4, fontWeight: '600' },
  heroDivider: {
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.12)',
    marginVertical: 14,
  },
  heroBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heroBottomLabel: { fontSize: 10, fontWeight: '700', color: theme.colors.ink400 },
  heroBottomValue: { fontSize: 16, fontWeight: '800', color: theme.colors.white, marginTop: 2 },

  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  statCard: {
    width: '46%',
    margin: '2%',
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    padding: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.line,
  },
  statValue: { fontSize: 20, fontWeight: '900', color: theme.colors.ink900 },
  statLabel: {
    fontSize: 11,
    color: theme.colors.ink500,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 4,
  },
  statSub: { fontSize: 11, color: theme.colors.ink400, marginTop: 2 },

  cashTrackCard: {
    marginHorizontal: 20,
    backgroundColor: theme.colors.white,
    borderRadius: 18,
    paddingHorizontal: 18,
    paddingVertical: 6,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: theme.colors.line,
  },
  cashTrackRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineLight,
  },
  cashTrackLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cashTrackLabel: { fontSize: 13, color: theme.colors.ink700, fontWeight: '600' },
  cashTrackValue: { fontSize: 15, fontWeight: '900', color: theme.colors.ink900 },

  sectionTitle: {
    fontSize: 19,
    fontWeight: '900',
    color: theme.colors.ink900,
    marginHorizontal: 20,
    marginBottom: 12,
  },

  tripList: {
    backgroundColor: theme.colors.white,
    marginHorizontal: 20,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.colors.line,
    overflow: 'hidden',
  },
  tripRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 15,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineLight,
  },
  tripIndex: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: theme.colors.brandPrimarySoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tripIndexText: { fontSize: 11, fontWeight: '900', color: theme.colors.brandPrimary },
  tripBody: { flex: 1, marginLeft: 12 },
  tripTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  tripTitle: { flex: 1, fontSize: 14, fontWeight: '800', color: theme.colors.ink900 },
  tripStatusPill: {
    backgroundColor: theme.colors.lineLight,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  tripStatusText: { fontSize: 10, fontWeight: '700', color: theme.colors.ink700 },
  tripDate: { fontSize: 12, color: theme.colors.ink500, marginTop: 2 },
  tripMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 5 },
  tripMetaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  tripMeta: { fontSize: 12, color: theme.colors.ink500, fontWeight: '600' },

  emptyBox: {
    alignItems: 'center',
    paddingVertical: 44,
    marginHorizontal: 20,
    backgroundColor: theme.colors.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.colors.line,
  },
  emptyText: { color: theme.colors.ink500, marginTop: 8, fontSize: 14, fontWeight: '600' },
});
