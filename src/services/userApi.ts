import { appConfig } from '../config/appConfig';

const BASE = appConfig.apiBaseUrl;

async function get(path: string, token?: string) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, { headers });
  const json = await res.json();
  if (!res.ok) throw new Error(json.message || json.error || 'Request failed');
  return json;
}

async function post(path: string, body: object, token: string) {
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.message || json.error || 'Request failed');
  return json;
}

async function patch(path: string, body: object, token: string) {
  const res = await fetch(`${BASE}${path}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.message || json.error || 'Request failed');
  return json;
}

async function del(path: string, token: string) {
  const res = await fetch(`${BASE}${path}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.message || json.error || 'Request failed');
  return json;
}

/** GET /api/delivery-areas/check — Resolve whether coordinates are serviceable */
export const checkDeliveryArea = (lat: number, lng: number) =>
  get(`/api/delivery-areas/check?lat=${encodeURIComponent(String(lat))}&lng=${encodeURIComponent(String(lng))}`);

/** GET /api/banners?activeOnly=true — Active home banners (optionally scoped by location) */
export const getHomeBanners = async (params?: {
  lat?: number;
  lng?: number;
  city?: string;
  deliveryAreaId?: string;
}) => {
  const qs = new URLSearchParams({ activeOnly: 'true' });
  if (params?.lat != null && params?.lng != null) {
    qs.set('lat', String(params.lat));
    qs.set('lng', String(params.lng));
  }
  if (params?.city) qs.set('city', params.city);
  if (params?.deliveryAreaId) qs.set('deliveryAreaId', params.deliveryAreaId);
  const res = await get(`/api/banners?${qs.toString()}`);
  return {
    banners: res.data || res.banners || [],
    ...res,
  };
};

/** GET /api/restaurants — All active restaurants (with optional location, delivery area & cuisine filter) */
export const getRestaurants = (params?: {
  search?: string;
  cuisine?: string;
  lat?: number;
  lng?: number;
  maxDistanceKm?: number;
  deliveryAreaId?: string;
  sortBy?: string;
  page?: number;
  limit?: number;
}) => {
  const q = new URLSearchParams();
  if (params?.search) q.set('search', params.search);
  if (params?.cuisine) q.set('cuisine', params.cuisine);
  if (params?.lat !== undefined && params?.lat !== null) q.set('lat', String(params.lat));
  if (params?.lng !== undefined && params?.lng !== null) q.set('lng', String(params.lng));
  if (params?.maxDistanceKm !== undefined && params?.maxDistanceKm !== null) q.set('maxDistanceKm', String(params.maxDistanceKm));
  if (params?.deliveryAreaId) q.set('deliveryAreaId', params.deliveryAreaId);
  if (params?.sortBy) q.set('sortBy', params.sortBy);
  if (params?.page) q.set('page', String(params.page));
  q.set('limit', String(params?.limit ?? 20));
  return get(`/api/restaurants?${q.toString()}`);
};

/** GET /api/restaurants/search — Advanced real-time restaurant search */
export const searchRestaurants = (params: {
  q?: string;
  cuisine?: string;
  type?: string;
  isOpen?: boolean;
  lat?: number;
  lng?: number;
  deliveryAreaId?: string;
  maxDistanceKm?: number;
  sortBy?: 'rating' | 'distance' | 'nearest' | 'delivery_time' | 'newest';
  page?: number;
  limit?: number;
}) => {
  const q = new URLSearchParams();
  if (params.q) q.set('q', params.q);
  if (params.cuisine) q.set('cuisine', params.cuisine);
  if (params.type) q.set('type', params.type);
  if (params.isOpen !== undefined) q.set('isOpen', String(params.isOpen));
  if (params.lat !== undefined) q.set('lat', String(params.lat));
  if (params.lng !== undefined) q.set('lng', String(params.lng));
  if (params.deliveryAreaId) q.set('deliveryAreaId', params.deliveryAreaId);
  if (params.maxDistanceKm !== undefined) q.set('maxDistanceKm', String(params.maxDistanceKm));
  if (params.sortBy) q.set('sortBy', params.sortBy);
  if (params.page) q.set('page', String(params.page));
  if (params.limit) q.set('limit', String(params.limit));
  return get(`/api/restaurants/search?${q.toString()}`);
};

/** GET /api/items/search — Advanced real-time menu item search */
export const searchItems = (params: {
  q?: string;
  restaurantId?: string;
  category?: string;
  isVeg?: boolean;
  isAvailable?: boolean | 'all';
  minPrice?: number;
  maxPrice?: number;
  sortBy?: 'price_asc' | 'price_desc' | 'popular' | 'newest' | 'nearest';
  lat?: number;
  lng?: number;
  deliveryAreaId?: string;
  maxDistanceKm?: number;
  page?: number;
  limit?: number;
}) => {
  const q = new URLSearchParams();
  if (params.q) q.set('q', params.q);
  if (params.restaurantId) q.set('restaurantId', params.restaurantId);
  if (params.category) q.set('category', params.category);
  if (params.isVeg !== undefined) q.set('isVeg', String(params.isVeg));
  if (params.isAvailable !== undefined) q.set('isAvailable', String(params.isAvailable));
  if (params.minPrice !== undefined) q.set('minPrice', String(params.minPrice));
  if (params.maxPrice !== undefined) q.set('maxPrice', String(params.maxPrice));
  if (params.sortBy) q.set('sortBy', params.sortBy);
  if (params.lat !== undefined) q.set('lat', String(params.lat));
  if (params.lng !== undefined) q.set('lng', String(params.lng));
  if (params.deliveryAreaId) q.set('deliveryAreaId', params.deliveryAreaId);
  if (params.maxDistanceKm !== undefined) q.set('maxDistanceKm', String(params.maxDistanceKm));
  if (params.page) q.set('page', String(params.page));
  if (params.limit) q.set('limit', String(params.limit));
  return get(`/api/items/search?${q.toString()}`);
};

/** GET /api/restaurants/:id — Single restaurant detail */
export const getRestaurantById = (id: string, params?: { lat?: number; lng?: number }) => {
  const qs = new URLSearchParams();
  if (params?.lat != null && params?.lng != null) {
    qs.set('lat', String(params.lat));
    qs.set('lng', String(params.lng));
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return get(`/api/restaurants/${id}${suffix}`);
};

/** GET /api/items/restaurant/:restaurantId — Menu items for a restaurant */
export const getMenuItems = (restaurantId: string, params?: { lat?: number; lng?: number }) => {
  const qs = new URLSearchParams();
  if (params?.lat != null && params?.lng != null) {
    qs.set('lat', String(params.lat));
    qs.set('lng', String(params.lng));
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return get(`/api/items/restaurant/${restaurantId}${suffix}`);
};

/** GET /api/orders/my-orders — Logged-in user's order history */
export const getMyOrders = (token: string) => get('/api/orders/my-orders', token);

/** GET /api/orders/:id — Single order detail */
export const getOrderById = (id: string, token: string) => get(`/api/orders/${id}`, token);

/** GET /api/orders/:id/tracking — Delivery tracking snapshot */
export const getOrderTracking = (id: string, token: string) =>
  get(`/api/orders/${id}/tracking`, token);

/** POST /api/orders — Place a new order */
export const placeOrder = (token: string, body: object) => post('/api/orders', body, token);

/** POST /api/orders/checkout-preview — Preview dynamic pricing, taxes & delivery charges */
export const checkoutPreview = (
  token: string,
  body: {
    items: Array<{ itemId: string; name?: string; quantity: number; addons?: any[] }>;
    restaurantId: string;
    promoCode?: string;
    fulfillment?: any;
  },
) => post('/api/orders/checkout-preview', body, token);

/** POST /api/payments/verify-payment/:orderId — Verify Razorpay payment signature */
export const verifyPayment = (
  token: string,
  orderId: string,
  body: {
    razorpay_payment_id: string;
    razorpay_order_id: string;
    razorpay_signature: string;
  },
) => post(`/api/payments/verify-payment/${orderId}`, body, token);

/** POST /api/orders/:id/cancel-payment — Cancel/void unpaid order */
export const cancelUnpaidOrder = (token: string, orderId: string) =>
  post(`/api/orders/${orderId}/cancel-payment`, {}, token);

/** POST /api/orders/:id/cancel — Customer cancels order (only allowed while status is PLACED) */
export const cancelOrder = (token: string, orderId: string, reason?: string) =>
  post(`/api/orders/${orderId}/cancel`, { reason: reason || 'Cancelled by customer' }, token);

/**
 * GET /api/coupons — Customer-facing active coupons
 * Returns active, non-expired coupons available for checkout or home display
 */
export const getCoupons = async (token?: string, restaurantId?: string) => {
  const q = new URLSearchParams();
  if (restaurantId) q.set('restaurantId', restaurantId);
  const path = `/api/coupons${q.toString() ? `?${q.toString()}` : ''}`;
  try {
    const res = await get(path, token);
    return {
      coupons: res.coupons || res.data || [],
      data: res.data || res.coupons || [],
    };
  } catch {
    return { coupons: [], data: [] };
  }
};

export const getPendingDeliveryPartnerReviews = (token: string) =>
  get('/api/reviews/delivery-partner/pending', token);

export const submitDeliveryPartnerReview = (
  token: string,
  review: { orderId: string; rating: number; comment?: string },
) => post('/api/reviews/delivery-partner', review, token);

/** GET /api/auth/addresses — User's saved addresses */
export const getAddresses = (token: string) => get('/api/auth/addresses', token);

/** POST /api/auth/addresses — Add a new address */
export const addAddress = (token: string, body: object) => post('/api/auth/addresses', body, token);

/** PATCH /api/auth/addresses/:id — Update an existing address */
export const updateAddress = (token: string, id: string, body: object) =>
  patch(`/api/auth/addresses/${id}`, body, token);

/** DELETE /api/auth/addresses/:id — Delete an address */
export const deleteAddress = (token: string, id: string) => del(`/api/auth/addresses/${id}`, token);

/** PATCH /api/auth/addresses/:id/default — Set default address */
export const setDefaultAddress = (token: string, id: string) =>
  patch(`/api/auth/addresses/${id}/default`, {}, token);
