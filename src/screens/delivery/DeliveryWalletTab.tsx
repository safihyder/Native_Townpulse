import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  getMyAnalytics,
  getMySettlements,
  getMyWallet,
  getWalletTransactions,
} from '../../services/deliveryApi';
import {
  AdjustmentsIcon,
  DocumentTextIcon,
  MoneyIcon,
  WalletIcon,
} from '../../components/SvgIcons';
import { theme } from '../../theme/tokens';

type Props = { idToken: string };
type TxFilter = 'ALL' | 'EARNINGS' | 'CASH' | 'ADJUSTMENTS';

function formatCurrency(amount: number) {
  return `₹${Number(amount || 0).toFixed(2)}`;
}

function formatTxDate(iso?: string) {
  if (!iso) return '--';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--';
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function TxRow({ tx }: { tx: any }) {
  const isCODCash = tx.source === 'COD_CASH_COLLECTION';
  const isCommission = tx.source === 'DELIVERY_COMMISSION';
  const isCredit = tx.type === 'CREDIT';
  const displayAmount = isCODCash ? tx.cashAmount ?? tx.amount : tx.amount;

  const badgeStyle = isCODCash
    ? styles.txBadgeCash
    : isCommission
      ? styles.txBadgeCommission
      : styles.txBadgeNeutral;

  const metaParts: string[] = [
    isCODCash
      ? 'Cash Collected'
      : isCommission
        ? `${tx.paymentMode === 'CASH' ? 'COD' : 'Online'} Commission`
        : 'Adjustment',
    formatTxDate(tx.createdAt),
  ];

  if (tx.orderCode || tx.orderId) {
    metaParts.push(`#${tx.orderCode || String(tx.orderId).slice(-6)}`);
  }

  const hasBaseAndSurge =
    Number(tx.baseCommission) > 0 && Number(tx.surgeBonus) > 0;
  const subParts: string[] = [];
  if (hasBaseAndSurge) {
    subParts.push(`Base ₹${Number(tx.baseCommission).toFixed(0)} + Surge ₹${Number(tx.surgeBonus).toFixed(0)}`);
  } else if (Number(tx.distanceKm) > 0 || Number(tx.perKmRate) > 0) {
    subParts.push(
      `${Number(tx.distanceKm || 0).toFixed(1)} km${
        Number(tx.perKmRate) > 0 ? ` @ ₹${tx.perKmRate}/km` : ''
      }`,
    );
  }
  if (Number(tx.grandTotal) > 0) {
    subParts.push(`Order ₹${Number(tx.grandTotal).toFixed(0)}`);
  }

  return (
    <View style={styles.txRow}>
      <View style={[styles.txIconBadge, badgeStyle]}>
        {isCODCash ? (
          <MoneyIcon size={20} color={theme.colors.brandPrimary} />
        ) : isCommission ? (
          <WalletIcon size={20} color={theme.colors.success} />
        ) : (
          <AdjustmentsIcon size={20} color={theme.colors.ink500} />
        )}
      </View>

      <View style={styles.txBody}>
        <View style={styles.txTopLine}>
          <Text style={styles.txDesc} numberOfLines={1}>
            {tx.description || tx.source || 'Wallet Entry'}
          </Text>
          {Number(tx.surgeBonus) > 0 && (
            <View style={styles.surgeTag}>
              <Text style={styles.surgeTagText}>+₹{Number(tx.surgeBonus).toFixed(0)} Surge</Text>
            </View>
          )}
          {tx.otpVerified && (
            <View style={styles.otpTag}>
              <Text style={styles.otpTagText}>OTP</Text>
            </View>
          )}
        </View>
        <Text style={styles.txMeta} numberOfLines={1}>
          {metaParts.join(' · ')}
        </Text>
        {subParts.length > 0 && (
          <Text style={styles.txSubMeta} numberOfLines={1}>
            {subParts.join(' · ')}
          </Text>
        )}
      </View>

      <View style={styles.txRight}>
        <Text
          style={[
            styles.txAmount,
            { color: isCredit ? theme.colors.success : theme.colors.brandPrimary },
          ]}
        >
          {isCredit ? '+' : '-'}
          {formatCurrency(displayAmount)}
        </Text>
        <Text style={styles.txSubAmount}>
          {isCODCash ? 'COD Liability' : isCredit ? 'Credited' : 'Debited'}
        </Text>
      </View>
    </View>
  );
}

export function DeliveryWalletTab({ idToken }: Props) {
  const [wallet, setWallet] = useState<any>(null);
  const [analytics, setAnalytics] = useState<any>(null);
  const [settlements, setSettlements] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<TxFilter>('ALL');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);

  const loadWalletData = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);

      try {
        const [walletRes, txRes, analyticsRes, settlementsRes] = await Promise.allSettled([
          getMyWallet(idToken),
          getWalletTransactions(idToken, 1),
          getMyAnalytics(idToken),
          getMySettlements(idToken),
        ]);

        let anySuccess = false;
        let walletRecentTx: any[] = [];

        if (walletRes.status === 'fulfilled' && walletRes.value) {
          setWallet(walletRes.value);
          if (Array.isArray(walletRes.value.recentTransactions)) {
            walletRecentTx = walletRes.value.recentTransactions;
          }
          anySuccess = true;
        }

        if (txRes.status === 'fulfilled' && txRes.value) {
          const list = txRes.value.transactions || [];
          const resolvedList = list.length > 0 ? list : walletRecentTx;
          setTransactions(resolvedList);
          setPage(1);
          const pag = txRes.value.pagination;
          setHasMore(
            pag ? (pag.page || 1) < (pag.totalPages || 1) : list.length >= 20,
          );
          anySuccess = true;
        } else if (walletRecentTx.length > 0) {
          setTransactions(walletRecentTx);
          setPage(1);
          setHasMore(false);
        }

        if (analyticsRes.status === 'fulfilled' && analyticsRes.value?.analytics) {
          setAnalytics(analyticsRes.value.analytics);
          anySuccess = true;
        }

        if (settlementsRes.status === 'fulfilled' && Array.isArray(settlementsRes.value?.settlements)) {
          setSettlements(settlementsRes.value.settlements);
        }

        if (!anySuccess) {
          setError('Unable to load wallet details. Pull down to retry.');
        }
      } catch (e: any) {
        setError(e?.message || 'Unable to load wallet details.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [idToken],
  );

  useEffect(() => {
    loadWalletData(false);
  }, [loadWalletData]);

  const handleLoadMore = async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const txRes = await getWalletTransactions(idToken, nextPage);
      const nextList = txRes?.transactions || [];
      if (nextList.length > 0) {
        setTransactions((prev) => {
          const seen = new Set(prev.map((item) => item._id));
          return [...prev, ...nextList.filter((item: any) => !seen.has(item._id))];
        });
        setPage(nextPage);
      }
      const pag = txRes?.pagination;
      setHasMore(
        pag ? nextPage < (pag.totalPages || 1) : nextList.length >= 20,
      );
    } catch {
      // silent pagination error
    } finally {
      setLoadingMore(false);
    }
  };

  const earnings = wallet?.earningsWallet || {};
  const cashWallet = wallet?.cashInHandWallet || {};
  const summary = wallet?.transactionSummary || {};
  const meta = wallet?.meta || {};

  const earningsBalance = Number(
    earnings.balance ?? analytics?.currentEarningsBalance ?? analytics?.totalEarnings ?? 0,
  );
  const totalDistanceKm = Number(meta.totalDistanceKm ?? analytics?.totalDistanceKm ?? 0);
  const perKmRate = Number(meta.perKmRate ?? analytics?.perKmRate ?? 0);
  const cashInHand = Number(cashWallet.cashInHand ?? analytics?.currentCashInHand ?? 0);
  const totalCashCollected = Number(
    cashWallet.totalCashCollected ?? analytics?.totalCashCollected ?? 0,
  );
  const cashOrderCount = Number(summary.cashCollectionCount ?? analytics?.totalCODOrders ?? 0);
  const onlineOrderCount = Number(
    summary.onlineCommissionCount ?? analytics?.totalOnlineOrders ?? 0,
  );
  const totalDeliveries = Number(
    analytics?.totalDeliveries ?? cashOrderCount + onlineOrderCount,
  );
  const totalCredited = Number(earnings.totalCredited ?? earningsBalance);
  const totalDebited = Number(earnings.totalDebited ?? 0);
  const totalOnlineEarnings = Number(earnings.totalOnlineEarnings ?? 0);
  const totalCODCommissionEarnings = Number(earnings.totalCODCommissionEarnings ?? 0);
  const activeOrders: any[] = Array.isArray(wallet?.activeOrders) ? wallet.activeOrders : [];
  const activeCodTotal = activeOrders.reduce((acc, ord) => {
    const mode = (ord?.payment?.mode || ord?.paymentMode || '').toUpperCase();
    return mode === 'CASH' || mode === 'COD'
      ? acc + Number(ord?.pricing?.grandTotal ?? ord?.grandTotal ?? 0)
      : acc;
  }, 0);
  const netSettleable = earningsBalance - cashInHand;

  const filterCounts = useMemo(() => {
    let earn = 0;
    let cash = 0;
    let adj = 0;
    for (const tx of transactions) {
      if (tx.source === 'DELIVERY_COMMISSION') earn += 1;
      else if (tx.source === 'COD_CASH_COLLECTION') cash += 1;
      else adj += 1;
    }
    return { ALL: transactions.length, EARNINGS: earn, CASH: cash, ADJUSTMENTS: adj };
  }, [transactions]);

  const filteredTransactions = useMemo(() => {
    if (filter === 'ALL') return transactions;
    if (filter === 'EARNINGS') {
      return transactions.filter((tx) => tx.source === 'DELIVERY_COMMISSION');
    }
    if (filter === 'CASH') {
      return transactions.filter((tx) => tx.source === 'COD_CASH_COLLECTION');
    }
    return transactions.filter(
      (tx) => tx.source !== 'DELIVERY_COMMISSION' && tx.source !== 'COD_CASH_COLLECTION',
    );
  }, [transactions, filter]);

  if (loading && !wallet && !analytics) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={theme.colors.brandPrimary} size="large" />
        <Text style={styles.loadingText}>Loading wallet ledger...</Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => loadWalletData(true)}
          colors={[theme.colors.brandPrimary]}
          tintColor={theme.colors.brandPrimary}
        />
      }
    >
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.headerMicro}>PARTNER LEDGER</Text>
          <Text style={styles.pageTitle}>Wallet & Payouts</Text>
        </View>
        <View style={styles.currencyBadge}>
          <Text style={styles.currencyBadgeText}>{earnings.currency || 'INR'}</Text>
        </View>
      </View>

      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText}>{error}</Text>
          <TouchableOpacity onPress={() => loadWalletData(false)} style={styles.retryBtn}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Dark Hero Earnings Card (#18181B) */}
      <View style={styles.heroCard}>
        <View style={styles.heroTopRow}>
          <Text style={styles.heroMicroLabel}>EARNINGS BALANCE</Text>
          <View style={styles.livePill}>
            <View style={styles.liveDot} />
            <Text style={styles.livePillText}>LIVE</Text>
          </View>
        </View>

        <Text style={styles.heroAmount}>{formatCurrency(earningsBalance)}</Text>

        <View style={styles.heroStatsBar}>
          <View style={styles.heroStatItem}>
            <Text style={styles.heroStatLabel}>Total Distance</Text>
            <Text style={styles.heroStatValue}>{totalDistanceKm.toFixed(1)} km</Text>
          </View>
          <View style={styles.heroStatDivider} />
          <View style={styles.heroStatItem}>
            <Text style={styles.heroStatLabel}>Per Km Rate</Text>
            <Text style={styles.heroStatValue}>₹{perKmRate}</Text>
          </View>
          <View style={styles.heroStatDivider} />
          <View style={styles.heroStatItem}>
            <Text style={styles.heroStatLabel}>Deliveries</Text>
            <Text style={styles.heroStatValue}>{totalDeliveries}</Text>
          </View>
        </View>
      </View>

      {/* Quick Summary KPI Strip */}
      <View style={styles.kpiRow}>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>ONLINE EARNINGS</Text>
          <Text style={styles.kpiValue}>{formatCurrency(totalOnlineEarnings)}</Text>
        </View>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>COD COMMISSION</Text>
          <Text style={styles.kpiValue}>{formatCurrency(totalCODCommissionEarnings)}</Text>
        </View>
      </View>

      <View style={styles.kpiRow}>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>TOTAL CREDITED</Text>
          <Text style={styles.kpiValue}>{formatCurrency(totalCredited)}</Text>
        </View>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>TOTAL DEBITED</Text>
          <Text style={styles.kpiValue}>{formatCurrency(totalDebited)}</Text>
        </View>
      </View>

      {activeOrders.length > 0 && (
        <View style={styles.activeBanner}>
          <Text style={styles.activeBannerTitle}>
            {activeOrders.length} Active {activeOrders.length === 1 ? 'Delivery' : 'Deliveries'} In Progress
          </Text>
          {activeCodTotal > 0 && (
            <Text style={styles.activeBannerSub}>
              Expected COD: {formatCurrency(activeCodTotal)}
            </Text>
          )}
        </View>
      )}

      {/* Light Cash in Hand & Settlement Card */}
      <View style={styles.cashCard}>
        <View style={styles.cashHeaderRow}>
          <View>
            <Text style={styles.cashMicro}>CASH IN HAND (COD)</Text>
            <Text style={styles.cashAmount}>{formatCurrency(cashInHand)}</Text>
          </View>
          <View style={styles.cashIconWrap}>
            <MoneyIcon size={22} color={theme.colors.brandPrimary} />
          </View>
        </View>

        <View style={styles.cashGrid}>
          <View style={styles.cashStatBox}>
            <Text style={styles.cashStatLabel}>Total Collected</Text>
            <Text style={styles.cashStatValue}>{formatCurrency(totalCashCollected)}</Text>
          </View>
          <View style={styles.cashStatDivider} />
          <View style={styles.cashStatBox}>
            <Text style={styles.cashStatLabel}>Cash Orders</Text>
            <Text style={styles.cashStatValue}>{cashOrderCount}</Text>
          </View>
          <View style={styles.cashStatDivider} />
          <View style={styles.cashStatBox}>
            <Text style={styles.cashStatLabel}>Online Orders</Text>
            <Text style={styles.cashStatValue}>{onlineOrderCount}</Text>
          </View>
        </View>

        <View
          style={[
            styles.netStrip,
            cashInHand > 0 ? styles.netStripWarn : styles.netStripClear,
          ]}
        >
          <Text
            style={[
              styles.netStripLabel,
              cashInHand > 0 ? styles.netStripLabelWarn : styles.netStripLabelClear,
            ]}
          >
            {cashInHand > 0
              ? 'Net Payout (After COD Liability)'
              : 'No Pending COD Cash Liability'}
          </Text>
          <Text
            style={[
              styles.netStripValue,
              cashInHand > 0 ? styles.netStripLabelWarn : styles.netStripLabelClear,
            ]}
          >
            {formatCurrency(netSettleable)}
          </Text>
        </View>
      </View>

      {/* Settlements & Payouts History */}
      {settlements.length > 0 && (
        <>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Settlements & Payouts</Text>
            <Text style={styles.sectionCount}>{settlements.length} cycles</Text>
          </View>
          <View style={styles.txList}>
            {settlements.map((s: any, idx: number) => {
              const isPaid = s.status === 'PAID';
              const isFailed = s.status === 'FAILED';
              const isCashCollection = s.settlementDirection === 'CASH_COLLECTION' || Number(s.cashCollectedAmount) > 0 || Number(s.metrics?.netPayout) < 0;
              const methodLabel = s.paymentMethod === 'RAZORPAY' ? 'Razorpay Auto' : (s.paymentMethod || 'Manual');
              const displayAmt = isCashCollection
                ? Number(s.cashCollectedAmount || Math.abs(s.metrics?.netPayout || 0))
                : Number(s.metrics?.netPayout || 0);
              return (
                <View
                  key={s._id || s.settlementId || idx}
                  style={[styles.txRow, idx === settlements.length - 1 && styles.txLastWrap]}
                >
                  <View style={styles.txBody}>
                    <Text style={styles.txDesc} numberOfLines={1}>
                      {s.settlementId} · {isCashCollection ? `COD Cash (${methodLabel})` : methodLabel}
                    </Text>
                    <Text style={styles.txMeta} numberOfLines={1}>
                      {s.status}
                      {s.transactionReference ? ` · Ref: ${s.transactionReference}` : ''}
                      {Number(s.carryForwardAmount) > 0 ? ` · Carry-Fwd: ${formatCurrency(s.carryForwardAmount)}` : ''}
                      {s.payoutAdjustmentMode === 'OVERRIDE' ? ' · Adjusted' : ''}
                    </Text>
                  </View>
                  <View style={styles.txRight}>
                    <Text style={[styles.txAmount, { color: isCashCollection ? theme.colors.brandPrimary : isPaid ? theme.colors.success : isFailed ? '#EF4444' : theme.colors.ink900 }]}>
                      {isCashCollection ? `-${formatCurrency(displayAmt)}` : formatCurrency(displayAmt)}
                    </Text>
                    <Text style={styles.txSubAmount}>{isCashCollection ? 'Cash Collected' : s.status}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        </>
      )}

      {/* Transaction Ledger */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Transaction History</Text>
        <Text style={styles.sectionCount}>{transactions.length} loaded</Text>
      </View>

      {/* Filter Chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
      >
        {(
          [
            { key: 'ALL', label: 'All' },
            { key: 'EARNINGS', label: 'Earnings' },
            { key: 'CASH', label: 'Cash COD' },
            { key: 'ADJUSTMENTS', label: 'Adjustments' },
          ] as { key: TxFilter; label: string }[]
        ).map((tab) => {
          const active = filter === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              onPress={() => setFilter(tab.key)}
              activeOpacity={0.8}
              style={[styles.filterChip, active && styles.filterChipActive]}
            >
              <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                {tab.label} ({filterCounts[tab.key]})
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {filteredTransactions.length === 0 ? (
        <View style={styles.emptyBox}>
          <DocumentTextIcon size={38} color={theme.colors.ink400} />
          <Text style={styles.emptyTitle}>No transactions found</Text>
          <Text style={styles.emptyText}>
            {filter === 'ALL'
              ? 'Completed deliveries and COD entries will appear here.'
              : 'No entries match the selected filter.'}
          </Text>
        </View>
      ) : (
        <View style={styles.txList}>
          {filteredTransactions.map((tx: any, idx: number) => (
            <View
              key={tx._id || `${tx.source}-${tx.createdAt}-${idx}`}
              style={idx === filteredTransactions.length - 1 ? styles.txLastWrap : undefined}
            >
              <TxRow tx={tx} />
            </View>
          ))}
        </View>
      )}

      {hasMore && (
        <TouchableOpacity
          style={styles.loadMoreBtn}
          onPress={handleLoadMore}
          disabled={loadingMore}
          activeOpacity={0.8}
        >
          {loadingMore ? (
            <ActivityIndicator color={theme.colors.brandPrimary} size="small" />
          ) : (
            <Text style={styles.loadMoreText}>Load More Transactions</Text>
          )}
        </TouchableOpacity>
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
    gap: 10,
  },
  loadingText: { fontSize: 13, fontWeight: '600', color: theme.colors.ink500 },

  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 20,
    marginBottom: 16,
  },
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
  currencyBadge: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
  },
  currencyBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    color: theme.colors.brandPrimary,
  },

  errorBanner: {
    marginHorizontal: 20,
    marginBottom: 14,
    padding: 12,
    borderRadius: 14,
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  errorBannerText: { flex: 1, fontSize: 12, fontWeight: '600', color: theme.colors.brandPrimary },
  retryBtn: {
    backgroundColor: theme.colors.brandPrimary,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  retryBtnText: { color: theme.colors.white, fontSize: 12, fontWeight: '800' },

  heroCard: {
    marginHorizontal: 20,
    marginBottom: 12,
    borderRadius: 20,
    padding: 20,
    backgroundColor: theme.colors.dark,
    ...theme.shadow.card,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  heroMicroLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: theme.colors.brandRedLight,
    letterSpacing: 0.8,
  },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: theme.colors.darkElevated,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: theme.colors.success,
  },
  livePillText: { fontSize: 10, fontWeight: '800', color: theme.colors.white },
  heroAmount: {
    color: theme.colors.white,
    fontSize: 34,
    fontWeight: '900',
    marginBottom: 16,
  },
  heroStatsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.darkElevated,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 8,
  },
  heroStatItem: { flex: 1, alignItems: 'center' },
  heroStatDivider: { width: 1, height: 24, backgroundColor: 'rgba(255,255,255,0.12)' },
  heroStatLabel: { fontSize: 10, fontWeight: '600', color: theme.colors.ink400 },
  heroStatValue: { fontSize: 14, fontWeight: '800', color: theme.colors.white, marginTop: 3 },

  kpiRow: {
    flexDirection: 'row',
    gap: 10,
    marginHorizontal: 20,
    marginBottom: 12,
  },
  kpiCard: {
    flex: 1,
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.colors.line,
  },
  kpiLabel: { fontSize: 10, fontWeight: '800', color: theme.colors.ink500, letterSpacing: 0.5 },
  kpiValue: { fontSize: 17, fontWeight: '900', color: theme.colors.ink900, marginTop: 4 },

  cashCard: {
    marginHorizontal: 20,
    marginBottom: 20,
    borderRadius: 20,
    padding: 18,
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.line,
    ...theme.shadow.card,
  },
  cashHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  cashMicro: { fontSize: 11, fontWeight: '800', color: theme.colors.ink500, letterSpacing: 0.6 },
  cashAmount: { fontSize: 28, fontWeight: '900', color: theme.colors.ink900, marginTop: 2 },
  cashIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: theme.colors.brandPrimarySoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cashGrid: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.brandCanvasDark,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
  },
  cashStatBox: { flex: 1, alignItems: 'center' },
  cashStatDivider: { width: 1, height: 24, backgroundColor: theme.colors.line },
  cashStatLabel: { fontSize: 10, fontWeight: '600', color: theme.colors.ink500 },
  cashStatValue: { fontSize: 14, fontWeight: '800', color: theme.colors.ink900, marginTop: 3 },

  netStrip: {
    marginTop: 12,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  netStripWarn: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
  },
  netStripClear: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  netStripLabel: { fontSize: 12, fontWeight: '700' },
  netStripValue: { fontSize: 13, fontWeight: '900' },
  netStripLabelWarn: { color: theme.colors.brandPrimary },
  netStripLabelClear: { color: theme.colors.success },

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 20,
    marginBottom: 10,
  },
  sectionTitle: { fontSize: 19, fontWeight: '900', color: theme.colors.ink900 },
  sectionCount: { fontSize: 12, fontWeight: '700', color: theme.colors.ink500 },

  filterRow: { paddingHorizontal: 20, gap: 8, marginBottom: 14 },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.line,
  },
  filterChipActive: {
    backgroundColor: theme.colors.brandPrimary,
    borderColor: theme.colors.brandPrimary,
  },
  filterChipText: { fontSize: 12, fontWeight: '700', color: theme.colors.ink700 },
  filterChipTextActive: { color: theme.colors.white },

  txList: {
    backgroundColor: theme.colors.white,
    marginHorizontal: 20,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.colors.line,
    overflow: 'hidden',
  },
  txLastWrap: { borderBottomWidth: 0 },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 15,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineLight,
  },
  txIconBadge: {
    width: 42,
    height: 42,
    borderRadius: 13,
    justifyContent: 'center',
    alignItems: 'center',
  },
  txBadgeCash: { backgroundColor: theme.colors.brandPrimarySoft },
  txBadgeCommission: { backgroundColor: '#DCFCE7' },
  txBadgeNeutral: { backgroundColor: theme.colors.lineLight },
  txBody: { flex: 1, marginLeft: 12, marginRight: 8 },
  txTopLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  txDesc: { flexShrink: 1, fontSize: 14, fontWeight: '700', color: theme.colors.ink900 },
  surgeTag: {
    backgroundColor: theme.colors.brandPrimarySoft,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  surgeTagText: { fontSize: 10, fontWeight: '800', color: theme.colors.brandPrimary },
  otpTag: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  otpTagText: { fontSize: 10, fontWeight: '800', color: theme.colors.success },
  activeBanner: {
    marginHorizontal: 20,
    marginBottom: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  activeBannerTitle: { fontSize: 12, fontWeight: '800', color: theme.colors.brandPrimary },
  activeBannerSub: { fontSize: 12, fontWeight: '800', color: theme.colors.ink900 },
  txMeta: { fontSize: 12, color: theme.colors.ink500, marginTop: 2 },
  txSubMeta: { fontSize: 11, color: theme.colors.ink400, marginTop: 2, fontWeight: '600' },
  txRight: { alignItems: 'flex-end' },
  txAmount: { fontSize: 15, fontWeight: '900' },
  txSubAmount: { fontSize: 11, color: theme.colors.ink500, marginTop: 2, fontWeight: '600' },

  emptyBox: {
    alignItems: 'center',
    paddingVertical: 42,
    paddingHorizontal: 24,
    marginHorizontal: 20,
    backgroundColor: theme.colors.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.colors.line,
  },
  emptyTitle: { fontSize: 15, fontWeight: '800', color: theme.colors.ink900, marginTop: 10 },
  emptyText: {
    color: theme.colors.ink500,
    marginTop: 4,
    fontSize: 13,
    fontWeight: '500',
    textAlign: 'center',
  },

  loadMoreBtn: {
    marginHorizontal: 20,
    marginTop: 12,
    paddingVertical: 13,
    borderRadius: 14,
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadMoreText: { fontSize: 13, fontWeight: '800', color: theme.colors.brandPrimary },
});
