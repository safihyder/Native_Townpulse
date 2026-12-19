/**
 * CartScreen.tsx — Review cart, apply coupon, choose payment, place order
 */

import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { appConfig } from '../../config/appConfig';
import { useCart } from '../../context/CartContext';
import { ChevronLeftIcon, LocationPinIcon } from '../../components/SvgIcons';
import { LocationSelectorModal } from './LocationSelectorModal';
import { useToast } from '../../context/ToastContext';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { PressableScale } from '../../components/PressableScale';
import { PaymentFailedModal } from '../../components/PaymentFailedModal';
import { cancelUnpaidOrder, getCoupons, verifyPayment } from '../../services/userApi';
import { theme } from '../../theme/tokens';

interface Props {
  idToken: string;
  user?: { email?: string; phone?: string; name?: string };
  onBack: () => void;
  onOrderPlaced: () => void;
  fulfillmentType?: 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY';
}

interface ApiCoupon {
  _id?: string;
  code: string;
  description?: string;
  type?: 'flat' | 'percent';
  discountType?: 'PERCENTAGE' | 'FLAT';
  discount?: number;
  discountValue?: number;
  maxDiscount?: number | null;
  minOrderAmount?: number;
  minOrderValue?: number;
  discountAmount?: number;
}

type PaymentMode = 'ONLINE' | 'CASH';

function normalizeCoupon(raw: any): ApiCoupon {
  return {
    _id: raw?._id,
    code: String(raw?.code ?? '').toUpperCase(),
    description: raw?.description,
    type: raw?.type,
    discountType: raw?.discountType,
    discount: raw?.discount,
    discountValue: raw?.discountValue,
    maxDiscount: raw?.maxDiscount ?? null,
    minOrderAmount: raw?.minOrderAmount,
    minOrderValue: raw?.minOrderValue,
    discountAmount: raw?.discountAmount,
  };
}

function isPercentCoupon(c: ApiCoupon): boolean {
  return c.discountType === 'PERCENTAGE' || c.type === 'percent';
}

function getCouponValue(c: ApiCoupon): number {
  return Number(c.discountValue ?? c.discount ?? 0);
}

function getCouponMinOrder(c: ApiCoupon): number {
  return Number(c.minOrderValue ?? c.minOrderAmount ?? 0);
}

async function fetchCoupons(idToken: string, restaurantId: string | null): Promise<ApiCoupon[]> {
  const res = await getCoupons(idToken, restaurantId || undefined);
  const list = Array.isArray(res?.coupons) ? res.coupons : [];
  return list.map(normalizeCoupon).filter((c: ApiCoupon) => Boolean(c.code));
}

async function validateCoupon(
  idToken: string,
  code: string,
  subtotal: number,
  restaurantId: string | null,
): Promise<{ coupon: ApiCoupon; discountAmount: number }> {
  const cleanCode = code.trim().toUpperCase();
  const res = await fetch(`${appConfig.apiBaseUrl}/api/promocodes/validate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: JSON.stringify({ code: cleanCode, orderValue: subtotal, restaurantId }),
  });
  const json = await res.json();
  if (!res.ok || json?.success === false) {
    throw new Error(json?.message || json?.error || 'Invalid promo code');
  }
  const rawCoupon = json.coupon ?? json.promoCode ?? json.data?.coupon ?? json.data?.promoCode ?? { code: cleanCode };
  const discountAmount = Number(json.discountAmount ?? json.data?.discountAmount ?? 0);
  return { coupon: normalizeCoupon(rawCoupon), discountAmount };
}

export default function CartScreen({
  idToken,
  user,
  onBack,
  onOrderPlaced,
  fulfillmentType = 'DELIVERY',
}: Props) {
  const { cart, itemCount, subtotal, setQty, clearCart, setDeliveryAddress } = useCart();
  const { showToast } = useToast();
  const [payment, setPayment] = useState<PaymentMode>('CASH');
  const [appliedCoupon, setApplied] = useState<ApiCoupon | null>(null);
  const [promoInput, setPromoInput] = useState('');
  const [previewPromoDiscount, setPreviewPromoDiscount] = useState<number | null>(null);
  const [coupons, setCoupons] = useState<ApiCoupon[]>([]);
  const [loading, setLoading] = useState(false);
  const [applyingCode, setApplyingCode] = useState<string | null>(null);
  const [locModalVisible, setLocModalVisible] = useState(false);
  const [clearConfirmVisible, setClearConfirmVisible] = useState(false);
  const [showPaymentFailedModal, setShowPaymentFailedModal] = useState(false);

  const [taxRate, setTaxRate] = useState(0);
  const [appliedTaxes, setAppliedTaxes] = useState<
    Array<{
      code: string;
      name: string;
      rate: number;
      rateType?: 'PERCENTAGE' | 'FIXED';
      isWaived?: boolean;
      amount: number;
    }>
  >([]);
  const [previewTaxTotal, setPreviewTaxTotal] = useState<number | null>(null);
  const [previewItemsTotal, setPreviewItemsTotal] = useState<number | null>(null);
  const [previewPackagingFeeTotal, setPreviewPackagingFeeTotal] = useState<number | null>(null);
  const [previewPlatformFee, setPreviewPlatformFee] = useState<number | null>(null);
  const [previewGrandTotal, setPreviewGrandTotal] = useState<number | null>(null);
  const [taxDropdownOpen, setTaxDropdownOpen] = useState(false);
  const [restaurantDeliveryFee, setRestaurantDeliveryFee] = useState(0);
  const [deliveryFee, setDeliveryFee] = useState(0);
  const [serviceabilityError, setServiceabilityError] = useState<string | null>(null);
  const [restaurantClosedError, setRestaurantClosedError] = useState<string | null>(null);

  const deliveryLat = cart.deliveryAddress?.coordinates?.lat ?? cart.deliveryAddress?.lat;
  const deliveryLng = cart.deliveryAddress?.coordinates?.lng ?? cart.deliveryAddress?.lng;

  useEffect(() => {
    setApplied(null);
    setPreviewPromoDiscount(null);
    setPromoInput('');
    if (cart.restaurantId) {
      fetchCoupons(idToken, cart.restaurantId).then(setCoupons);
    } else {
      setCoupons([]);
    }
  }, [cart.restaurantId, idToken]);

  useEffect(() => {
    if (!appliedCoupon) return;
    const minOrder = getCouponMinOrder(appliedCoupon);
    if (minOrder > 0 && subtotal < minOrder) {
      setApplied(null);
      setPreviewPromoDiscount(null);
      setPreviewGrandTotal(null);
      showToast({
        type: 'info',
        title: 'Promo Removed',
        body: `${appliedCoupon.code} requires a minimum order of ₹${minOrder}.`,
      });
    }
  }, [subtotal, appliedCoupon, showToast]);

  useEffect(() => {
    if (!cart.restaurantId) return;
    let cancelled = false;
    setServiceabilityError(null);
    setRestaurantClosedError(null);

    const hasCoords = deliveryLat != null && deliveryLng != null;
    const coordQs = hasCoords
      ? `?lat=${encodeURIComponent(String(deliveryLat))}&lng=${encodeURIComponent(String(deliveryLng))}`
      : '';

    fetch(`${appConfig.apiBaseUrl}/api/restaurants/${cart.restaurantId}${coordQs}`, {
      headers: { Authorization: `Bearer ${idToken}` },
    })
      .then(res => res.json())
      .then(json => {
        if (cancelled) return;
        const doc = json?.data ?? json;
        if (doc?.deliveryFee !== undefined) {
          const restFee = Number(doc.deliveryFee) || 0;
          setRestaurantDeliveryFee(restFee);
          if (restFee > 0) {
            setDeliveryFee(restFee);
          }
        }
        if (doc?.isOpen === false) {
          setRestaurantClosedError(
            'This restaurant is currently closed and is not accepting orders right now.',
          );
        }
        if (fulfillmentType === 'DELIVERY' && doc?.isServiceable === false) {
          setServiceabilityError(
            doc.serviceableMessage || 'This restaurant does not deliver to your selected address.',
          );
        }
      })
      .catch(err => console.warn('Failed to fetch restaurant info', err));

    if (cart.items.length > 0) {
      fetch(`${appConfig.apiBaseUrl}/api/orders/checkout-preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({
          restaurantId: cart.restaurantId,
          items: cart.items.map(i => ({
            itemId: i.itemId,
            name: i.name,
            variantName: i.variantName,
            quantity: i.quantity,
            addons: i.addons || [],
          })),
          ...(appliedCoupon?.code ? { promoCode: appliedCoupon.code } : {}),
          fulfillment: {
            type: fulfillmentType,
            ...(hasCoords
              ? { address: { coordinates: { lat: Number(deliveryLat), lng: Number(deliveryLng) } } }
              : {}),
            ...(restaurantDeliveryFee > 0 ? { deliveryFee: restaurantDeliveryFee } : {}),
          },
        }),
      })
        .then(async res => ({ ok: res.ok, json: await res.json().catch(() => ({})) }))
        .then(({ ok, json }) => {
          if (cancelled) return;
          if (!ok || json?.success === false) {
            if (fulfillmentType === 'DELIVERY') {
              setServiceabilityError(
                json?.error ||
                json?.message ||
                "Your delivery address is outside this restaurant's serviceable area.",
              );
            }
            return;
          }
          const p = json?.data?.pricing;
          if (typeof p?.itemsTotal === 'number') {
            setPreviewItemsTotal(p.itemsTotal);
          } else {
            setPreviewItemsTotal(null);
          }
          if (typeof p?.packagingFeeTotal === 'number') {
            setPreviewPackagingFeeTotal(p.packagingFeeTotal);
          } else {
            setPreviewPackagingFeeTotal(null);
          }
          if (typeof p?.platformFee === 'number') {
            setPreviewPlatformFee(p.platformFee);
          } else {
            setPreviewPlatformFee(null);
          }
          if (p?.taxTotal !== undefined) {
            const fetchedTaxTotal = p.taxTotal;
            const currentSubtotal = cart.items.reduce(
              (acc, i) => acc + (i.price + (i.addonTotal || 0)) * i.quantity,
              0,
            );
            setTaxRate(currentSubtotal > 0 ? fetchedTaxTotal / currentSubtotal : 0);
            setPreviewTaxTotal(fetchedTaxTotal);
          }
          if (typeof p?.deliveryFee === 'number') {
            setDeliveryFee(p.deliveryFee);
          }
          if (typeof p?.promoDiscount === 'number') {
            setPreviewPromoDiscount(p.promoDiscount);
          } else {
            setPreviewPromoDiscount(null);
          }
          if (typeof p?.grandTotal === 'number') {
            setPreviewGrandTotal(p.grandTotal);
          } else {
            setPreviewGrandTotal(null);
          }
          if (Array.isArray(p?.appliedCustomerTaxes)) {
            setAppliedTaxes(p.appliedCustomerTaxes);
          } else {
            setAppliedTaxes([]);
          }
        })
        .catch(err => console.warn('Failed to fetch checkout preview', err));
    }

    return () => {
      cancelled = true;
    };
  }, [
    cart.restaurantId,
    cart.items,
    fulfillmentType,
    deliveryLat,
    deliveryLng,
    idToken,
    restaurantDeliveryFee,
    appliedCoupon?.code,
  ]);

  // Pricing
  const displayItemsTotal = previewItemsTotal != null ? Math.round(previewItemsTotal) : subtotal;
  const packagingFee = previewPackagingFeeTotal != null ? Math.round(previewPackagingFeeTotal) : 0;
  const platformFee = previewPlatformFee != null ? Math.round(previewPlatformFee) : 0;
  const tax = previewTaxTotal != null ? Math.round(previewTaxTotal) : Math.round(subtotal * taxRate);
  const delivery = fulfillmentType === 'DELIVERY' ? deliveryFee : 0;
  const discount =
    appliedCoupon && previewPromoDiscount != null
      ? previewPromoDiscount
      : appliedCoupon?.discountAmount ?? 0;
  const total =
    previewGrandTotal != null
      ? Math.max(0, Math.round(previewGrandTotal))
      : Math.max(0, displayItemsTotal + packagingFee + platformFee + tax + delivery - discount);

  // Separate dynamic delivery rules in appliedCustomerTaxes from Taxes & Charges for display
  const isDeliveryTaxRule = (rule: { code?: string; name?: string }) =>
    /DELIVERY/i.test(rule.code || '') || /delivery/i.test(rule.name || '');
  const deliveryTaxRules = fulfillmentType === 'DELIVERY' ? appliedTaxes.filter(isDeliveryTaxRule) : [];
  const nonDeliveryTaxRules =
    fulfillmentType === 'DELIVERY' ? appliedTaxes.filter(r => !isDeliveryTaxRule(r)) : appliedTaxes;
  const deliveryTaxTotal = Math.round(
    deliveryTaxRules.reduce((sum, r) => sum + Number(r.amount || 0), 0),
  );
  const displayDelivery = delivery > 0 ? delivery : deliveryTaxTotal;
  const displayTax = delivery === 0 && deliveryTaxRules.length > 0 ? Math.max(0, tax - deliveryTaxTotal) : tax;
  const displayTaxRules = delivery === 0 && deliveryTaxRules.length > 0 ? nonDeliveryTaxRules : appliedTaxes;

  const handleApplyPromoCode = async (rawCode: string) => {
    const cleanCode = rawCode.trim().toUpperCase();
    if (!cleanCode) {
      showToast({ type: 'warning', title: 'Enter Code', body: 'Please enter a promo code to apply.' });
      return;
    }
    if (appliedCoupon?.code === cleanCode) {
      setApplied(null);
      setPreviewPromoDiscount(null);
      setPromoInput('');
      return;
    }
    setApplyingCode(cleanCode);
    try {
      const { coupon, discountAmount } = await validateCoupon(
        idToken,
        cleanCode,
        subtotal,
        cart.restaurantId,
      );
      setApplied({ ...coupon, discountAmount });
      setPreviewPromoDiscount(null);
      setPreviewGrandTotal(null);
      setPromoInput('');
      showToast({
        type: 'success',
        title: 'Promo Applied!',
        body: `${coupon.code} applied (₹${Math.round(discountAmount)} off).`,
      });
    } catch (e: any) {
      showToast({ type: 'error', title: 'Promo Error', body: e.message });
    } finally {
      setApplyingCode(null);
    }
  };

  const handleApplyCoupon = async (c: ApiCoupon) => {
    await handleApplyPromoCode(c.code);
  };

  const handleRemoveCoupon = () => {
    setApplied(null);
    setPreviewPromoDiscount(null);
    setPreviewGrandTotal(null);
    setPromoInput('');
  };

  const handlePlaceOrder = async () => {
    if (!cart.restaurantId || cart.items.length === 0) return;

    if (
      fulfillmentType === 'DELIVERY' &&
      (!cart.deliveryAddress || (!cart.deliveryAddress.coordinates && !cart.deliveryAddress.lat))
    ) {
      showToast({
        type: 'warning',
        title: 'Address Required',
        body: 'Please select a delivery location before placing an order.',
      });
      return;
    }

    if (restaurantClosedError) {
      showToast({ type: 'warning', title: 'Restaurant Closed', body: restaurantClosedError });
      return;
    }

    if (fulfillmentType === 'DELIVERY' && serviceabilityError) {
      showToast({ type: 'error', title: 'Delivery Unavailable', body: serviceabilityError });
      return;
    }

    setLoading(true);
    try {
      const body = {
        restaurantId: cart.restaurantId,
        items: cart.items.map(i => {
          const unitPrice = i.price + (i.addonTotal || 0);
          return {
            itemId: i.itemId,
            name: i.name,
            quantity: i.quantity,
            variantName: i.variantName,
            addons: i.addons,
            pricing: {
              unitPrice: i.price,
              finalPrice: unitPrice,
              taxAmount: Math.round(unitPrice * taxRate),
              packagingFee: 0,
            },
            itemTotal: unitPrice * i.quantity,
          };
        }),
        fulfillment: {
          type: fulfillmentType,
          address: cart.deliveryAddress
            ? {
              street: cart.deliveryAddress.name || 'Other',
              city: cart.deliveryAddress.fullAddress || '',
              coordinates: {
                lat: cart.deliveryAddress.coordinates?.lat ?? cart.deliveryAddress.lat,
                lng: cart.deliveryAddress.coordinates?.lng ?? cart.deliveryAddress.lng,
              },
            }
            : undefined,
        },
        pricing: {
          itemsTotal: displayItemsTotal,
          packagingFeeTotal: packagingFee,
          taxTotal: tax,
          ...(appliedTaxes.length > 0 ? { appliedCustomerTaxes: appliedTaxes } : {}),
          deliveryFee: delivery,
          platformFee,
          discountTotal: discount,
          grandTotal: total,
        },
        payment: {
          mode: payment,
          status: 'PENDING',
          paidAmount: payment === 'CASH' ? 0 : total,
        },
        ...(appliedCoupon?.code
          ? { promoCode: appliedCoupon.code, coupon: appliedCoupon.code }
          : {}),
      };

      const res = await fetch(`${appConfig.apiBaseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || 'Order failed');

      const newOrder = json.order;
      let orderConfirmedMessage = `Order #${newOrder?.orderId ?? 'confirmed'} placed.\nPayment: Cash on Delivery`;

      if (payment === 'ONLINE') {
        try {
          const rzRes = await fetch(`${appConfig.apiBaseUrl}/api/payments/create-order/${newOrder.orderId}`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${idToken}` },
          });
          const rzJson = await rzRes.json();
          if (!rzRes.ok || !rzJson.success) throw new Error(rzJson.message || 'Failed to initialize payment');

          const RazorpayCheckout = require('react-native-razorpay').default;
          const cleanContact = (user?.phone || '9999999999').replace(/[^0-9]/g, '').slice(-10);
          const cleanEmail =
            user?.email && user.email.includes('@') ? user.email.trim() : 'customer@townpulse.com';

          const options = {
            description: `Order #${newOrder.orderId}`,
            currency: rzJson.currency || 'INR',
            key: rzJson.razorpayKey || appConfig.razorpayKeyId,
            amount: Math.round(Number(rzJson.amount || total * 100)),
            name: appConfig.brandName || 'TownPulse',
            order_id: rzJson.razorpayOrderId,
            prefill: {
              email: cleanEmail,
              contact: cleanContact,
              name: user?.name || 'Customer',
            },
            theme: { color: theme.colors.brandPrimary },
          };

          const openCheckout = (opts: any): Promise<any> =>
            new Promise((resolve, reject) => {
              let settled = false;
              const timer = setTimeout(() => {
                if (!settled) {
                  settled = true;
                  reject(new Error('Payment session timed out. Please try again.'));
                }
              }, 300000);

              RazorpayCheckout.open(opts)
                .then((data: any) => {
                  if (!settled) {
                    settled = true;
                    clearTimeout(timer);
                    resolve(data);
                  }
                })
                .catch((error: any) => {
                  if (!settled) {
                    settled = true;
                    clearTimeout(timer);
                    reject(error);
                  }
                });
            });

          const data = await openCheckout(options);
          const targetOrderId = newOrder?._id || newOrder?.orderId;
          await verifyPayment(idToken, targetOrderId, {
            razorpay_payment_id: data.razorpay_payment_id,
            razorpay_order_id: data.razorpay_order_id,
            razorpay_signature: data.razorpay_signature,
          });

          orderConfirmedMessage = `Order #${newOrder?.orderId ?? 'confirmed'} placed.\nPayment: Online Successful`;
        } catch {
          try {
            const targetOrderId = newOrder?._id || newOrder?.orderId;
            if (targetOrderId) {
              await cancelUnpaidOrder(idToken, targetOrderId);
            }
          } catch (cancelErr) {
            console.warn('Failed to cancel unpaid order:', cancelErr);
          }
          setShowPaymentFailedModal(true);
          return;
        }
      }

      clearCart();
      showToast({ type: 'success', title: '🎉 Order Placed!', body: orderConfirmedMessage });
      onOrderPlaced();
    } catch (err: any) {
      showToast({ type: 'error', title: 'Error', body: err.message });
    } finally {
      setLoading(false);
    }
  };

  // ── Empty state ──────────────────────────────────────────────────────────────
  if (itemCount === 0) {
    return (
      <View style={cs.root}>
        <StatusBar barStyle="dark-content" backgroundColor={theme.colors.white} />
        <View style={cs.header}>
          <TouchableOpacity onPress={onBack} style={cs.backBtn} activeOpacity={0.75}>
            <ChevronLeftIcon size={20} color={theme.colors.ink900} />
          </TouchableOpacity>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={cs.headerTitle}>Your Cart</Text>
          </View>
          <View style={{ width: 38 }} />
        </View>
        <View style={cs.empty}>
          <View style={cs.emptyIconCircle}>
            <Text style={cs.emptyEmoji}>🛒</Text>
          </View>
          <Text style={cs.emptyTitle}>Your cart is empty</Text>
          <Text style={cs.emptySub}>Add delicious items from a nearby kitchen to get started.</Text>
          <TouchableOpacity style={cs.emptyBtn} onPress={onBack} activeOpacity={0.88}>
            <Text style={cs.emptyBtnText}>Browse Restaurants</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const isOrderBlocked =
    loading || !!restaurantClosedError || (fulfillmentType === 'DELIVERY' && !!serviceabilityError);

  return (
    <View style={cs.root}>
      <StatusBar barStyle="dark-content" backgroundColor={theme.colors.white} />

      {/* Header */}
      <View style={cs.header}>
        <TouchableOpacity onPress={onBack} style={cs.backBtn} activeOpacity={0.75}>
          <ChevronLeftIcon size={20} color={theme.colors.ink900} />
        </TouchableOpacity>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={cs.headerTitle}>Order Confirmation</Text>
          {!!cart.restaurantName && (
            <Text style={cs.headerSub} numberOfLines={1}>
              {cart.restaurantName}
            </Text>
          )}
        </View>
        <TouchableOpacity
          onPress={() => setClearConfirmVisible(true)}
          style={cs.clearPill}
          activeOpacity={0.75}
        >
          <Text style={cs.clearText}>Clear</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={cart.items}
        keyExtractor={item => item.itemId}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={cs.listContent}
        ListHeaderComponent={
          <>
            {restaurantClosedError && (
              <View style={cs.closedWarningBanner}>
                <Text style={cs.closedWarningTitle}>🔒 Restaurant Currently Closed</Text>
                <Text style={cs.closedWarningMsg}>{restaurantClosedError}</Text>
              </View>
            )}

            {fulfillmentType === 'DELIVERY' && (
              <TouchableOpacity
                style={cs.deliveryCard}
                onPress={() => setLocModalVisible(true)}
                activeOpacity={0.85}
              >
                <View style={cs.deliveryPinBadge}>
                  <LocationPinIcon size={18} color={theme.colors.brandPrimary} />
                </View>
                <View style={cs.deliveryInfo}>
                  <Text style={cs.deliveryLabel}>DELIVERING TO</Text>
                  <Text style={cs.deliveryAddressText} numberOfLines={1}>
                    {cart.deliveryAddress?.name ||
                      cart.deliveryAddress?.fullAddress ||
                      'Select a delivery address'}
                  </Text>
                </View>
                <View style={cs.changePill}>
                  <Text style={cs.changePillText}>Change ›</Text>
                </View>
              </TouchableOpacity>
            )}

            <Text style={cs.sectionTitle}>Your Items ({itemCount})</Text>
          </>
        }
        renderItem={({ item }) => {
          const finalItemPrice = item.price + (item.addonTotal || 0);
          const addonText =
            item.addons && item.addons.length > 0
              ? item.addons
                .map(a => `${a.quantity > 1 ? `${a.quantity}x ` : ''}${a.name} (+₹${a.price * a.quantity})`)
                .join(', ')
              : '';
          const sub = [item.variantName, addonText].filter(Boolean).join(' • ');

          return (
            <View style={cs.itemCard}>
              <View style={cs.itemImgWrap}>
                {item.image ? (
                  <Image source={{ uri: item.image }} style={cs.itemImg} resizeMode="cover" />
                ) : (
                  <View style={cs.itemImgFallback}>
                    <Text style={cs.itemImgLetter}>{(item.name || 'F')[0].toUpperCase()}</Text>
                  </View>
                )}
              </View>

              <View style={cs.itemInfo}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <View
                    style={[
                      cs.vegBox,
                      { borderColor: item.isVeg ? '#16A34A' : theme.colors.brandPrimary },
                    ]}
                  >
                    <View
                      style={[
                        cs.vegDot,
                        { backgroundColor: item.isVeg ? '#16A34A' : theme.colors.brandPrimary },
                      ]}
                    />
                  </View>
                  <Text style={cs.itemName} numberOfLines={1}>
                    {item.name}
                  </Text>
                </View>
                {sub ? (
                  <Text style={cs.itemSubtext} numberOfLines={2}>
                    {sub}
                  </Text>
                ) : null}
                {item.freebie?.name ? (
                  <Text style={cs.itemFreebieText} numberOfLines={1}>
                    🎁 Free {item.freebie.quantity && item.freebie.quantity > 1 ? `${item.freebie.quantity}× ` : ''}{item.freebie.name}{item.freebie.variantName ? ` (${item.freebie.variantName})` : ''}
                  </Text>
                ) : null}
                {item.comboItems && item.comboItems.length > 0 ? (
                  <Text style={cs.itemSubtext} numberOfLines={2}>
                    Includes: {item.comboItems.map(c => `${c.quantity && c.quantity > 1 ? `${c.quantity}× ` : ''}${c.name}${c.variantName ? ` (${c.variantName})` : ''}`).join(', ')}
                  </Text>
                ) : null}
                <Text style={cs.itemUnitPrice}>₹{finalItemPrice} each</Text>
              </View>

              <View style={cs.priceAndQty}>
                <Text style={cs.itemPrice}>₹{finalItemPrice * item.quantity}</Text>
                <View style={cs.qtyControls}>
                  <TouchableOpacity
                    style={cs.qtyBtnSmall}
                    onPress={() => setQty(item.itemId, item.quantity - 1)}
                  >
                    <Text style={cs.qtyBtnTextSmall}>−</Text>
                  </TouchableOpacity>
                  <Text style={cs.qtyVal}>{item.quantity}</Text>
                  <TouchableOpacity
                    style={cs.qtyBtnSmall}
                    onPress={() => setQty(item.itemId, item.quantity + 1)}
                  >
                    <Text style={cs.qtyBtnTextSmall}>+</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          );
        }}
        ListFooterComponent={
          <View>
            {/* Promo Code Input & Available Offers */}
            <View style={cs.couponsWrap}>
              <Text style={cs.sectionTitle}>Promo Code</Text>
              {appliedCoupon ? (
                <View style={cs.appliedPromoBanner}>
                  <View style={cs.appliedPromoLeft}>
                    <View style={cs.appliedPromoCheck}>
                      <Text style={cs.appliedPromoCheckText}>✓</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={cs.appliedPromoCode}>{appliedCoupon.code} applied</Text>
                      <Text style={cs.appliedPromoSub}>
                        You save ₹{Math.round(discount)} on this order
                      </Text>
                    </View>
                  </View>
                  <TouchableOpacity
                    onPress={handleRemoveCoupon}
                    style={cs.removePromoPill}
                    activeOpacity={0.75}
                  >
                    <Text style={cs.removePromoText}>Remove</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={cs.promoInputCard}>
                  <TextInput
                    value={promoInput}
                    onChangeText={t => setPromoInput(t.toUpperCase())}
                    placeholder="Enter promo code"
                    placeholderTextColor={theme.colors.ink400}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    style={cs.promoInput}
                    returnKeyType="done"
                    onSubmitEditing={() => handleApplyPromoCode(promoInput)}
                  />
                  <TouchableOpacity
                    style={[
                      cs.promoApplyBtn,
                      (!promoInput.trim() || !!applyingCode) && cs.promoApplyBtnDisabled,
                    ]}
                    onPress={() => handleApplyPromoCode(promoInput)}
                    disabled={!promoInput.trim() || !!applyingCode}
                    activeOpacity={0.85}
                  >
                    {applyingCode && applyingCode === promoInput.trim().toUpperCase() ? (
                      <ActivityIndicator color="#FFFFFF" size="small" />
                    ) : (
                      <Text style={cs.promoApplyText}>Apply</Text>
                    )}
                  </TouchableOpacity>
                </View>
              )}

              {coupons.length > 0 && (
                <>
                  <Text style={cs.offersSubTitle}>Available Offers</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 12 }}
                  >
                    {coupons.map(c => {
                      const isActive = appliedCoupon?.code === c.code;
                      const isApplying = applyingCode === c.code;
                      const minOrder = getCouponMinOrder(c);
                      const value = getCouponValue(c);
                      const isEligible = subtotal >= minOrder;

                      return (
                        <TouchableOpacity
                          key={c.code}
                          style={[
                            cs.couponCard,
                            isActive && cs.couponCardActive,
                            !isEligible && { opacity: 0.55 },
                          ]}
                          onPress={() => isEligible && handleApplyCoupon(c)}
                          activeOpacity={0.85}
                          disabled={!isEligible || !!applyingCode}
                        >
                          <View style={cs.couponContent}>
                            <Text style={cs.couponDiscount}>
                              {isPercentCoupon(c) ? `${value}% OFF` : `₹${value} OFF`}
                            </Text>
                            <Text style={cs.couponCode}>Code: {c.code}</Text>
                            {minOrder > 0 && (
                              <Text style={cs.couponMin}>Min order ₹{minOrder}</Text>
                            )}
                          </View>
                          <View style={[cs.couponBadge, isActive && cs.couponBadgeActive]}>
                            {isApplying ? (
                              <ActivityIndicator color="#FFF" size="small" />
                            ) : (
                              <Text style={cs.couponBadgeText}>{isActive ? '✓' : 'APPLY'}</Text>
                            )}
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </>
              )}
            </View>

            {/* Bill Summary Card */}
            <View style={cs.billCard}>
              <Text style={cs.billHeading}>Bill Summary</Text>

              <View style={cs.billRow}>
                <Text style={cs.billLabel}>Item Total ({itemCount} items)</Text>
                <Text style={cs.billValue}>₹{displayItemsTotal}</Text>
              </View>

              {packagingFee > 0 && (
                <View style={cs.billRow}>
                  <Text style={cs.billLabel}>Packaging Fee</Text>
                  <Text style={cs.billValue}>₹{packagingFee}</Text>
                </View>
              )}

              {platformFee > 0 && (
                <View style={cs.billRow}>
                  <Text style={cs.billLabel}>Platform Fee</Text>
                  <Text style={cs.billValue}>₹{platformFee}</Text>
                </View>
              )}

              {fulfillmentType === 'DELIVERY' && (
                <View style={cs.billRow}>
                  <Text style={cs.billLabel}>
                    {delivery === 0 && deliveryTaxRules.length > 0 ? 'Delivery Charges' : 'Delivery Fee'}
                  </Text>
                  <Text style={[cs.billValue, displayDelivery === 0 && { color: '#16A34A' }]}>
                    {displayDelivery === 0 ? 'Free' : `₹${displayDelivery}`}
                  </Text>
                </View>
              )}

              {(displayTax > 0 || displayTaxRules.length > 0) && (
                <View>
                  <TouchableOpacity
                    style={cs.billRow}
                    onPress={() => setTaxDropdownOpen(o => !o)}
                    activeOpacity={0.7}
                  >
                    <View style={cs.taxToggleRow}>
                      <Text style={cs.billLabel}>
                        Taxes & Charges{displayTaxRules.length > 1 ? ` (${displayTaxRules.length})` : ''}
                      </Text>
                      <Text style={cs.taxChevron}>{taxDropdownOpen ? '▴' : '▾'}</Text>
                    </View>
                    <Text style={cs.billValue}>₹{displayTax}</Text>
                  </TouchableOpacity>
                  {taxDropdownOpen && (
                    <View style={cs.taxBreakdownBox}>
                      {displayTaxRules.length > 0 ? (
                        displayTaxRules.map((rule, idx) => {
                          const isFixed = rule.rateType === 'FIXED';
                          const hasRateInName = rule.name?.includes('%');
                          const amtStr = Number(rule.amount ?? 0).toFixed(2).replace(/\.00$/, '');
                          return (
                            <View key={rule.code || idx} style={cs.taxRuleRow}>
                              <Text style={cs.taxRuleName}>
                                {rule.name}
                                {!isFixed && !hasRateInName && rule.rate != null ? ` (${rule.rate}%)` : ''}
                              </Text>
                              <Text style={[cs.taxRuleAmount, rule.isWaived && { color: '#16A34A' }]}>
                                {rule.isWaived ? 'Free' : `₹${amtStr}`}
                              </Text>
                            </View>
                          );
                        })
                      ) : (
                        <View style={cs.taxRuleRow}>
                          <Text style={cs.taxRuleName}>
                            GST & Taxes ({(taxRate * 100).toFixed(1).replace(/\.0$/, '')}%)
                          </Text>
                          <Text style={cs.taxRuleAmount}>₹{displayTax}</Text>
                        </View>
                      )}
                    </View>
                  )}
                </View>
              )}

              {discount > 0 && (
                <View style={cs.billRow}>
                  <Text style={[cs.billLabel, { color: '#16A34A', fontWeight: '700' }]}>
                    Coupon Discount ({appliedCoupon?.code})
                  </Text>
                  <Text style={[cs.billValue, { color: '#16A34A' }]}>- ₹{discount}</Text>
                </View>
              )}

              <View style={cs.totalRow}>
                <Text style={cs.totalLabel}>To Pay</Text>
                <Text style={cs.totalValue}>₹{total}</Text>
              </View>
            </View>
          </View>
        }
      />

      {/* Footer */}
      <View style={cs.footer}>
        {fulfillmentType === 'DELIVERY' && serviceabilityError && (
          <View style={cs.serviceErrorBox}>
            <Text style={cs.serviceErrorText}>{serviceabilityError}</Text>
          </View>
        )}

        <View style={cs.paymentPills}>
          <TouchableOpacity
            style={[cs.payPill, payment === 'CASH' && cs.payPillActive]}
            onPress={() => setPayment('CASH')}
            activeOpacity={0.85}
          >
            <Text style={[cs.payPillText, payment === 'CASH' && cs.payPillTextActive]}>
              Cash on Delivery
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[cs.payPill, payment === 'ONLINE' && cs.payPillActive]}
            onPress={() => setPayment('ONLINE')}
            activeOpacity={0.85}
          >
            <Text style={[cs.payPillText, payment === 'ONLINE' && cs.payPillTextActive]}>
              Pay Online
            </Text>
          </TouchableOpacity>
        </View>

        <PressableScale
          style={[cs.orderBtn, isOrderBlocked && cs.orderBtnDisabled]}
          onPress={handlePlaceOrder}
          disabled={isOrderBlocked}
        >
          {loading ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={cs.orderBtnText}>
              {restaurantClosedError ? 'Restaurant Closed' : `Place Order  •  ₹${total}`}
            </Text>
          )}
        </PressableScale>
      </View>

      <LocationSelectorModal
        visible={locModalVisible}
        idToken={idToken}
        onClose={() => setLocModalVisible(false)}
        onSelect={addr => {
          setDeliveryAddress(addr);
          setLocModalVisible(false);
        }}
      />

      <ConfirmDialog
        visible={clearConfirmVisible}
        title="Clear cart?"
        message="Remove all items from your cart?"
        confirmLabel="Clear"
        destructive
        onConfirm={() => {
          clearCart();
          setClearConfirmVisible(false);
        }}
        onCancel={() => setClearConfirmVisible(false)}
      />

      <PaymentFailedModal
        visible={showPaymentFailedModal}
        onRetry={() => setShowPaymentFailedModal(false)}
        onCloseAndLeaveCart={() => {
          setShowPaymentFailedModal(false);
          onBack();
        }}
      />
    </View>
  );
}

const cs = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.brandCanvasDark },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 48,
    paddingHorizontal: 16,
    paddingBottom: 14,
    backgroundColor: theme.colors.white,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineLight,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: theme.colors.lineLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: { fontSize: 17, fontWeight: '900', color: theme.colors.ink900 },
  headerSub: { fontSize: 11.5, color: theme.colors.ink500, fontWeight: '600', marginTop: 1 },
  clearPill: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  clearText: { fontSize: 12, color: theme.colors.brandPrimary, fontWeight: '800' },

  listContent: { padding: 16, paddingBottom: 175 },

  closedWarningBanner: {
    marginBottom: 12,
    backgroundColor: theme.colors.dark,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: 'rgba(225,29,72,0.45)',
  },
  closedWarningTitle: { color: '#FFFFFF', fontSize: 13, fontWeight: '800', marginBottom: 3 },
  closedWarningMsg: { color: '#D4D4D8', fontSize: 12, lineHeight: 17 },

  deliveryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    padding: 14,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    gap: 12,
    ...theme.shadow.card,
  },
  deliveryPinBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: theme.colors.brandPrimarySoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  deliveryInfo: { flex: 1 },
  deliveryLabel: { fontSize: 9.5, color: theme.colors.brandPrimary, fontWeight: '800', letterSpacing: 0.6 },
  deliveryAddressText: { fontSize: 13.5, color: theme.colors.ink900, fontWeight: '800', marginTop: 2 },
  changePill: {
    backgroundColor: theme.colors.brandPrimarySoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  changePillText: { fontSize: 11.5, color: theme.colors.brandPrimary, fontWeight: '800' },

  sectionTitle: { fontSize: 15, fontWeight: '900', color: theme.colors.ink900, marginBottom: 10 },

  // Item cards
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    gap: 12,
    ...theme.shadow.card,
  },
  itemImgWrap: {
    width: 56,
    height: 56,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: theme.colors.brandPrimarySoft,
  },
  itemImg: { width: '100%', height: '100%' },
  itemImgFallback: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  itemImgLetter: { fontSize: 22, fontWeight: '900', color: theme.colors.brandPrimary },
  itemInfo: { flex: 1 },
  vegBox: {
    width: 14,
    height: 14,
    borderRadius: 3,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  vegDot: { width: 6, height: 6, borderRadius: 3 },
  itemName: { fontSize: 14, fontWeight: '800', color: theme.colors.ink900, flex: 1 },
  itemSubtext: { fontSize: 11.5, color: theme.colors.ink500, marginTop: 2, lineHeight: 16 },
  itemFreebieText: { fontSize: 11.5, color: '#15803D', fontWeight: '700', marginTop: 2 },
  itemUnitPrice: { fontSize: 11, color: theme.colors.ink400, fontWeight: '600', marginTop: 3 },

  priceAndQty: { alignItems: 'flex-end', gap: 8 },
  itemPrice: { fontSize: 15, fontWeight: '900', color: theme.colors.ink900 },
  qtyControls: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    borderRadius: 9,
    paddingHorizontal: 6,
    paddingVertical: 3,
    gap: 8,
  },
  qtyBtnSmall: { paddingHorizontal: 4 },
  qtyBtnTextSmall: { fontSize: 16, fontWeight: '800', color: theme.colors.brandPrimary },
  qtyVal: { fontSize: 13, fontWeight: '900', color: theme.colors.ink900, minWidth: 14, textAlign: 'center' },

  // Coupons & Promo Input
  couponsWrap: { marginTop: 14, marginBottom: 18 },
  promoInputCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.white,
    borderRadius: 14,
    paddingLeft: 14,
    paddingRight: 6,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    gap: 8,
    ...theme.shadow.card,
  },
  promoInput: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '700',
    color: theme.colors.ink900,
    paddingVertical: 6,
  },
  promoApplyBtn: {
    backgroundColor: theme.colors.brandPrimary,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 10,
    minWidth: 72,
    alignItems: 'center',
  },
  promoApplyBtnDisabled: {
    backgroundColor: '#FDA4AF',
  },
  promoApplyText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  appliedPromoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.colors.white,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1.5,
    borderColor: '#16A34A',
    ...theme.shadow.card,
  },
  appliedPromoLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  appliedPromoCheck: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#16A34A',
    justifyContent: 'center',
    alignItems: 'center',
  },
  appliedPromoCheckText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  appliedPromoCode: { fontSize: 13.5, fontWeight: '900', color: theme.colors.ink900 },
  appliedPromoSub: { fontSize: 11.5, fontWeight: '600', color: '#16A34A', marginTop: 1 },
  removePromoPill: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  removePromoText: { fontSize: 11.5, fontWeight: '800', color: theme.colors.brandPrimary },
  offersSubTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: theme.colors.ink500,
    marginTop: 14,
    marginBottom: 8,
  },
  couponCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.dark,
    borderRadius: 14,
    padding: 12,
    minWidth: 205,
    gap: 12,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  couponCardActive: { borderColor: theme.colors.brandPrimary },
  couponContent: { flex: 1 },
  couponDiscount: { fontSize: 15, fontWeight: '900', color: theme.colors.brandRedLight },
  couponCode: { fontSize: 11.5, color: '#FFFFFF', fontWeight: '700', marginTop: 2 },
  couponMin: { fontSize: 10, color: '#A1A1AA', fontWeight: '500', marginTop: 2 },
  couponBadge: {
    backgroundColor: theme.colors.brandPrimary,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  couponBadgeActive: { backgroundColor: '#16A34A' },
  couponBadgeText: { color: '#FFF', fontSize: 10, fontWeight: '900' },

  // Bill summary
  billCard: {
    backgroundColor: theme.colors.white,
    borderRadius: 18,
    padding: 16,
    marginTop: 6,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    ...theme.shadow.card,
  },
  billHeading: { fontSize: 15, fontWeight: '900', color: theme.colors.ink900, marginBottom: 12 },
  billRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  billLabel: { fontSize: 13, color: theme.colors.ink500, fontWeight: '600' },
  billValue: { fontSize: 13.5, color: theme.colors.ink900, fontWeight: '700' },
  taxToggleRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  taxChevron: { fontSize: 12, color: theme.colors.brandPrimary, fontWeight: '800' },
  taxBreakdownBox: {
    backgroundColor: theme.colors.brandCanvasDark,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: theme.colors.line,
    gap: 6,
  },
  taxRuleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  taxRuleName: { fontSize: 12, color: theme.colors.ink700, fontWeight: '500', flex: 1, marginRight: 8 },
  taxRuleAmount: { fontSize: 12, color: theme.colors.ink900, fontWeight: '700' },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: theme.colors.lineLight,
  },
  totalLabel: { fontSize: 16, fontWeight: '900', color: theme.colors.ink900 },
  totalValue: { fontSize: 17, fontWeight: '900', color: theme.colors.brandPrimary },

  // Footer
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: theme.colors.white,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 24,
    borderTopWidth: 1,
    borderTopColor: theme.colors.lineLight,
    elevation: 12,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -4 },
  },
  serviceErrorBox: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderColor: theme.colors.brandRedBorder,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 10,
  },
  serviceErrorText: {
    color: theme.colors.brandPrimaryDark,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  paymentPills: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  payPill: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: theme.colors.lineLight,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  payPillActive: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderColor: theme.colors.brandPrimary,
  },
  payPillText: { fontSize: 13.5, fontWeight: '700', color: theme.colors.ink500 },
  payPillTextActive: { color: theme.colors.brandPrimary, fontWeight: '900' },

  orderBtn: {
    backgroundColor: theme.colors.brandPrimary,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    ...theme.shadow.heavy,
  },
  orderBtnDisabled: {
    backgroundColor: '#FDA4AF',
    shadowOpacity: 0,
    elevation: 0,
  },
  orderBtnText: { color: '#FFFFFF', fontSize: 15.5, fontWeight: '900' },

  // Empty
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 32, gap: 10 },
  emptyIconCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: theme.colors.brandPrimarySoft,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 6,
  },
  emptyEmoji: { fontSize: 40 },
  emptyTitle: { fontSize: 20, fontWeight: '900', color: theme.colors.ink900 },
  emptySub: { fontSize: 13.5, color: theme.colors.ink500, textAlign: 'center', lineHeight: 20 },
  emptyBtn: {
    marginTop: 10,
    backgroundColor: theme.colors.brandPrimary,
    borderRadius: 14,
    paddingHorizontal: 28,
    paddingVertical: 14,
    ...theme.shadow.heavy,
  },
  emptyBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 15 },
});
