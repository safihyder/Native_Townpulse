import { appConfig } from '../config/appConfig';

const BASE = appConfig.apiBaseUrl;

async function authFetch(
  path: string,
  idToken: string,
  options: RequestInit = {},
): Promise<any> {
  const res = await fetch(`${BASE}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : {};
  if (!res.ok) throw new Error(json?.message || json?.error || `Request failed: ${res.status}`);
  return json;
}

export type DeliverySettingsSnapshot = {
  profile: {
    name: string;
    email?: string;
    phone?: string;
    profilePic?: string;
    mode: 'OFFLINE' | 'ONLINE_AVAILABLE' | 'ONLINE_BUSY' | 'PAUSED';
    hasActiveOrder: boolean;
    statusReason: string;
    assignedCity: string;
    vehicleType: string;
    assignedArea: { id: string; name: string; city: string } | null;
  };
  notificationSettings: {
    nearbyOrderAlerts: boolean;
    maxDispatchRadiusKm: number;
  };
  bankDetails: {
    accountName: string;
    accountNumberLast4: string;
    ifsc: string;
    isVerified: boolean;
    hasAccount: boolean;
  };
};

export async function getDeliverySettings(idToken: string): Promise<DeliverySettingsSnapshot> {
  const response = await authFetch('/api/delivery-partner/settings', idToken);
  return response.settings;
}

export async function updateDeliverySettings(
  idToken: string,
  update: {
    name?: string;
    deliveryProfile?: {
      notificationSettings?: {
        nearbyOrderAlerts?: boolean;
        maxDispatchRadiusKm?: number;
      };
    };
    bankDetails?: {
      accountName: string;
      accountNumber: string;
      ifsc: string;
    };
    address?: {
      state?: string;
      zipCode?: string;
    };
  },
) {
  return authFetch('/api/auth/update-user', idToken, {
    method: 'PATCH',
    body: JSON.stringify(update),
  });
}

// ─── Presence ────────────────────────────────────────────────────────────────

export type DeliveryModeCoords = {
  lat: number;
  lng: number;
  heading?: number;
  speedKmph?: number;
  accuracyMeters?: number;
};

export async function setDeliveryMode(
  idToken: string,
  mode: 'OFFLINE' | 'ONLINE_AVAILABLE' | 'ONLINE_BUSY' | 'PAUSED',
  coords?: DeliveryModeCoords,
) {
  const payload: Record<string, any> = { mode };
  if (coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lng)) {
    payload.lat = coords.lat;
    payload.lng = coords.lng;
    if (coords.heading !== undefined) payload.heading = coords.heading;
    if (coords.speedKmph !== undefined) payload.speedKmph = coords.speedKmph;
    if (coords.accuracyMeters !== undefined) payload.accuracyMeters = coords.accuracyMeters;
  }
  return authFetch('/api/delivery-partner/mode', idToken, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function updateLiveLocation(
  idToken: string,
  lat: number,
  lng: number,
  heading?: number,
  speedKmph?: number,
  accuracyMeters?: number,
) {
  return authFetch('/api/delivery-partner/location', idToken, {
    method: 'PATCH',
    body: JSON.stringify({
      lat,
      lng,
      heading,
      speedKmph,
      accuracyMeters,
      clientTimestamp: new Date().toISOString(),
    }),
  });
}

// ─── Dispatch ─────────────────────────────────────────────────────────────────

export async function getDispatchFeed(idToken: string) {
  return authFetch('/api/delivery-partner/dispatch-feed', idToken);
}

export async function getNearbyOrders(idToken: string) {
  return authFetch('/api/delivery-partner/nearby-orders', idToken);
}

export async function acceptDispatch(idToken: string, orderId: string) {
  return authFetch(`/api/orders/${orderId}/accept-dispatch`, idToken, {
    method: 'POST',
  });
}

export async function rejectDispatch(idToken: string, orderId: string) {
  return authFetch(`/api/orders/${orderId}/reject-dispatch`, idToken, {
    method: 'POST',
  });
}

// ─── Order Flow ───────────────────────────────────────────────────────────────

export async function markArrivedAtPickup(idToken: string, orderId: string) {
  return authFetch(`/api/orders/${orderId}/arrived-pickup`, idToken, {
    method: 'POST',
  });
}

export async function markPickedUp(idToken: string, orderId: string) {
  return authFetch(`/api/orders/${orderId}/picked-up`, idToken, {
    method: 'POST',
  });
}

export async function markArrivedAtCustomer(idToken: string, orderId: string) {
  return authFetch(`/api/orders/${orderId}/arrived-customer`, idToken, {
    method: 'POST',
  });
}

export async function completeDelivery(idToken: string, orderId: string, otp: string) {
  return authFetch(`/api/orders/${orderId}/complete-delivery`, idToken, {
    method: 'PATCH',
    body: JSON.stringify({ otp }),
  });
}

/**
 * Generate dynamic UPI QR Code for COD orders (Digital COD)
 * POST /api/payments/generate-qr/:orderId
 */
export async function generateOrderQR(idToken: string, orderId: string) {
  return authFetch(`/api/payments/generate-qr/${orderId}`, idToken, {
    method: 'POST',
  });
}

export async function getOrderTracking(idToken: string, orderId: string) {
  return authFetch(`/api/orders/${orderId}/tracking`, idToken);
}

// ─── Wallet ───────────────────────────────────────────────────────────────────

export async function getMyWallet(idToken: string) {
  return authFetch('/api/delivery-partner/wallet', idToken);
}

export async function getWalletTransactions(idToken: string, page = 1, limit = 20) {
  return authFetch(`/api/delivery-partner/wallet/transactions?page=${page}&limit=${limit}`, idToken);
}

export async function getMySettlements(idToken: string) {
  return authFetch('/api/payments/settlements/my', idToken);
}

// ─── Analytics ────────────────────────────────────────────────────────────────

export async function getMyAnalytics(idToken: string) {
  try {
    return await authFetch('/api/delivery-partner/analytics', idToken);
  } catch (err) {
    console.warn('[deliveryApi] Analytics request error, attempting wallet fallback:', err);
    // Fallback: derive analytics from the wallet endpoint if analytics fails
    const wallet = await authFetch('/api/delivery-partner/wallet', idToken);
    const meta = wallet.meta || {};
    const earn = wallet.earningsWallet || {};
    const cash = wallet.cashInHandWallet || {};
    const summary = wallet.transactionSummary || {};
    return {
      analytics: {
        totalDeliveries: (summary.cashCollectionCount || 0) + (summary.onlineCommissionCount || 0),
        totalDistanceKm: meta.totalDistanceKm || 0,
        perKmRate: meta.perKmRate || 10,
        totalEarnings: earn.balance || 0,
        totalOnlineOrders: summary.onlineCommissionCount || 0,
        totalCODOrders: summary.cashCollectionCount || 0,
        totalCashCollected: cash.totalCashCollected || 0,
        currentCashInHand: cash.cashInHand || 0,
        currentEarningsBalance: earn.balance || 0,
        avgDeliveryFormatted: '--',
      },
      recentTrips: [],
    };
  }
}
