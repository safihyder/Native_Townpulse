/**
 * OrderTrackingScreen.tsx — Modern Light Red & Light Black live order tracking
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  ScrollView,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import LeafletMap from '../../components/LeafletMap';
import { appConfig } from '../../config/appConfig';
import { cancelOrder } from '../../services/userApi';
import { useToast } from '../../context/ToastContext';
import { ChevronLeftIcon, ReceiptIcon } from '../../components/SvgIcons';
import { decodePolyline } from '../../utils/polyline';
import { theme } from '../../theme/tokens';

// ── Types ──────────────────────────────────────────────────────────────────────
interface OrderDoc {
  _id: string;
  orderId: string;
  status: string;
  statusHistory?: Array<{
    status?: string;
    timestamp?: string;
    updatedAt?: string;
    createdAt?: string;
  }>;
  items: {
    name: string;
    quantity: number;
    image?: string;
    variantName?: string;
    price?: number;
    finalPrice?: number;
    unitPrice?: number;
    itemTotal?: number;
    isPromoStored?: boolean;
    addons?: Array<{ name: string; price?: number; quantity?: number }>;
    pricing?: { finalPrice?: number; unitPrice?: number };
  }[];
  pricing: {
    itemsTotal?: number;
    taxTotal?: number;
    deliveryFee?: number;
    discountTotal?: number;
    grandTotal?: number;
  };
  payment: {
    mode: string;
    status: string;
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
  delivery?: {
    otpCode?: string;
    partner?: { name: string; phone: string; vehicleType?: string; photo?: string };
    routePreview?: {
      polyline?: string;
      origin?: { lat: number; lng: number };
      destination?: { lat: number; lng: number };
      etaMinutes?: number;
      roadDistanceKm?: number;
    };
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
  createdAt: string;
}

type Props = {
  order: OrderDoc;
  idToken: string;
  onBack: () => void;
};

const getStepProgress = (status: string) => {
  const s = (status || '').toUpperCase();
  if (['PLACED', 'CONFIRMED', 'ACCEPTED'].includes(s)) return 1;
  if (['PREPARING', 'READY_FOR_PICKUP'].includes(s)) return 2;
  if (['DISPATCHED', 'OUT_FOR_DELIVERY', 'ARRIVED'].includes(s)) return 3;
  if (s === 'DELIVERED') return 4;
  return 0;
};

export default function OrderTrackingScreen({ order: initialOrder, idToken, onBack }: Props) {
  const { showToast } = useToast();
  const { width: screenWidth } = useWindowDimensions();
  const [order, setOrder] = useState(initialOrder);
  const [cancelling, setCancelling] = useState(false);
  const [isMapInteracting, setIsMapInteracting] = useState(false);
  const [partnerLoc, setPartnerLoc] = useState<{ lat: number; lng: number } | null>(
    initialOrder.delivery?.tracking?.lastKnownLocation ?? null,
  );
  const [eta, setEta] = useState<number | null>(
    initialOrder.delivery?.tracking?.etaMinutes ?? null,
  );

  const upperStatus = (order.status || '').toUpperCase();
  const isCancelled = ['CANCELLED', 'CANCELED', 'REJECTED'].includes(upperStatus);
  const isActive = !isCancelled && upperStatus !== 'DELIVERED';

  const normalizeCoord = (c: any): { lat: number; lng: number } | null => {
    if (!c) return null;
    const lat = c.lat ?? c.latitude;
    const lng = c.lng ?? c.longitude;
    if (
      typeof lat === 'number' &&
      typeof lng === 'number' &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180 &&
      (lat !== 0 || lng !== 0)
    ) {
      return { lat, lng };
    }
    return null;
  };

  const pickup = normalizeCoord(order.fulfillment?.pickup?.coordinates);
  const customer = normalizeCoord(order.fulfillment?.address?.coordinates);
  const partnerNormalized = normalizeCoord(partnerLoc);

  const polylinePoints = useMemo(() => {
    const polyStr = order.delivery?.routePreview?.polyline;
    if (polyStr && !polyStr.includes('fallback')) {
      const pts = decodePolyline(polyStr);
      if (pts.length > 1) return pts;
    }
    return [];
  }, [order.delivery?.routePreview?.polyline]);

  const currentStep = getStepProgress(upperStatus);

  const getEtaTime = () => {
    if (!eta) return 'Soon';
    const d = new Date();
    d.setMinutes(d.getMinutes() + eta);
    return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
  };

  const getStepTime = (statuses: string[]) => {
    const history = order.statusHistory;
    if (!Array.isArray(history)) return '';
    const match = history.find(h => statuses.includes((h.status || '').toUpperCase()));
    const rawTs = match?.timestamp || match?.updatedAt || match?.createdAt;
    if (!rawTs) return '';
    const d = new Date(rawTs);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const handleShareOrderId = async () => {
    try {
      await Share.share({ message: `TownPulse Order #${order.orderId}` });
    } catch {
      showToast({ type: 'info', title: 'Order ID', body: `#${order.orderId}` });
    }
  };

  const refreshOrder = useCallback(async () => {
    try {
      const res = await fetch(`${appConfig.apiBaseUrl}/api/orders/${order.orderId}`, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const json = await res.json();
      if (json.success && json.order) {
        setOrder(json.order);
        if (json.order.delivery?.tracking?.lastKnownLocation) {
          setPartnerLoc(json.order.delivery.tracking.lastKnownLocation);
        }
        if (json.order.delivery?.tracking?.etaMinutes != null) {
          setEta(json.order.delivery.tracking.etaMinutes);
        }
      }
    } catch {
      // Ignore transient polling failures
    }
  }, [order.orderId, idToken]);

  useEffect(() => {
    refreshOrder();
  }, [refreshOrder]);

  const handleCancelOrder = () => {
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
              setCancelling(true);
              const targetId = order._id || order.orderId;
              const res = await cancelOrder(idToken, targetId, 'Customer cancelled before acceptance');
              if (res?.success) {
                showToast({
                  type: 'success',
                  title: 'Order Cancelled',
                  body: res.message || 'Your order has been cancelled successfully.',
                });
                setOrder(prev => ({
                  ...prev,
                  status: 'CANCELLED',
                  cancellation: {
                    isCancelled: true,
                    cancelledAt: new Date().toISOString(),
                    reasonCode: 'CANCELLED_BY_USER',
                    reason: 'Customer cancelled before acceptance',
                    refund: res?.payment?.refundStatus
                      ? {
                          eligible: res.payment.refundStatus !== 'NONE',
                          amount: res.payment.refundAmount,
                          status: res.payment.refundStatus,
                        }
                      : prev.cancellation?.refund,
                  },
                }));
              } else {
                throw new Error(res?.message || 'Failed to cancel order');
              }
            } catch (err: any) {
              showToast({
                type: 'error',
                title: 'Cannot Cancel Order',
                body: err.message || 'Restaurant may have already accepted the order.',
              });
              refreshOrder();
            } finally {
              setCancelling(false);
            }
          },
        },
      ],
    );
  };

  useEffect(() => {
    if (!isActive) return;
    let socketIo: any = null;

    const connectSocket = async () => {
      try {
        const { io } = require('socket.io-client');
        socketIo = io(appConfig.apiBaseUrl, {
          transports: ['websocket', 'polling'],
          auth: { token: idToken },
          reconnection: true,
          reconnectionDelay: 3000,
        });

        socketIo.on('connect', () => {
          socketIo.emit('join_order', { orderId: order.orderId });
        });

        socketIo.on('tracking_snapshot', (data: any) => {
          if (data?.partnerLocation) {
            setPartnerLoc({
              lat: data.partnerLocation.lat,
              lng: data.partnerLocation.lng,
            });
          }
          if (data?.etaMinutes != null) setEta(data.etaMinutes);
        });

        socketIo.on('order_updated', (data: any) => {
          if (data?.orderId === order.orderId) {
            refreshOrder();
          }
        });

        socketIo.on('order_status_updated', (data: any) => {
          if (data?.orderId === order.orderId) {
            if (data?.reason || data?.reasonCode) {
              setOrder(prev => ({
                ...prev,
                status: data.status || prev.status,
                cancellation: {
                  ...prev.cancellation,
                  isCancelled: true,
                  ...(data.reason ? { reason: data.reason } : {}),
                  ...(data.reasonCode ? { reasonCode: data.reasonCode } : {}),
                },
              }));
            }
            refreshOrder();
          }
        });
      } catch (err) {
        console.log('[Socket.IO] Order tracking connection error:', err);
      }
    };

    connectSocket();
    return () => {
      socketIo?.disconnect();
    };
  }, [isActive, order.orderId, refreshOrder, idToken]);

  useEffect(() => {
    if (!isActive) return;
    const interval = setInterval(refreshOrder, 15000);
    return () => clearInterval(interval);
  }, [isActive, refreshOrder]);

  const getStatusText = (status: string) => {
    switch (status) {
      case 'PLACED':
        return 'Order Placed';
      case 'CONFIRMED':
        return 'Restaurant Confirmed!';
      case 'ACCEPTED':
        return 'Restaurant Accepted Order';
      case 'PREPARING':
        return 'Preparing Your Food...';
      case 'READY_FOR_PICKUP':
        return 'Ready for Pickup';
      case 'DISPATCHED':
      case 'OUT_FOR_DELIVERY':
        return 'Delivery Partner On the Way';
      case 'ARRIVED':
        return 'Partner Arrived at Location';
      case 'DELIVERED':
        return 'Order Delivered Successfully';
      case 'CANCELLED':
      case 'CANCELED':
        return 'Order Cancelled';
      case 'REJECTED':
        return 'Order Rejected';
      default:
        return 'Processing...';
    }
  };

  const partner = order.delivery?.partner;

  return (
    <View style={st.root}>
      <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />

      {/* Floating Back Button */}
      <TouchableOpacity
        onPress={onBack}
        style={st.backBtn}
        activeOpacity={0.8}
        hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
      >
        <ChevronLeftIcon size={20} color={theme.colors.ink900} />
      </TouchableOpacity>

      <ScrollView
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={false}
        bounces={false}
        scrollEnabled={!isMapInteracting}
      >
        {/* ── Map or Takeaway Hero ─────────────────────────────────────── */}
        {order.fulfillment?.type === 'DELIVERY' ? (
          <View style={st.mapWrap}>
            <LeafletMap
              partnerCoords={
                partnerNormalized
                  ? { latitude: partnerNormalized.lat, longitude: partnerNormalized.lng }
                  : null
              }
              pickupCoords={pickup}
              dropoffCoords={customer}
              routeOrigin={partnerNormalized ?? pickup}
              routeDestination={customer}
              polylinePoints={polylinePoints}
              bottomPadding={300}
              onTouchStateChange={setIsMapInteracting}
            />

            {!partnerLoc && isActive && !order.delivery?.routePreview?.polyline && (
              <View style={st.mapOverlay}>
                <Text style={st.mapOverlayText}>Waiting for delivery partner location…</Text>
              </View>
            )}
          </View>
        ) : (
          <View style={st.takeawayHero}>
            <View style={st.takeawayBadge}>
              <Text style={st.takeawayBadgeText}>{order.fulfillment?.type || 'TAKEAWAY'}</Text>
            </View>
            <Text style={st.takeawayTitle}>Live Order Status</Text>
          </View>
        )}

        {/* ── Overlapping Sheet Card ───────────────────────────────────── */}
        <View style={st.floatingCard}>
          {isActive && (
            <View style={st.etaPillContainer}>
              <View style={st.etaPill}>
                <Text style={st.etaPillText}>Est. Time {getEtaTime()}</Text>
              </View>
            </View>
          )}

          <Text style={[st.statusTitle, isCancelled && { color: theme.colors.brandPrimary }]}>
            {getStatusText(upperStatus)}
          </Text>

          {/* Cancellation Reason & Refund Card */}
          {isCancelled && (() => {
            const reasonCodeMap: Record<string, string> = {
              RESTAURANT_ACCEPT_TIMEOUT: 'Restaurant did not accept the order in time.',
              ORDER_EXPIRED_12H: 'Order expired after 12 hours without completion.',
              CANCELLED_BY_USER: 'Order was cancelled by you.',
              RESTAURANT_REJECTED: 'Restaurant was unable to accept your order.',
            };
            const code = order.cancellation?.reasonCode || '';
            const reasonText =
              order.cancellation?.reason ||
              order.payment?.refundReason ||
              reasonCodeMap[code] ||
              (code ? code.replace(/_/g, ' ') : 'This order was cancelled.');
            const refundStatus = order.cancellation?.refund?.status || order.payment?.refundStatus;
            const refundAmount = order.cancellation?.refund?.amount ?? order.payment?.refundedAmount;
            const cancelledAt = order.cancellation?.cancelledAt
              ? new Date(order.cancellation.cancelledAt).toLocaleString([], {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })
              : '';

            return (
              <View style={st.cancelReasonCard}>
                <Text style={st.cancelReasonLabel}>CANCELLATION REASON</Text>
                <Text style={st.cancelReasonText}>{reasonText}</Text>
                {!!cancelledAt && <Text style={st.cancelReasonTime}>Cancelled on {cancelledAt}</Text>}
                {refundStatus && refundStatus !== 'NONE' && (
                  <View style={st.refundPill}>
                    <Text style={st.refundPillText}>
                      Refund: {refundStatus}
                      {refundAmount ? ` (₹${refundAmount})` : ''}
                    </Text>
                  </View>
                )}
              </View>
            );
          })()}

          {/* Horizontal Timeline */}
          {!isCancelled && (
            <View style={st.timelineRow}>
              <View style={st.stepNode}>
                <View style={[st.circle, currentStep >= 1 && st.circleActive]}>
                  {currentStep >= 1 ? <Text style={st.checkIcon}>✓</Text> : null}
                </View>
                <Text style={[st.stepText, currentStep >= 1 && st.stepTextActive]}>Confirmed</Text>
                {!!getStepTime(['PLACED', 'CONFIRMED', 'ACCEPTED']) && (
                  <Text style={st.stepTime}>{getStepTime(['PLACED', 'CONFIRMED', 'ACCEPTED'])}</Text>
                )}
              </View>

              <View style={[st.line, currentStep >= 2 && st.lineActive]} />

              <View style={st.stepNode}>
                <View style={[st.circle, currentStep >= 2 && st.circleActive]}>
                  {currentStep >= 2 ? <Text style={st.checkIcon}>✓</Text> : null}
                </View>
                <Text style={[st.stepText, currentStep >= 2 && st.stepTextActive]}>Preparing</Text>
                {!!getStepTime(['PREPARING', 'READY_FOR_PICKUP']) && (
                  <Text style={st.stepTime}>{getStepTime(['PREPARING', 'READY_FOR_PICKUP'])}</Text>
                )}
              </View>

              <View style={[st.line, currentStep >= 3 && st.lineActive]} />

              <View style={st.stepNode}>
                <View style={[st.circle, currentStep >= 3 && st.circleActive]}>
                  {currentStep >= 3 ? <Text style={st.checkIcon}>✓</Text> : null}
                </View>
                <Text style={[st.stepText, currentStep >= 3 && st.stepTextActive]}>On the way</Text>
                {!!getStepTime(['DISPATCHED', 'OUT_FOR_DELIVERY', 'ARRIVED']) && (
                  <Text style={st.stepTime}>
                    {getStepTime(['DISPATCHED', 'OUT_FOR_DELIVERY', 'ARRIVED'])}
                  </Text>
                )}
              </View>

              <View style={[st.line, currentStep >= 4 && st.lineActive]} />

              <View style={st.stepNode}>
                <View style={[st.circle, currentStep >= 4 && st.circleActive]}>
                  {currentStep >= 4 ? <Text style={st.checkIcon}>✓</Text> : null}
                </View>
                <Text style={[st.stepText, currentStep >= 4 && st.stepTextActive]}>Delivered</Text>
                {!!getStepTime(['DELIVERED']) && (
                  <Text style={st.stepTime}>{getStepTime(['DELIVERED'])}</Text>
                )}
              </View>
            </View>
          )}

          {/* Delivery Partner */}
          {partner && (
            <View style={st.driverCard}>
              <Text style={st.sectionLabel}>DELIVERY PARTNER</Text>
              <View style={st.driverRow}>
                <View style={st.driverAvatar}>
                  {partner.photo ? (
                    <Image source={{ uri: partner.photo }} style={st.driverAvatarImg} />
                  ) : (
                    <Text style={st.driverAvatarInitial}>
                      {(partner.name || 'D')[0].toUpperCase()}
                    </Text>
                  )}
                </View>
                <View style={st.driverDetails}>
                  <Text style={st.driverName}>{partner.name}</Text>
                  <Text style={st.driverVehicle}>{partner.vehicleType || 'Delivery Partner'}</Text>
                </View>
                {partner.phone ? (
                  <View style={st.actionButtons}>
                    <TouchableOpacity
                      style={st.actionIcon}
                      onPress={() => Linking.openURL(`tel:${partner.phone}`)}
                    >
                      <Text style={{ fontSize: 16 }}>📞</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={st.actionIcon}
                      onPress={() => Linking.openURL(`sms:${partner.phone}`)}
                    >
                      <Text style={{ fontSize: 16 }}>💬</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}
              </View>
            </View>
          )}

          {/* OTP Box */}
          {order.delivery?.otpCode && isActive && (
            <View style={[st.otpCard, screenWidth < 390 && st.otpCardCompact]}>
              <View style={st.otpCopy}>
                <Text style={st.otpLabel}>DELIVERY OTP</Text>
                <Text style={st.otpHint} numberOfLines={1}>Share with partner at doorstep</Text>
              </View>
              <Text
                style={[st.otpDigit, screenWidth < 390 && st.otpDigitCompact]}
                numberOfLines={1}
              >
                {order.delivery.otpCode}
              </Text>
            </View>
          )}

          {/* Order ID Header */}
          <View style={st.orderHeaderRow}>
            <View style={st.orderIdLeft}>
              <ReceiptIcon size={17} color={theme.colors.brandPrimary} />
              <View>
                <Text style={st.orderLabel}>Order ID</Text>
                <Text style={st.orderIdValue}>#{order.orderId}</Text>
              </View>
            </View>
            <TouchableOpacity style={st.sharePill} onPress={handleShareOrderId} activeOpacity={0.8}>
              <Text style={st.sharePillText}>Share</Text>
            </TouchableOpacity>
          </View>

          {/* Items */}
          <View style={st.itemsList}>
            {(() => {
              const groups: Array<{ parent: any; comboChildren: any[]; freebieChildren: any[] }> = [];
              for (const it of order.items || []) {
                const nameStr = String(it?.name || '');
                const isComboChild = nameStr.startsWith('Combo Included:');
                const isFreebieChild = nameStr.startsWith('FREE:');
                const itTotal =
                  it.itemTotal ??
                  (it.pricing?.finalPrice ??
                    it.pricing?.unitPrice ??
                    it.finalPrice ??
                    it.unitPrice ??
                    it.price ??
                    0) * (it.quantity || 1);
                const isPromo =
                  Boolean(it?.isPromoStored) ||
                  ((isComboChild || isFreebieChild) && itTotal === 0);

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

              return groups.map(({ parent: item, comboChildren, freebieChildren }, i) => {
                const lineTotal =
                  item.itemTotal ??
                  (item.pricing?.finalPrice ??
                    item.pricing?.unitPrice ??
                    item.finalPrice ??
                    item.unitPrice ??
                    item.price ??
                    0) * item.quantity;
                return (
                  <View key={i} style={st.itemGroup}>
                    <View style={st.itemRow}>
                      <View style={st.itemImgWrap}>
                        {item.image ? (
                          <Image source={{ uri: item.image }} style={st.itemImg} />
                        ) : (
                          <Text style={st.itemImgLetter}>{(item.name || 'O')[0].toUpperCase()}</Text>
                        )}
                      </View>
                      <Text style={st.itemQty}>{item.quantity}×</Text>
                      <View style={st.itemInfo}>
                        <Text style={st.itemName} numberOfLines={2}>
                          {item.name}
                        </Text>
                        {item.variantName ? <Text style={st.itemVariant}>{item.variantName}</Text> : null}
                        {Array.isArray(item.addons) && item.addons.length > 0 ? (
                          <Text style={st.itemVariant} numberOfLines={2}>
                            + {item.addons.map((a: any) => `${a.quantity > 1 ? `${a.quantity}× ` : ''}${a.name}`).join(', ')}
                          </Text>
                        ) : null}
                      </View>
                      <Text style={st.itemPrice}>₹{lineTotal}</Text>
                    </View>
                    {freebieChildren.length > 0 && (
                      <View style={st.nestedList}>
                        {freebieChildren.map((fc: any, fi: number) => (
                          <Text key={fi} style={st.nestedFreebieText}>
                            🎁 Free {fc.quantity && fc.quantity > 1 ? `${fc.quantity}× ` : ''}
                            {fc.cleanName}
                          </Text>
                        ))}
                      </View>
                    )}
                    {comboChildren.length > 0 && (
                      <View style={st.nestedList}>
                        {comboChildren.map((cc: any, ci: number) => (
                          <Text key={ci} style={st.nestedComboText}>
                            ↳ {cc.quantity && cc.quantity > 1 ? `${cc.quantity}× ` : ''}
                            {cc.cleanName}
                          </Text>
                        ))}
                      </View>
                    )}
                  </View>
                );
              });
            })()}
          </View>

          {/* Payment & Total Summary */}
          <View style={st.summaryBox}>
            <View style={st.summaryRow}>
              <Text style={st.summaryLabel}>Payment Mode</Text>
              <Text style={st.summaryValue}>{order.payment?.mode || 'CASH'}</Text>
            </View>
            <View style={st.summaryRow}>
              <Text style={st.summaryTotalLabel}>Grand Total</Text>
              <Text style={st.summaryTotalValue}>
                ₹{order.pricing?.grandTotal ?? order.pricing?.itemsTotal ?? 0}
              </Text>
            </View>
          </View>

          {/* Cancel Order Section */}
          {upperStatus === 'PLACED' && (
            <View style={st.cancelSection}>
              <TouchableOpacity
                style={st.cancelBtn}
                onPress={handleCancelOrder}
                disabled={cancelling}
                activeOpacity={0.85}
              >
                {cancelling ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={st.cancelBtnText}>Cancel Order</Text>
                )}
              </TouchableOpacity>
              <Text style={st.cancelHintText}>
                You can cancel your order directly until the restaurant accepts it.
              </Text>
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.brandCanvasDark },

  backBtn: {
    position: 'absolute',
    top: 48,
    left: 16,
    zIndex: 10,
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: theme.colors.white,
    justifyContent: 'center',
    alignItems: 'center',
    ...theme.shadow.card,
  },

  mapWrap: { height: 420, width: '100%', position: 'relative' },
  mapOverlay: {
    position: 'absolute',
    top: 52,
    alignSelf: 'center',
    backgroundColor: theme.colors.dark,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  mapOverlayText: { fontSize: 12, color: '#FFFFFF', fontWeight: '700' },

  takeawayHero: {
    height: 170,
    backgroundColor: theme.colors.dark,
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: 32,
    gap: 8,
  },
  takeawayBadge: {
    backgroundColor: theme.colors.brandPrimarySoft,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
  },
  takeawayBadgeText: { color: theme.colors.brandPrimary, fontSize: 11, fontWeight: '900' },
  takeawayTitle: { color: '#FFFFFF', fontSize: 20, fontWeight: '900' },

  floatingCard: {
    backgroundColor: theme.colors.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    marginTop: -24,
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 40,
    minHeight: 420,
  },

  etaPillContainer: { alignItems: 'center', marginBottom: 12 },
  etaPill: {
    backgroundColor: theme.colors.dark,
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 999,
  },
  etaPillText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },

  statusTitle: {
    fontSize: 21,
    fontWeight: '900',
    color: theme.colors.ink900,
    textAlign: 'center',
    marginBottom: 22,
  },
  cancelReasonCard: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    borderRadius: 14,
    padding: 14,
    marginBottom: 20,
    gap: 4,
  },
  cancelReasonLabel: {
    color: theme.colors.brandPrimary,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  cancelReasonText: {
    color: theme.colors.ink900,
    fontSize: 13.5,
    fontWeight: '700',
    lineHeight: 19,
  },
  cancelReasonTime: {
    color: theme.colors.ink500,
    fontSize: 11.5,
    fontWeight: '600',
    marginTop: 2,
  },
  refundPill: {
    alignSelf: 'flex-start',
    marginTop: 6,
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  refundPillText: {
    color: theme.colors.brandPrimary,
    fontSize: 11,
    fontWeight: '800',
  },

  timelineRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 24,
    paddingHorizontal: 4,
  },
  stepNode: { alignItems: 'center', width: 64 },
  circle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: theme.colors.line,
    backgroundColor: theme.colors.white,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 6,
  },
  circleActive: {
    borderColor: theme.colors.brandPrimary,
    backgroundColor: theme.colors.brandPrimary,
  },
  checkIcon: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  stepText: { fontSize: 10.5, color: theme.colors.ink400, textAlign: 'center', fontWeight: '600' },
  stepTextActive: { color: theme.colors.ink900, fontWeight: '800' },
  stepTime: { fontSize: 9.5, color: theme.colors.brandPrimary, marginTop: 2, fontWeight: '700' },
  line: { flex: 1, height: 2, backgroundColor: theme.colors.lineLight, marginTop: 11, marginHorizontal: -10 },
  lineActive: { backgroundColor: theme.colors.brandPrimary },

  driverCard: {
    backgroundColor: theme.colors.brandCanvasDark,
    borderRadius: 16,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
  },
  sectionLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: theme.colors.ink500,
    letterSpacing: 0.6,
    marginBottom: 10,
  },
  driverRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  driverAvatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1.5,
    borderColor: theme.colors.brandPrimary,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  driverAvatarImg: { width: '100%', height: '100%' },
  driverAvatarInitial: { fontSize: 18, fontWeight: '900', color: theme.colors.brandPrimary },
  driverDetails: { flex: 1 },
  driverName: { fontSize: 15, fontWeight: '800', color: theme.colors.ink900 },
  driverVehicle: { fontSize: 12, color: theme.colors.ink500, fontWeight: '600', marginTop: 2 },
  actionButtons: { flexDirection: 'row', gap: 8 },
  actionIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.line,
    justifyContent: 'center',
    alignItems: 'center',
  },

  otpCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 16,
    marginBottom: 18,
  },
  otpCardCompact: { flexDirection: 'column', alignItems: 'stretch', gap: 8 },
  otpCopy: { flex: 1, flexShrink: 1 },
  otpLabel: { fontSize: 11, fontWeight: '900', color: theme.colors.brandPrimary, letterSpacing: 0.6 },
  otpHint: { fontSize: 11.5, color: theme.colors.ink500, fontWeight: '600', marginTop: 2 },
  otpDigit: {
    fontSize: 24,
    fontWeight: '900',
    color: theme.colors.ink900,
    letterSpacing: 4,
    flexShrink: 0,
    textAlign: 'right',
  },
  otpDigitCompact: { alignSelf: 'flex-end' },

  orderHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineLight,
  },
  orderIdLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  orderLabel: { fontSize: 11, color: theme.colors.ink500, fontWeight: '600' },
  orderIdValue: { fontSize: 14, fontWeight: '900', color: theme.colors.ink900 },
  sharePill: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  sharePillText: { fontSize: 11.5, fontWeight: '800', color: theme.colors.brandPrimary },

  itemsList: { gap: 12, marginBottom: 16 },
  itemGroup: { gap: 4 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  nestedList: { paddingLeft: 54, gap: 2 },
  nestedFreebieText: { fontSize: 12, fontWeight: '700', color: '#15803D' },
  nestedComboText: { fontSize: 12, fontWeight: '600', color: theme.colors.ink500 },
  itemImgWrap: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: theme.colors.brandPrimarySoft,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  itemImg: { width: '100%', height: '100%' },
  itemImgLetter: { fontSize: 17, fontWeight: '900', color: theme.colors.brandPrimary },
  itemQty: { fontSize: 13.5, fontWeight: '900', color: theme.colors.brandPrimary },
  itemInfo: { flex: 1 },
  itemName: { fontSize: 14, fontWeight: '700', color: theme.colors.ink900 },
  itemVariant: { fontSize: 11.5, color: theme.colors.ink500, marginTop: 1 },
  itemPrice: { fontSize: 14.5, fontWeight: '900', color: theme.colors.ink900 },

  summaryBox: {
    backgroundColor: theme.colors.brandCanvasDark,
    borderRadius: 14,
    padding: 14,
    gap: 8,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
  },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summaryLabel: { fontSize: 12.5, color: theme.colors.ink500, fontWeight: '600' },
  summaryValue: { fontSize: 12.5, color: theme.colors.ink900, fontWeight: '800' },
  summaryTotalLabel: { fontSize: 14.5, color: theme.colors.ink900, fontWeight: '900' },
  summaryTotalValue: { fontSize: 16, color: theme.colors.brandPrimary, fontWeight: '900' },

  cancelSection: {
    marginTop: 20,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: theme.colors.lineLight,
    alignItems: 'center',
  },
  cancelBtn: {
    backgroundColor: theme.colors.brandPrimary,
    paddingVertical: 14,
    borderRadius: 14,
    width: '100%',
    alignItems: 'center',
    ...theme.shadow.heavy,
  },
  cancelBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
  cancelHintText: {
    marginTop: 8,
    fontSize: 12,
    color: theme.colors.ink500,
    textAlign: 'center',
    fontWeight: '500',
  },
});
