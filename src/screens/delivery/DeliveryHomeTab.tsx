import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  Vibration,
  View,
  useWindowDimensions,
} from 'react-native';
import Geolocation from '@react-native-community/geolocation';
import LeafletMap from '../../components/LeafletMap';
import {
  ArrowRightCircleIcon,
  CheckCircleIcon,
  ClockIcon,
  LocationPinIcon,
  PhoneIcon,
  WarningIcon,
} from '../../components/SvgIcons';
import { appConfig } from '../../config/appConfig';
import { useToast } from '../../context/ToastContext';
import {
  acceptDispatch,
  completeDelivery,
  generateOrderQR,
  getDispatchFeed,
  getMyAnalytics,
  markArrivedAtCustomer,
  markArrivedAtPickup,
  markPickedUp,
  rejectDispatch,
  setDeliveryMode,
  updateLiveLocation,
} from '../../services/deliveryApi';
import {
  checkLocationServicesEnabled,
  getCurrentPosition,
  requestLocationPermission,
  watchCurrentPosition,
} from '../../services/locationService';
import { getFcmToken } from '../../services/notificationService';
import {
  startDeliveryLocationService,
  stopDeliveryLocationService,
} from '../../services/deliveryBackgroundLocation';
import { theme } from '../../theme/tokens';

type Mode = 'OFFLINE' | 'ONLINE_AVAILABLE' | 'ONLINE_BUSY' | 'PAUSED';

type Props = {
  idToken: string;
  partnerName: string;
  partnerUser?: any;
  mode: Mode;
  setMode: (m: Mode) => void;
  activeOrder: any;
  setActiveOrder: (order: any) => void;
  onNewDispatchArrived?: () => void;
};

const STAGE_LABELS: Record<string, string> = {
  ASSIGNED: 'Head to Restaurant',
  TO_PICKUP: 'On the way to pickup',
  AT_PICKUP: 'Arrived at restaurant',
  TO_CUSTOMER: 'On the way to customer',
  AT_CUSTOMER: 'Arrived at customer',
  DELIVERED: 'Delivered ✓',
};

export function DeliveryHomeTab({
  idToken,
  partnerName,
  partnerUser,
  mode,
  setMode,
  activeOrder,
  setActiveOrder,
  onNewDispatchArrived,
}: Props) {
  const { showToast } = useToast();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const modalWidth = Math.min(windowWidth - 32, 440);
  const modalPadding = windowWidth < 360 ? 16 : 24;
  const qrBoxSize = Math.max(150, Math.min(260, windowWidth - 96, windowHeight * 0.36));
  const qrImageScale = qrBoxSize / 260;
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const openGpsSettings = () => {
    if (Platform.OS === 'android') {
      Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS').catch(() =>
        Linking.openSettings(),
      );
    } else {
      Linking.openSettings();
    }
  };

  const [feed, setFeed] = useState<any[]>([]);
  const [riderStats, setRiderStats] = useState<{
    totalEarnings: number;
    totalDeliveries: number;
    totalDistanceKm: number;
    currentCashInHand: number;
  } | null>(null);
  const [deliveryApp, setDeliveryApp] = useState<any>(null);

  const [otpModalVisible, setOtpModalVisible] = useState(false);
  const [otpValue, setOtpValue] = useState('');
  const [paymentChoiceModalVisible, setPaymentChoiceModalVisible] = useState(false);
  const [qrModalVisible, setQrModalVisible] = useState(false);
  const [qrData, setQrData] = useState<{ qr_payload?: string; payment_amount?: number } | null>(null);
  const [qrShowFull, setQrShowFull] = useState(false);
  const [generatingQr, setGeneratingQr] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [locationRetry, setLocationRetry] = useState(0);
  const pulseAnim = useRef(new Animated.Value(1)).current;

  const [partnerCoords, setPartnerCoords] = useState<{ latitude: number; longitude: number } | null>(
    null,
  );
  const [partnerHeading, setPartnerHeading] = useState<number>(0);
  const gpsErrorCountRef = useRef(0);
  const latestCoordsRef = useRef<{ latitude: number; longitude: number; heading: number } | null>(
    null,
  );
  const lockedEarningsRef = useRef<{
    orderId: string;
    estimatedEarnings?: number;
    baseEarnings?: number;
    surgeBonus?: number;
  } | null>(null);

  const isTrackingActive = mode !== 'OFFLINE';

  useEffect(() => {
    if (Platform.OS !== 'android' || !isTrackingActive) return;

    startDeliveryLocationService(idToken).catch(error => {
      console.error('[DeliveryBackground] Could not start location service:', error);
      showToast({
        type: 'warning',
        title: 'Background tracking unavailable',
        body: 'Keep TownPulse open while online so nearby delivery requests can reach you.',
      });
    });

    return () => {
      stopDeliveryLocationService().catch(error => {
        console.error('[DeliveryBackground] Could not stop location service:', error);
      });
    };
  }, [idToken, isTrackingActive, showToast]);

  // Pulse animation for online indicator
  useEffect(() => {
    if (mode !== 'OFFLINE') {
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.25, duration: 800, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 1, duration: 800, useNativeDriver: true }),
        ]),
      ).start();
    } else {
      pulseAnim.setValue(1);
    }
  }, [mode, pulseAnim]);

  const fetchRiderMeta = useCallback(async () => {
    try {
      const [analyticsRes, appRes] = await Promise.all([
        getMyAnalytics(idToken).catch(() => null),
        fetch(`${appConfig.apiBaseUrl}/api/applications/mine`, {
          headers: { Authorization: `Bearer ${idToken}` },
        })
          .then(r => (r.ok ? r.json() : null))
          .catch(() => null),
      ]);

      if (analyticsRes?.analytics) {
        const a = analyticsRes.analytics;
        setRiderStats({
          totalEarnings: Number(a.totalEarnings ?? a.currentEarningsBalance ?? 0),
          totalDeliveries: Number(a.totalDeliveries ?? 0),
          totalDistanceKm: Number(a.totalDistanceKm ?? 0),
          currentCashInHand: Number(a.currentCashInHand ?? 0),
        });
      }

      const apps = Array.isArray(appRes?.applications)
        ? appRes.applications
        : Array.isArray(appRes?.data)
          ? appRes.data
          : [];
      const approvedDelivery = apps.find(
        (ap: any) => ap.type === 'delivery' && ap.status === 'approved',
      );
      if (approvedDelivery?.deliveryDetails) {
        setDeliveryApp(approvedDelivery.deliveryDetails);
      }
    } catch {
      // silent
    }
  }, [idToken]);

  useEffect(() => {
    fetchRiderMeta();
  }, [fetchRiderMeta]);

  // ─── Real GPS Watch — starts when partner is online ──────────────────────────
  useEffect(() => {
    if (mode === 'OFFLINE') {
      setPartnerCoords(null);
      setLocationError(null);
      return;
    }

    if (Platform.OS === 'ios') {
      Geolocation.setRNConfiguration({
        skipPermissionRequests: false,
        authorizationLevel: 'always',
      });
    }

    const watchId = watchCurrentPosition(
      coords => {
        const heading = coords.heading ?? 0;
        latestCoordsRef.current = { latitude: coords.latitude, longitude: coords.longitude, heading };
        setPartnerCoords({ latitude: coords.latitude, longitude: coords.longitude });
        setPartnerHeading(heading);
        setLocationError(null);
        gpsErrorCountRef.current = 0;
        updateLiveLocation(idToken, coords.latitude, coords.longitude, heading).catch(() => { });
      },
      error => {
        if (error.code === 2) {
          gpsErrorCountRef.current += 1;
          if (gpsErrorCountRef.current >= 3) {
            checkLocationServicesEnabled().then(enabled => {
              if (!enabled) {
                setLocationError('GPS is turned off. Please enable it.');
                setMode('OFFLINE');
                setDeliveryMode(idToken, 'OFFLINE').catch(() => { });
                showToast({
                  type: 'warning',
                  title: 'Offline',
                  body: 'GPS was turned off. You are now offline.',
                });
                openGpsSettings();
              }
            });
          }
        } else if (error.code === 1) {
          setLocationError('Location permission denied. Please allow precise location.');
          setMode('OFFLINE');
          setDeliveryMode(idToken, 'OFFLINE').catch(() => { });
          showToast({
            type: 'warning',
            title: 'Offline',
            body: 'Location permission denied. You are now offline.',
          });
          Linking.openSettings();
        }
      },
    );

    const sendLocationHeartbeat = async () => {
      try {
        const fresh = await getCurrentPosition().catch(() => null);
        if (fresh) {
          const heading = latestCoordsRef.current?.heading ?? 0;
          latestCoordsRef.current = { latitude: fresh.latitude, longitude: fresh.longitude, heading };
          setPartnerCoords({ latitude: fresh.latitude, longitude: fresh.longitude });
          setPartnerHeading(heading);
          await updateLiveLocation(idToken, fresh.latitude, fresh.longitude, heading);
          return;
        }
        if (latestCoordsRef.current) {
          const { latitude, longitude, heading } = latestCoordsRef.current;
          await updateLiveLocation(idToken, latitude, longitude, heading);
        }
      } catch {
        // silent
      }
    };

    const pingInterval = setInterval(sendLocationHeartbeat, 25000);

    return () => {
      Geolocation.clearWatch(watchId);
      clearInterval(pingInterval);
    };
  }, [mode, idToken, locationRetry, setMode, showToast]);

  const fetchFeed = useCallback(async () => {
    if (mode === 'OFFLINE') return;
    try {
      const data = await getDispatchFeed(idToken);
      if (data?.activeOrder) {
        const ao = data.activeOrder;
        if (mode !== 'ONLINE_BUSY') {
          setMode('ONLINE_BUSY');
        }
        const backendLocked = ao.delivery?.lockedEarnings;
        const refLocked =
          lockedEarningsRef.current?.orderId === ao.orderId ? lockedEarningsRef.current : null;
        const resolvedEarnings =
          backendLocked?.total ??
          (refLocked?.estimatedEarnings != null &&
            (ao.estimatedEarnings == null || Number(ao.estimatedEarnings) < Number(refLocked.estimatedEarnings))
            ? refLocked.estimatedEarnings
            : ao.estimatedEarnings);
        const resolvedSurge = backendLocked?.surgeBonus ?? ao.surgeBonus ?? refLocked?.surgeBonus;
        const mergedOrder = {
          ...ao,
          ...(resolvedEarnings !== undefined ? { estimatedEarnings: resolvedEarnings } : {}),
          ...(resolvedSurge !== undefined ? { surgeBonus: resolvedSurge } : {}),
        };
        const currentLock = activeOrder?.delivery?.lockedEarnings;
        const lockChanged =
          !!backendLocked &&
          (!currentLock ||
            Number(backendLocked.total) !== Number(currentLock.total) ||
            Number(backendLocked.baseEarnings) !== Number(currentLock.baseEarnings) ||
            Number(backendLocked.surgeBonus) !== Number(currentLock.surgeBonus));
        if (!activeOrder || activeOrder.orderId !== ao.orderId || lockChanged) {
          setActiveOrder(mergedOrder);
        }
      } else if (activeOrder) {
        lockedEarningsRef.current = null;
        setActiveOrder(null);
      }

      const rawFeedArray = Array.isArray(data?.notifications)
        ? data.notifications
        : Array.isArray(data?.orders)
          ? data.orders
          : Array.isArray(data)
            ? data
            : [];

      const MAX_DISPATCH_RANGE_KM = 15;
      const seenOrderIds = new Set<string>();
      const newFeedArray = rawFeedArray.filter((item: any) => {
        const dist = Number(item.roadDistanceKm ?? item.distanceKm);
        if (!isNaN(dist) && dist > MAX_DISPATCH_RANGE_KM) return false;
        const oid = item.orderId || item.orderCode || item._id || item.id;
        if (oid) {
          const key = String(oid);
          if (seenOrderIds.has(key)) return false;
          seenOrderIds.add(key);
        }
        return true;
      });

      setFeed(prevFeed => {
        if (newFeedArray.length > prevFeed.length && prevFeed.length > 0) {
          Vibration.vibrate([0, 500, 200, 500]);
          showToast({ type: 'info', title: 'New Order', body: 'A new delivery request just arrived!' });
          onNewDispatchArrived?.();
        } else if (
          newFeedArray.length === 1 &&
          prevFeed.length === 0 &&
          !activeOrder &&
          mode === 'ONLINE_AVAILABLE'
        ) {
          Vibration.vibrate([0, 500, 200, 500]);
          showToast({ type: 'info', title: 'New Order', body: 'A new delivery request is waiting!' });
          onNewDispatchArrived?.();
        }
        return newFeedArray;
      });
    } catch {
      // silent
    }
  }, [idToken, mode, activeOrder, setActiveOrder, setMode, showToast, onNewDispatchArrived]);

  useEffect(() => {
    getFcmToken().then(token => {
      if (token) {
        fetch(`${appConfig.apiBaseUrl}/api/auth/fcm-token`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
          body: JSON.stringify({ token }),
        }).catch(() => { });
      }
    });

    fetchFeed();
    const interval = setInterval(fetchFeed, 15000);

    const { DeviceEventEmitter } = require('react-native');
    const dispatchSub = DeviceEventEmitter.addListener('tp:new_dispatch', () => {
      Vibration.vibrate([0, 500, 200, 500]);
      showToast({ type: 'info', title: 'New Order', body: 'A new delivery request just arrived!' });
      onNewDispatchArrived?.();
      fetchFeed();
    });

    let socketIo: any = null;
    const connectSocket = async () => {
      try {
        const { io } = require('socket.io-client');
        const { getFreshFirebaseIdToken } = require('../../services/firebaseAuth');
        let token: string | null = null;
        try {
          token = await getFreshFirebaseIdToken();
        } catch {
          // ignore
        }

        socketIo = io(appConfig.apiBaseUrl, {
          transports: ['websocket', 'polling'],
          auth: token ? { token } : undefined,
          reconnection: true,
          reconnectionDelay: 3000,
        });

        socketIo.on('incoming_dispatch', () => {
          Vibration.vibrate([0, 500, 200, 500]);
          showToast({ type: 'info', title: 'New Order', body: 'A new delivery request just arrived!' });
          onNewDispatchArrived?.();
          fetchFeed();
        });

        socketIo.on('delivery_order_assigned', (payload: { orderId?: string }) => {
          Vibration.vibrate([0, 700, 250, 700]);
          showToast({
            type: 'success',
            title: 'Order Assigned',
            body: payload?.orderId
              ? `Order ${payload.orderId} has been assigned to you.`
              : 'A delivery order has been assigned to you.',
          });
          fetchFeed();
        });
      } catch (err) {
        console.log('[Socket.IO] Connection error:', err);
      }
    };

    if (mode !== 'OFFLINE') connectSocket();

    return () => {
      clearInterval(interval);
      dispatchSub.remove();
      socketIo?.disconnect();
    };
  }, [fetchFeed, mode, idToken, onNewDispatchArrived, showToast]);

  // ─── Aggressive GPS Monitor ────────────────────────────────────────────────
  useEffect(() => {
    if (mode === 'OFFLINE') return;

    const gpsCheckInterval = setInterval(async () => {
      const isEnabled = await checkLocationServicesEnabled();
      if (!isEnabled) {
        setLocationError('GPS is turned off. Please enable it.');
        setMode('OFFLINE');
        setDeliveryMode(idToken, 'OFFLINE').catch(() => { });
        showToast({
          type: 'warning',
          title: 'Offline',
          body: 'GPS was turned off. You are now offline.',
        });
        openGpsSettings();
      }
    }, 5000);

    return () => clearInterval(gpsCheckInterval);
  }, [mode, idToken, setMode, showToast]);

  // ─── Go Online with Permission Gate ──────────────────────────────────────────
  const toggleOnline = async () => {
    if (mode === 'OFFLINE') {
      const permGranted = await requestLocationPermission('always');
      if (!permGranted) {
        showToast({
          type: 'warning',
          title: 'Location Permission Required',
          body: 'TownPulse needs your location to assign you nearby orders.',
        });
        Linking.openSettings();
        return;
      }

      const gpsEnabled = await checkLocationServicesEnabled();
      if (!gpsEnabled) {
        showToast({
          type: 'warning',
          title: 'GPS is Off',
          body: 'Please turn on your device GPS to go online.',
        });
        openGpsSettings();
        return;
      }

      setLoading(true);
      try {
        const liveCoords = await getCurrentPosition().catch(() => null);
        if (!liveCoords) {
          setLoading(false);
          setLocationError(
            'Unable to lock onto your GPS location. Please enable Location Services and try again.',
          );
          showToast({
            type: 'error',
            title: 'GPS Required',
            body: 'Live GPS coordinates are required to go online. Please enable GPS and try again.',
          });
          return;
        }
        await setDeliveryMode(idToken, 'ONLINE_AVAILABLE', {
          lat: liveCoords.latitude,
          lng: liveCoords.longitude,
        });
        setMode('ONLINE_AVAILABLE');
        setLocationError(null);
        gpsErrorCountRef.current = 0;
      } catch (e: any) {
        showToast({ type: 'error', title: 'Error', body: e.message });
        if (
          e.message?.toLowerCase().includes('not assigned') ||
          e.message?.toLowerCase().includes('not found')
        ) {
          setActiveOrder(null);
        }
      } finally {
        setLoading(false);
      }
    } else {
      setLoading(true);
      try {
        await setDeliveryMode(idToken, 'OFFLINE');
        setMode('OFFLINE');
        setFeed([]);
        setActiveOrder(null);
        setLocationError(null);
      } catch (e: any) {
        showToast({ type: 'error', title: 'Error', body: e.message });
        if (
          e.message?.toLowerCase().includes('not assigned') ||
          e.message?.toLowerCase().includes('not found')
        ) {
          setActiveOrder(null);
        }
      } finally {
        setLoading(false);
      }
    }
  };

  const handleAccept = async (orderId: string) => {
    setLoading(true);
    try {
      const acceptedItem = feed.find((f: any) => f.orderId === orderId);
      const liveCoords = await getCurrentPosition().catch(() => null);
      if (liveCoords) {
        await updateLiveLocation(idToken, liveCoords.latitude, liveCoords.longitude).catch(() => { });
      }
      const acceptRes = await acceptDispatch(idToken, orderId);
      const locked = acceptRes?.order?.delivery?.lockedEarnings;
      const lockedEst =
        locked?.total ??
        acceptRes?.estimatedEarnings ??
        acceptRes?.order?.estimatedEarnings ??
        acceptedItem?.estimatedEarnings;
      const lockedBase = locked?.baseEarnings ?? acceptRes?.baseEarnings ?? acceptedItem?.baseEarnings;
      const lockedSurge = locked?.surgeBonus ?? acceptRes?.surgeBonus ?? acceptedItem?.surgeBonus;
      if (lockedEst !== undefined) {
        lockedEarningsRef.current = {
          orderId,
          estimatedEarnings: Number(lockedEst),
          baseEarnings: lockedBase !== undefined ? Number(lockedBase) : undefined,
          surgeBonus: lockedSurge !== undefined ? Number(lockedSurge) : undefined,
        };
      }
      await fetchFeed();
      setFeed([]);
    } catch (e: any) {
      showToast({ type: 'error', title: 'Error', body: e.message });
      if (
        e.message?.toLowerCase().includes('not assigned') ||
        e.message?.toLowerCase().includes('not found')
      ) {
        setActiveOrder(null);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleReject = async (orderId: string) => {
    try {
      await rejectDispatch(idToken, orderId);
      fetchFeed();
    } catch (e: any) {
      showToast({ type: 'error', title: 'Error', body: e.message });
    }
  };

  const handleStageAction = async () => {
    if (!activeOrder) return;
    setLoading(true);
    try {
      const id = activeOrder.orderId;
      const stage = activeOrder.stage || 'ASSIGNED';
      if (stage === 'ASSIGNED' || stage === 'TO_PICKUP') {
        await markArrivedAtPickup(idToken, id);
        setActiveOrder((o: any) => ({ ...o, stage: 'AT_PICKUP' }));
      } else if (stage === 'AT_PICKUP') {
        await markPickedUp(idToken, id);
        setActiveOrder((o: any) => ({ ...o, stage: 'TO_CUSTOMER' }));
      } else if (stage === 'TO_CUSTOMER') {
        await markArrivedAtCustomer(idToken, id);
        setActiveOrder((o: any) => ({ ...o, stage: 'AT_CUSTOMER' }));
      } else if (stage === 'AT_CUSTOMER') {
        const isCod =
          activeOrder.payment?.mode === 'CASH' ||
          activeOrder.paymentMode === 'CASH' ||
          (activeOrder.payment && activeOrder.payment.status !== 'PAID');
        if (isCod) {
          setPaymentChoiceModalVisible(true);
        } else {
          setOtpValue('');
          setOtpModalVisible(true);
        }
        setLoading(false);
        return;
      }
    } catch (e: any) {
      showToast({ type: 'error', title: 'Error', body: e.message });
      if (
        e.message?.toLowerCase().includes('not assigned') ||
        e.message?.toLowerCase().includes('not found')
      ) {
        setActiveOrder(null);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRefreshHome = async () => {
    setRefreshing(true);
    await Promise.all([fetchRiderMeta(), fetchFeed()]);
    setRefreshing(false);
  };

  const isOnline = mode !== 'OFFLINE';

  // ─── ACTIVE ORDER: Full-screen Map Dashboard ─────────────────────────────────
  if (activeOrder) {
    const stage = activeOrder.stage || 'ASSIGNED';
    const isHeadingToCustomer = stage === 'TO_CUSTOMER' || stage === 'AT_CUSTOMER';

    const normalizeCoord = (c: any): { lat: number; lng: number } | undefined => {
      if (!c) return undefined;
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
      return undefined;
    };

    const pickup = normalizeCoord(activeOrder?.fulfillment?.pickup?.coordinates);
    const dropoff = normalizeCoord(activeOrder?.fulfillment?.address?.coordinates);
    const destination = isHeadingToCustomer ? dropoff : pickup;

    const stages = ['ASSIGNED', 'TO_PICKUP', 'AT_PICKUP', 'TO_CUSTOMER', 'AT_CUSTOMER'];
    const currentStageIdx = stages.indexOf(activeOrder.stage);

    return (
      <View style={{ flex: 1 }}>
        <LeafletMap
          partnerCoords={partnerCoords}
          partnerHeading={partnerHeading}
          pickupCoords={pickup}
          dropoffCoords={dropoff}
          routeOrigin={
            partnerCoords
              ? { lat: partnerCoords.latitude, lng: partnerCoords.longitude }
              : pickup
          }
          routeDestination={destination}
          polylinePoints={[]}
          bottomPadding={280}
          partnerLabel="You"
          pickupLabel="Restaurant"
          dropoffLabel="Customer"
        />

        <View style={mapStyles.liveBadge}>
          <View style={mapStyles.liveDot} />
          <Text style={mapStyles.liveBadgeText}>LIVE</Text>
        </View>

        {locationError && (
          <View style={mapStyles.gpsMapWarning}>
            <WarningIcon size={14} color={theme.colors.brandPrimary} />
            <Text style={mapStyles.gpsMapWarningText}>{locationError}</Text>
            <TouchableOpacity
              onPress={() =>
                locationError.includes('turned off') ? openGpsSettings() : Linking.openSettings()
              }
            >
              <Text style={mapStyles.gpsMapWarningAction}>Fix →</Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={mapStyles.bottomSheet}>
          <View style={mapStyles.sheetHandle} />

          <View style={mapStyles.orderHeader}>
            <View style={mapStyles.orderTagPill}>
              <Text style={mapStyles.orderTagText}>ACTIVE ORDER</Text>
            </View>
            <Text style={mapStyles.orderId}>{activeOrder.orderId}</Text>
          </View>

          <View style={mapStyles.stageRow}>
            {['TO_PICKUP', 'AT_PICKUP', 'TO_CUSTOMER', 'AT_CUSTOMER'].map((s, i) => {
              const stepIdx = i + 1;
              const isDone = currentStageIdx > stepIdx;
              const isActive = currentStageIdx === stepIdx || (i === 0 && currentStageIdx <= 1);
              return (
                <View key={s} style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                  <View
                    style={[
                      mapStyles.stageDot,
                      isActive && mapStyles.stageDotActive,
                      isDone && mapStyles.stageDotDone,
                    ]}
                  />
                  {i < 3 && <View style={[mapStyles.stageLine, isDone && mapStyles.stageLineDone]} />}
                </View>
              );
            })}
          </View>

          <Text style={mapStyles.stageLabel}>
            {STAGE_LABELS[activeOrder.stage] ?? activeOrder.stage}
          </Text>

          {(() => {
            const locked = activeOrder.delivery?.lockedEarnings;
            const displayEarnings = locked?.total ?? activeOrder.estimatedEarnings;
            const displaySurge = locked?.surgeBonus ?? activeOrder.surgeBonus;
            const totalTripKm =
              locked?.distanceKm ??
              activeOrder.delivery?.routePreview?.roadDistanceKm ??
              activeOrder.delivery?.routePreview?.distanceKm;
            const hasLegs =
              locked &&
              Number(locked.firstMileKm) > 0 &&
              Number(locked.lastMileKm) > 0;
            if (
              !activeOrder.delivery?.routePreview?.etaMinutes &&
              !totalTripKm &&
              displayEarnings === undefined
            ) {
              return null;
            }
            return (
              <View style={mapStyles.etaRow}>
                {activeOrder.delivery?.routePreview?.etaMinutes ? (
                  <View style={mapStyles.etaChip}>
                    <ClockIcon size={14} color={theme.colors.ink500} />
                    <Text style={mapStyles.etaText}>
                      {activeOrder.delivery.routePreview.etaMinutes} min
                    </Text>
                  </View>
                ) : null}

                {totalTripKm ? (
                  <View style={mapStyles.etaChip}>
                    <LocationPinIcon size={14} color={theme.colors.ink500} />
                    <Text style={mapStyles.etaText}>
                      {Number(totalTripKm).toFixed(1)} km
                      {hasLegs
                        ? ` (${Number(locked.firstMileKm).toFixed(1)}+${Number(locked.lastMileKm).toFixed(1)})`
                        : ''}
                    </Text>
                  </View>
                ) : null}

                {displayEarnings !== undefined ? (
                  <View style={mapStyles.earnChipDark}>
                    <Text style={mapStyles.earnChipDarkText}>₹{displayEarnings}</Text>
                  </View>
                ) : null}

                {Number(displaySurge) > 0 ? (
                  <View style={mapStyles.surgeChip}>
                    <Text style={mapStyles.surgeChipText}>+₹{Number(displaySurge).toFixed(0)} Surge</Text>
                  </View>
                ) : null}
              </View>
            );
          })()}

          {activeOrder.customer && (
            <View style={mapStyles.customerCard}>
              <View style={mapStyles.customerInfo}>
                <Text style={mapStyles.customerName}>
                  {activeOrder.customer?.name || 'Customer'}
                </Text>
                <Text style={mapStyles.customerAddress} numberOfLines={2}>
                  {activeOrder.fulfillment?.address?.street ||
                    activeOrder.fulfillment?.address?.line1 ||
                    activeOrder.fulfillment?.address?.city ||
                    'Address unavailable'}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 6, marginLeft: 10 }}>
                <TouchableOpacity
                  style={mapStyles.mapBtn}
                  onPress={() => {
                    if (destination && partnerCoords) {
                      Linking.openURL(
                        `https://www.google.com/maps/dir/?api=1&origin=${partnerCoords.latitude},${partnerCoords.longitude}&destination=${destination.lat},${destination.lng}&travelmode=driving`,
                      );
                    } else if (destination) {
                      Linking.openURL(
                        `https://www.google.com/maps/dir/?api=1&destination=${destination.lat},${destination.lng}&travelmode=driving`,
                      );
                    } else {
                      showToast({
                        type: 'error',
                        title: 'No Destination',
                        body: 'Coordinates not available for this location.',
                      });
                    }
                  }}
                >
                  <LocationPinIcon size={16} color="#16A34A" />
                </TouchableOpacity>

                <TouchableOpacity
                  style={mapStyles.callBtn}
                  onPress={() => {
                    if (activeOrder.customer?.phone) {
                      Linking.openURL(`tel:${activeOrder.customer.phone}`);
                    } else {
                      showToast({
                        type: 'error',
                        title: 'No Phone Number',
                        body: 'This customer has not provided a phone number.',
                      });
                    }
                  }}
                >
                  <PhoneIcon size={14} color={theme.colors.brandPrimary} />
                  <Text style={mapStyles.callBtnText}>Call</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          <TouchableOpacity style={mapStyles.actionBtn} onPress={handleStageAction} disabled={loading}>
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                {activeOrder.stage === 'AT_CUSTOMER' ? (
                  <CheckCircleIcon size={20} color="#FFF" />
                ) : (
                  <ArrowRightCircleIcon size={20} color="#FFF" />
                )}
                <Text style={mapStyles.actionBtnText}>
                  {activeOrder.stage === 'AT_CUSTOMER'
                    ? activeOrder.payment?.mode === 'CASH' ||
                      activeOrder.paymentMode === 'CASH' ||
                      (activeOrder.payment && activeOrder.payment.status !== 'PAID')
                      ? `Collect ₹${activeOrder.pricing?.grandTotal || activeOrder.totalAmount || 0} & Complete`
                      : 'Complete Delivery (OTP)'
                    : 'Next Step'}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        </View>

        {/* COD Payment Choice Modal */}
        <Modal visible={paymentChoiceModalVisible} transparent animationType="slide">
          <KeyboardAvoidingView
            style={mapStyles.otpOverlay}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <ScrollView
              style={mapStyles.modalScrollView}
              contentContainerStyle={mapStyles.modalScrollContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
            <View style={[mapStyles.choiceCard, { width: modalWidth, padding: modalPadding }]}>
              <View style={mapStyles.choiceBadge}>
                <Text style={mapStyles.choiceBadgeText}>CASH ON DELIVERY</Text>
              </View>
              <Text
                style={[
                  mapStyles.choiceAmount,
                  windowWidth < 360 && mapStyles.choiceAmountCompact,
                ]}
              >
                ₹{activeOrder?.pricing?.grandTotal || activeOrder?.totalAmount || 0}
              </Text>
              <Text style={mapStyles.choiceSubtitle}>Choose how the customer is paying:</Text>

              <TouchableOpacity
                style={mapStyles.choiceOptionCash}
                activeOpacity={0.8}
                onPress={() => {
                  setPaymentChoiceModalVisible(false);
                  setOtpValue('');
                  setOtpModalVisible(true);
                }}
              >
                <View style={mapStyles.choiceIconCircleCash}>
                  <Text style={{ fontSize: 22 }}>💵</Text>
                </View>
                <View style={mapStyles.choiceOptionContent}>
                  <Text style={mapStyles.choiceOptionTitle}>Cash</Text>
                  <Text style={mapStyles.choiceOptionDesc}>
                    Customer paid cash in hand. Proceed to OTP.
                  </Text>
                </View>
                <Text style={mapStyles.choiceArrow}>➔</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={mapStyles.choiceOptionOnline}
                activeOpacity={0.8}
                disabled={generatingQr}
                onPress={async () => {
                  setGeneratingQr(true);
                  try {
                    const res: any = await generateOrderQR(idToken, activeOrder.orderId);
                    setQrData(res);
                    setPaymentChoiceModalVisible(false);
                    setQrModalVisible(true);
                  } catch (err: any) {
                    showToast({
                      type: 'error',
                      title: 'QR Code Failed',
                      body: err.message || 'Could not generate dynamic QR. Please collect Cash.',
                    });
                  } finally {
                    setGeneratingQr(false);
                  }
                }}
              >
                <View style={mapStyles.choiceIconCircleOnline}>
                  {generatingQr ? (
                    <ActivityIndicator color={theme.colors.brandPrimary} size="small" />
                  ) : (
                    <Text style={{ fontSize: 22 }}>📱</Text>
                  )}
                </View>
                <View style={mapStyles.choiceOptionContent}>
                  <Text style={mapStyles.choiceOptionTitleOnline}>Online Payment (UPI QR)</Text>
                  <Text style={mapStyles.choiceOptionDesc}>
                    Show QR code for GPay, PhonePe, Paytm
                  </Text>
                </View>
                <Text style={mapStyles.choiceArrowOnline}>➔</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={mapStyles.choiceCancelBtn}
                onPress={() => setPaymentChoiceModalVisible(false)}
              >
                <Text style={mapStyles.choiceCancelText}>Cancel</Text>
              </TouchableOpacity>
            </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </Modal>

        {/* Dynamic UPI QR Modal */}
        <Modal visible={qrModalVisible} transparent animationType="fade">
          <KeyboardAvoidingView
            style={mapStyles.otpOverlay}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <ScrollView
              style={mapStyles.modalScrollView}
              contentContainerStyle={mapStyles.modalScrollContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
            <View style={[mapStyles.qrCard, { width: modalWidth, padding: modalPadding }]}>
              <View style={mapStyles.qrHeader}>
                <Text style={[mapStyles.qrTitle, windowWidth < 360 && mapStyles.qrTitleCompact]}>
                  Scan & Pay via UPI
                </Text>
                <Text style={mapStyles.qrSubtitle}>Show this QR code to the customer</Text>
              </View>

              <View style={[mapStyles.qrAmountPill, mapStyles.qrAmountPillResponsive]}>
                <Text style={mapStyles.qrAmountLabel}>Payable Amount:</Text>
                <Text style={mapStyles.qrAmountVal}>
                  ₹{qrData?.payment_amount || activeOrder?.pricing?.grandTotal || 0}
                </Text>
              </View>

              <View style={[mapStyles.qrBox, { width: qrBoxSize, height: qrBoxSize }]}>
                {qrData?.qr_payload ? (
                  <View style={[mapStyles.qrCropper, { width: qrBoxSize, height: qrBoxSize }]}>
                    <Image
                      source={{ uri: qrData.qr_payload }}
                      style={
                        qrShowFull
                          ? [
                              mapStyles.qrImageFull,
                              { width: qrBoxSize - 16, height: qrBoxSize - 16 },
                            ]
                          : [
                              mapStyles.qrImageCropped,
                              {
                                width: 415 * qrImageScale,
                                height: 840 * qrImageScale,
                                top: -308 * qrImageScale,
                                left: -79 * qrImageScale,
                              },
                            ]
                      }
                      resizeMode={qrShowFull ? 'contain' : 'cover'}
                    />
                  </View>
                ) : (
                  <View style={{ alignItems: 'center', justifyContent: 'center', height: qrBoxSize }}>
                    <ActivityIndicator size="large" color={theme.colors.brandPrimary} />
                    <Text style={{ marginTop: 8, color: theme.colors.ink500, fontSize: 13 }}>
                      Loading QR code...
                    </Text>
                  </View>
                )}
              </View>

              {qrData?.qr_payload ? (
                <TouchableOpacity
                  onPress={() => setQrShowFull(!qrShowFull)}
                  style={mapStyles.qrToggleBtn}
                  activeOpacity={0.7}
                >
                  <Text style={mapStyles.qrToggleText}>
                    {qrShowFull ? '🔍 Focus on QR Code' : '📄 View Full Poster'}
                  </Text>
                </TouchableOpacity>
              ) : null}

              <View style={mapStyles.upiLogosRow}>
                <Text style={[mapStyles.upiSupportText, mapStyles.upiSupportTextResponsive]}>
                  Google Pay • PhonePe • Paytm • BHIM
                </Text>
              </View>

              <TouchableOpacity
                style={mapStyles.qrPaidBtn}
                onPress={() => {
                  setQrModalVisible(false);
                  setOtpValue('');
                  setOtpModalVisible(true);
                }}
              >
                <CheckCircleIcon size={20} color="#FFF" />
                <Text style={mapStyles.qrPaidBtnText}>
                  Payment Received — Enter OTP
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={mapStyles.qrSwitchCashBtn}
                onPress={() => {
                  setQrModalVisible(false);
                  setOtpValue('');
                  setOtpModalVisible(true);
                }}
              >
                <Text style={mapStyles.qrSwitchCashText}>Switch to Cash Payment</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={{ paddingVertical: 10, alignItems: 'center' }}
                onPress={() => setQrModalVisible(false)}
              >
                <Text style={{ color: theme.colors.ink500, fontSize: 13, fontWeight: '600' }}>
                  Close QR
                </Text>
              </TouchableOpacity>
            </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </Modal>

        {/* OTP Modal */}
        <Modal visible={otpModalVisible} transparent animationType="slide">
          <KeyboardAvoidingView
            style={mapStyles.otpOverlay}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <ScrollView
              style={mapStyles.modalScrollView}
              contentContainerStyle={mapStyles.modalScrollContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
            <View style={[mapStyles.otpCard, { width: modalWidth, padding: modalPadding }]}>
              <Text style={mapStyles.otpTitle}>Enter Delivery OTP</Text>
              <Text style={mapStyles.otpSubtitle}>Ask the customer for the 6-digit OTP</Text>
              <TextInput
                style={[
                  mapStyles.otpInput,
                  windowWidth < 360 && mapStyles.otpInputCompact,
                ]}
                placeholder="Enter OTP"
                placeholderTextColor={theme.colors.ink400}
                keyboardType="number-pad"
                maxLength={6}
                value={otpValue}
                onChangeText={setOtpValue}
                autoFocus
              />
              <View
                style={[
                  mapStyles.otpBtnRow,
                  windowWidth < 340 && mapStyles.otpBtnColumn,
                ]}
              >
                <TouchableOpacity
                  style={[
                    mapStyles.otpBtn,
                    mapStyles.otpBtnCancel,
                    windowWidth < 340 && mapStyles.otpBtnStacked,
                  ]}
                  onPress={() => setOtpModalVisible(false)}
                >
                  <Text style={mapStyles.otpBtnCancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    mapStyles.otpBtn,
                    mapStyles.otpBtnSubmit,
                    windowWidth < 340 && mapStyles.otpBtnStacked,
                  ]}
                  disabled={loading || otpValue.length < 4}
                  onPress={async () => {
                    setLoading(true);
                    try {
                      const res = await completeDelivery(idToken, activeOrder.orderId, otpValue);
                      setOtpModalVisible(false);
                      showToast({
                        type: 'success',
                        title: 'Delivered!',
                        body: `Commission ₹${res.walletCredit?.amount ?? 0} credited.`,
                      });
                      setActiveOrder(null);
                      setMode('ONLINE_AVAILABLE');
                      fetchRiderMeta();
                    } catch (err: any) {
                      showToast({ type: 'error', title: 'Invalid OTP', body: err.message });
                    } finally {
                      setLoading(false);
                    }
                  }}
                >
                  {loading ? (
                    <ActivityIndicator color="#fff" size="small" />
                  ) : (
                    <Text style={mapStyles.otpBtnSubmitText}>Verify & Complete</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </Modal>
      </View>
    );
  }

  // ─── Partner Metadata from Session & Approved Application (Zero Hardcoding) ─
  const riderPhoto = partnerUser?.profilePic || deliveryApp?.photo || null;
  const vehicleType =
    deliveryApp?.vehicleType || partnerUser?.deliveryProfile?.vehicleType || null;
  const vehicleNumber = deliveryApp?.vehicleNumber || null;
  const operatingCity =
    partnerUser?.deliveryProfile?.assignedCity || deliveryApp?.city || null;
  const riderMetaParts = [vehicleType, vehicleNumber, operatingCity].filter(Boolean);

  // ─── DEFAULT HOME TAB ────────────────────────────────────────────────────────
  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={handleRefreshHome}
          tintColor={theme.colors.brandPrimary}
          colors={[theme.colors.brandPrimary]}
        />
      }
    >
      {/* Dark Rider Shift & Live Stats Hero Card */}
      <View style={styles.heroCard}>
        <View style={styles.heroTopRow}>
          {riderPhoto ? (
            <Image source={{ uri: riderPhoto }} style={styles.riderAvatar} />
          ) : (
            <View style={styles.riderAvatarFallback}>
              <Text style={styles.riderAvatarLetter}>
                {(partnerName || 'R')[0].toUpperCase()}
              </Text>
            </View>
          )}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.heroMicro}>
              {isOnline ? 'SHIFT ACTIVE · EARNING' : 'SHIFT OFF-DUTY'}
            </Text>
            <Text style={styles.heroName} numberOfLines={1}>
              {partnerName || 'Delivery Partner'}
            </Text>
            {riderMetaParts.length > 0 && (
              <Text style={styles.heroSubMeta} numberOfLines={1}>
                {riderMetaParts.join(' · ')}
              </Text>
            )}
          </View>
          <TouchableOpacity
            style={[styles.toggleBtn, isOnline ? styles.toggleBtnOn : styles.toggleBtnOff]}
            onPress={toggleOnline}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <View style={styles.toggleInner}>
                <Animated.View
                  style={[
                    styles.toggleDot,
                    { backgroundColor: isOnline ? '#FFFFFF' : theme.colors.brandRedLight },
                    { transform: [{ scale: pulseAnim }] },
                  ]}
                />
                <Text style={styles.toggleLabel}>{isOnline ? 'ONLINE' : 'GO ONLINE'}</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>

        <View style={styles.heroStatsRow}>
          <View style={styles.heroStatTile}>
            <Text style={[styles.heroStatVal, { color: '#FB7185' }]}>
              {riderStats ? `₹${riderStats.totalEarnings.toLocaleString('en-IN')}` : '—'}
            </Text>
            <Text style={styles.heroStatLabel}>Earnings</Text>
          </View>
          <View style={styles.heroStatDivider} />
          <View style={styles.heroStatTile}>
            <Text style={styles.heroStatVal}>
              {riderStats ? `${riderStats.totalDeliveries}` : '—'}
            </Text>
            <Text style={styles.heroStatLabel}>Deliveries</Text>
          </View>
          <View style={styles.heroStatDivider} />
          <View style={styles.heroStatTile}>
            <Text style={styles.heroStatVal}>
              {riderStats ? `${riderStats.totalDistanceKm.toFixed(1)} km` : '—'}
            </Text>
            <Text style={styles.heroStatLabel}>Distance</Text>
          </View>
          <View style={styles.heroStatDivider} />
          <View style={styles.heroStatTile}>
            <Text style={styles.heroStatVal}>
              {riderStats ? `₹${riderStats.currentCashInHand.toLocaleString('en-IN')}` : '—'}
            </Text>
            <Text style={styles.heroStatLabel}>Cash Held</Text>
          </View>
        </View>
      </View>

      {/* GPS Warning Banner */}
      {locationError && mode !== 'OFFLINE' && (
        <View style={styles.gpsWarningBanner}>
          <Text style={styles.gpsWarningText}>{locationError}</Text>
          <TouchableOpacity onPress={openGpsSettings}>
            <Text style={styles.gpsWarningAction}>Fix →</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Forceful GPS Modal */}
      <Modal visible={!!locationError && mode !== 'OFFLINE'} transparent animationType="fade">
        <View style={styles.forceOverlay}>
          <View style={styles.forceContent}>
            <WarningIcon size={48} color={theme.colors.brandPrimary} />
            <Text style={styles.forceTitle}>Location Required</Text>
            <Text style={styles.forceText}>{locationError}</Text>
            <Text style={styles.forceSub}>
              TownPulse requires precise GPS access to assign and track orders while you are online.
            </Text>
            <TouchableOpacity
              style={styles.forceBtn}
              onPress={() => Linking.openSettings()}
              activeOpacity={0.8}
            >
              <Text style={styles.forceBtnText}>Open Permissions / Settings</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.forceBtnRetry}
              onPress={() => {
                setLocationRetry(r => r + 1);
                setLocationError(null);
              }}
              activeOpacity={0.8}
            >
              <Text style={styles.forceBtnRetryText}>I've Enabled It (Retry)</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.forceBtnSec}
              onPress={() => {
                setMode('OFFLINE');
                setDeliveryMode(idToken, 'OFFLINE');
                setLocationError(null);
              }}
            >
              <Text style={styles.forceBtnSecText}>Go Offline</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Status Strip */}
      <View style={[styles.statusBanner, isOnline ? styles.statusBannerOn : styles.statusBannerOff]}>
        <View
          style={[
            styles.statusBannerDot,
            { backgroundColor: isOnline ? '#16A34A' : theme.colors.brandPrimary },
          ]}
        />
        <Text
          style={[
            styles.statusBannerText,
            { color: isOnline ? '#15803D' : theme.colors.brandPrimary },
          ]}
        >
          {isOnline
            ? 'Looking for nearby delivery requests...'
            : 'You are offline. Tap GO ONLINE above to start receiving orders.'}
        </Text>
      </View>

      {/* Dispatch Feed */}
      {!activeOrder && isOnline && (
        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Nearby Orders</Text>
            <View style={styles.feedCountPill}>
              <Text style={styles.feedCountText}>{feed.length}</Text>
            </View>
          </View>

          {feed.length === 0 ? (
            <View style={styles.emptyCard}>
              <Image
                source={require('../../assets/images/waiting_orders.png')}
                style={styles.emptyImg}
                resizeMode="contain"
              />
              <Text style={styles.emptyTitle}>No Orders Nearby Yet</Text>
              <Text style={styles.emptyText}>
                Stay online — new delivery requests will appear here automatically.
              </Text>
            </View>
          ) : (
            feed.map((item: any, idx: number) => {
              const distVal = item.totalDistanceKm ?? item.roadDistanceKm ?? item.distanceKm;
              const hasLegs = item.firstMileKm != null && item.lastMileKm != null;
              const etaVal = item.etaMinutes;
              const restName = item.restaurant?.name || item.restaurantName;
              return (
                <View key={item.orderId || idx} style={styles.feedCard}>
                  <View style={styles.feedTopRow}>
                    <View style={{ flex: 1, marginRight: 8 }}>
                      <Text style={styles.feedOrderId} numberOfLines={1}>
                        {item.orderId}
                      </Text>
                      {!!restName && (
                        <Text style={styles.feedRestName} numberOfLines={1}>
                          Pickup: {restName}
                        </Text>
                      )}
                    </View>
                    {item.estimatedEarnings != null && (
                      <View style={styles.earnBadgeDark}>
                        <Text style={styles.earnBadgeLabel}>EARN</Text>
                        <Text style={styles.earnBadgeVal}>₹{item.estimatedEarnings}</Text>
                      </View>
                    )}
                  </View>

                  <View style={styles.feedMetaRow}>
                    {distVal != null && (
                      <View style={styles.feedMetaChip}>
                        <LocationPinIcon size={13} color={theme.colors.brandPrimary} />
                        <Text style={styles.feedMetaText}>
                          {Number(distVal).toFixed(1)} km
                          {hasLegs
                            ? ` (${Number(item.firstMileKm).toFixed(1)} + ${Number(item.lastMileKm).toFixed(1)})`
                            : ''}
                        </Text>
                      </View>
                    )}
                    {etaVal != null && (
                      <View style={styles.feedMetaChip}>
                        <ClockIcon size={13} color={theme.colors.ink500} />
                        <Text style={styles.feedMetaText}>ETA {etaVal} min</Text>
                      </View>
                    )}
                    {Number(item.surgeBonus) > 0 && (
                      <View style={mapStyles.surgeChip}>
                        <Text style={mapStyles.surgeChipText}>
                          +₹{Number(item.surgeBonus).toFixed(0)} Surge
                        </Text>
                      </View>
                    )}
                  </View>

                  <View style={styles.feedCardActions}>
                    <TouchableOpacity
                      style={styles.rejectBtn}
                      onPress={() => handleReject(item.orderId)}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.rejectBtnText}>Skip</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.acceptBtn}
                      onPress={() => handleAccept(item.orderId)}
                      activeOpacity={0.85}
                    >
                      <Text style={styles.acceptBtnText}>Accept Order</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })
          )}
        </View>
      )}
    </ScrollView>
  );
}

// ── Styles (DESIGN_SYSTEM_THEME_GUIDE.md — Light Red & Light Black) ──────────
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.brandCanvasDark },
  scrollContent: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 40 },

  heroCard: {
    backgroundColor: theme.colors.dark,
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: 'rgba(225,29,72,0.35)',
  },
  heroTopRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  riderAvatar: {
    width: 50,
    height: 50,
    borderRadius: 14,
    backgroundColor: theme.colors.darkElevated,
  },
  riderAvatarFallback: {
    width: 50,
    height: 50,
    borderRadius: 14,
    backgroundColor: theme.colors.brandPrimary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  riderAvatarLetter: { color: '#FFFFFF', fontSize: 20, fontWeight: '900' },
  heroMicro: { color: '#FB7185', fontSize: 9.5, fontWeight: '800', letterSpacing: 0.7 },
  heroName: { color: '#FFFFFF', fontSize: 17, fontWeight: '900', marginTop: 2 },
  heroSubMeta: { color: theme.colors.ink400, fontSize: 11.5, fontWeight: '600', marginTop: 2 },

  toggleBtn: {
    borderRadius: 999,
    paddingVertical: 9,
    paddingHorizontal: 14,
    flexShrink: 0,
  },
  toggleBtnOn: { backgroundColor: '#16A34A' },
  toggleBtnOff: {
    backgroundColor: theme.colors.darkElevated,
    borderWidth: 1,
    borderColor: 'rgba(251,113,133,0.45)',
  },
  toggleInner: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  toggleDot: { width: 7, height: 7, borderRadius: 3.5 },
  toggleLabel: { color: '#FFFFFF', fontWeight: '900', fontSize: 11.5, letterSpacing: 0.3 },

  heroStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.darkElevated,
    borderRadius: 12,
    paddingVertical: 10,
  },
  heroStatTile: { flex: 1, alignItems: 'center', paddingHorizontal: 2 },
  heroStatVal: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '900' },
  heroStatLabel: { color: theme.colors.ink400, fontSize: 10, fontWeight: '700', marginTop: 2 },
  heroStatDivider: { width: 1, height: 22, backgroundColor: 'rgba(255,255,255,0.1)' },

  gpsWarningBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    backgroundColor: theme.colors.brandPrimarySoft,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
  },
  gpsWarningText: { color: theme.colors.ink900, fontSize: 12.5, fontWeight: '700', flex: 1 },
  gpsWarningAction: { color: theme.colors.brandPrimary, fontSize: 13, fontWeight: '900', marginLeft: 10 },

  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 16,
  },
  statusBannerOn: { backgroundColor: '#ECFDF5', borderWidth: 1, borderColor: '#A7F3D0' },
  statusBannerOff: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
  },
  statusBannerDot: { width: 8, height: 8, borderRadius: 4 },
  statusBannerText: { fontSize: 12.5, fontWeight: '700', flex: 1 },

  section: { marginTop: 2 },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 18, fontWeight: '900', color: theme.colors.ink900 },
  feedCountPill: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
  },
  feedCountText: { color: theme.colors.brandPrimary, fontSize: 12, fontWeight: '900' },

  emptyCard: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    padding: 32,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    ...theme.shadow.card,
  },
  emptyImg: { width: 145, height: 145, marginBottom: 12 },
  emptyTitle: { fontSize: 16.5, fontWeight: '900', color: theme.colors.ink900, marginBottom: 4 },
  emptyText: { fontSize: 13, color: theme.colors.ink500, fontWeight: '500', textAlign: 'center', lineHeight: 19 },

  feedCard: {
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    ...theme.shadow.card,
  },
  feedTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 10,
  },
  feedOrderId: { fontSize: 15, fontWeight: '900', color: theme.colors.ink900 },
  feedRestName: { fontSize: 12.5, fontWeight: '600', color: theme.colors.ink500, marginTop: 2 },
  earnBadgeDark: {
    backgroundColor: theme.colors.dark,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
    alignItems: 'flex-end',
  },
  earnBadgeLabel: { color: '#FB7185', fontSize: 8.5, fontWeight: '900', letterSpacing: 0.5 },
  earnBadgeVal: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' },

  feedMetaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  feedMetaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: theme.colors.brandCanvasDark,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  feedMetaText: { fontSize: 12, color: theme.colors.ink700, fontWeight: '700' },

  feedCardActions: { flexDirection: 'row', gap: 10 },
  acceptBtn: {
    flex: 1.5,
    backgroundColor: theme.colors.brandPrimary,
    borderRadius: 12,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  acceptBtnText: { color: '#FFFFFF', fontWeight: '900', fontSize: 13.5 },
  rejectBtn: {
    flex: 1,
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.line,
    borderRadius: 12,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  rejectBtnText: { color: theme.colors.ink500, fontWeight: '800', fontSize: 13.5 },

  forceOverlay: {
    flex: 1,
    backgroundColor: 'rgba(24,24,27,0.62)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  forceContent: {
    backgroundColor: theme.colors.white,
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    width: '100%',
    ...theme.shadow.heavy,
  },
  forceTitle: { fontSize: 19, fontWeight: '900', color: theme.colors.ink900, marginTop: 14, marginBottom: 6 },
  forceText: { fontSize: 14, fontWeight: '700', color: theme.colors.ink700, textAlign: 'center', marginBottom: 6 },
  forceSub: { fontSize: 12.5, color: theme.colors.ink500, textAlign: 'center', marginBottom: 20, lineHeight: 18 },
  forceBtn: {
    backgroundColor: theme.colors.brandPrimary,
    width: '100%',
    height: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  forceBtnText: { color: '#FFFFFF', fontWeight: '900', fontSize: 14 },
  forceBtnRetry: {
    backgroundColor: theme.colors.dark,
    width: '100%',
    height: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  forceBtnRetryText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  forceBtnSec: { paddingVertical: 10 },
  forceBtnSecText: { color: theme.colors.ink500, fontWeight: '700', fontSize: 13.5 },
});

// ── Map/Active Order Styles (Light Red & Light Black) ─────────────────────────
const mapStyles = StyleSheet.create({
  liveBadge: {
    position: 'absolute',
    top: 54,
    left: 16,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(24,24,27,0.86)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
    gap: 6,
  },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#16A34A' },
  liveBadgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800', letterSpacing: 1 },

  gpsMapWarning: {
    position: 'absolute',
    top: 54,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.brandPrimarySoft,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    gap: 6,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
  },
  gpsMapWarningText: { color: theme.colors.ink900, fontSize: 11, fontWeight: '700' },
  gpsMapWarningAction: { color: theme.colors.brandPrimary, fontSize: 12, fontWeight: '900' },

  bottomSheet: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: theme.colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 28,
    elevation: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.colors.line,
    alignSelf: 'center',
    marginBottom: 14,
  },
  orderHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  orderTagPill: {
    backgroundColor: theme.colors.brandPrimary,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 6,
  },
  orderTagText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900', letterSpacing: 0.4 },
  orderId: { fontSize: 13, color: theme.colors.ink500, fontWeight: '700' },

  stageRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  stageDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: theme.colors.lineLight,
    borderWidth: 2,
    borderColor: theme.colors.line,
  },
  stageDotActive: { backgroundColor: theme.colors.brandPrimary, borderColor: theme.colors.brandPrimary },
  stageDotDone: { backgroundColor: '#16A34A', borderColor: '#16A34A' },
  stageLine: { flex: 1, height: 3, backgroundColor: theme.colors.line },
  stageLineDone: { backgroundColor: '#16A34A' },
  stageLabel: {
    fontSize: 16,
    fontWeight: '900',
    color: theme.colors.ink900,
    textAlign: 'center',
    marginBottom: 10,
  },
  etaRow: { flexDirection: 'row', gap: 8, justifyContent: 'center', marginBottom: 14 },
  etaChip: {
    backgroundColor: theme.colors.brandCanvasDark,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  etaText: { fontSize: 12.5, fontWeight: '700', color: theme.colors.ink700 },
  earnChipDark: {
    backgroundColor: theme.colors.dark,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  earnChipDarkText: { color: '#FB7185', fontSize: 12.5, fontWeight: '900' },
  surgeChip: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  surgeChipText: { color: theme.colors.brandPrimary, fontSize: 11.5, fontWeight: '800' },

  actionBtn: {
    backgroundColor: theme.colors.brandPrimary,
    borderRadius: 14,
    height: 50,
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionBtnText: { color: '#FFFFFF', fontWeight: '900', fontSize: 15.5 },

  otpOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(24,24,27,0.62)',
  },
  modalScrollView: { flex: 1, width: '100%' },
  modalScrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 20,
  },
  otpCard: {
    backgroundColor: theme.colors.white,
    borderRadius: 20,
    padding: 24,
    ...theme.shadow.heavy,
  },
  otpTitle: { fontSize: 19, fontWeight: '900', color: theme.colors.ink900, textAlign: 'center', marginBottom: 4 },
  otpSubtitle: { fontSize: 13, color: theme.colors.ink500, textAlign: 'center', marginBottom: 18 },
  otpInput: {
    borderWidth: 1.5,
    borderColor: theme.colors.line,
    borderRadius: 12,
    padding: 14,
    fontSize: 24,
    textAlign: 'center',
    letterSpacing: 8,
    fontWeight: '900',
    color: theme.colors.ink900,
    marginBottom: 18,
    backgroundColor: theme.colors.brandCanvasDark,
  },
  otpInputCompact: { fontSize: 21, letterSpacing: 6, paddingHorizontal: 8 },
  otpBtnRow: { flexDirection: 'row', gap: 10, width: '100%' },
  otpBtnColumn: { flexDirection: 'column' },
  otpBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  otpBtnStacked: { flex: 0, width: '100%' },
  otpBtnCancel: { backgroundColor: theme.colors.lineLight },
  otpBtnCancelText: { color: theme.colors.ink900, fontWeight: '800', fontSize: 14 },
  otpBtnSubmit: { backgroundColor: theme.colors.brandPrimary },
  otpBtnSubmitText: { color: '#FFFFFF', fontWeight: '900', fontSize: 14 },

  customerCard: {
    backgroundColor: theme.colors.brandCanvasDark,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    borderRadius: 14,
    padding: 12,
    marginBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
  },
  customerInfo: { flex: 1 },
  customerName: { fontSize: 14.5, fontWeight: '800', color: theme.colors.ink900, marginBottom: 2 },
  customerAddress: { fontSize: 12.5, color: theme.colors.ink500, fontWeight: '500' },
  mapBtn: {
    backgroundColor: '#DCFCE7',
    width: 36,
    height: 36,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  callBtn: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    paddingHorizontal: 14,
    height: 36,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  callBtnText: { color: theme.colors.brandPrimary, fontWeight: '800', fontSize: 12.5 },

  choiceCard: {
    backgroundColor: theme.colors.white,
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    ...theme.shadow.heavy,
  },
  choiceBadge: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    marginBottom: 8,
  },
  choiceBadgeText: { color: theme.colors.brandPrimary, fontWeight: '900', fontSize: 10.5, letterSpacing: 0.5 },
  choiceAmount: { fontSize: 30, fontWeight: '900', color: theme.colors.ink900, marginBottom: 4 },
  choiceAmountCompact: { fontSize: 26 },
  choiceSubtitle: { fontSize: 13, color: theme.colors.ink500, textAlign: 'center', marginBottom: 18 },
  choiceOptionContent: { flex: 1, minWidth: 0 },
  choiceOptionCash: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
  },
  choiceIconCircleCash: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#DCFCE7',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  choiceOptionTitle: { fontSize: 15.5, fontWeight: '800', color: '#15803D', marginBottom: 2 },
  choiceOptionDesc: { fontSize: 12, color: theme.colors.ink500, fontWeight: '500' },
  choiceArrow: { fontSize: 18, color: '#15803D', fontWeight: '800' },
  choiceOptionOnline: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    borderRadius: 16,
    padding: 14,
    marginBottom: 14,
  },
  choiceIconCircleOnline: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: theme.colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  choiceOptionTitleOnline: { fontSize: 15.5, fontWeight: '800', color: theme.colors.brandPrimary, marginBottom: 2 },
  choiceArrowOnline: { fontSize: 18, color: theme.colors.brandPrimary, fontWeight: '800' },
  choiceCancelBtn: { paddingVertical: 8, width: '100%', alignItems: 'center' },
  choiceCancelText: { color: theme.colors.ink500, fontSize: 13.5, fontWeight: '700' },

  qrCard: {
    backgroundColor: theme.colors.white,
    borderRadius: 24,
    padding: 22,
    alignItems: 'center',
    ...theme.shadow.heavy,
  },
  qrHeader: { alignItems: 'center', width: '100%', marginBottom: 12 },
  qrTitle: { fontSize: 19, fontWeight: '900', color: theme.colors.ink900, marginBottom: 2 },
  qrTitleCompact: { fontSize: 17, textAlign: 'center' },
  qrSubtitle: { fontSize: 13, color: theme.colors.ink500, textAlign: 'center' },
  qrAmountPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.dark,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    marginBottom: 14,
    gap: 6,
  },
  qrAmountPillResponsive: { maxWidth: '100%', flexWrap: 'wrap', justifyContent: 'center' },
  qrAmountLabel: { fontSize: 12.5, color: '#FB7185', fontWeight: '700' },
  qrAmountVal: { fontSize: 17, color: '#FFFFFF', fontWeight: '900', flexShrink: 1 },
  qrBox: {
    backgroundColor: theme.colors.white,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: theme.colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
    overflow: 'hidden',
  },
  qrCropper: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.white,
    position: 'relative',
  },
  qrImageCropped: { position: 'absolute' },
  qrImageFull: { borderRadius: 8 },
  qrToggleBtn: { paddingVertical: 4, paddingHorizontal: 12, marginBottom: 10 },
  qrToggleText: { fontSize: 12, color: theme.colors.brandPrimary, fontWeight: '800' },
  upiLogosRow: { width: '100%', marginBottom: 16 },
  upiSupportText: { fontSize: 11, fontWeight: '700', color: theme.colors.ink400, letterSpacing: 0.5 },
  upiSupportTextResponsive: { textAlign: 'center', flexShrink: 1 },
  qrPaidBtn: {
    width: '100%',
    backgroundColor: '#16A34A',
    borderRadius: 14,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  qrPaidBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '900',
    flexShrink: 1,
    textAlign: 'center',
  },
  qrSwitchCashBtn: {
    width: '100%',
    backgroundColor: theme.colors.lineLight,
    borderRadius: 14,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  qrSwitchCashText: {
    color: theme.colors.ink900,
    fontSize: 13,
    fontWeight: '800',
    flexShrink: 1,
    textAlign: 'center',
  },
});
