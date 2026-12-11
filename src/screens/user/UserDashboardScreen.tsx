import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import type { SyncedTownPulseSession } from '../../services/backendAuth';
import { UserHomeTab } from './UserHomeTab';
import RestaurantMenuScreen from './RestaurantMenuScreen';
import CartScreen from './CartScreen';
import OrdersTab from './OrdersTab';
import OrderTrackingScreen from './OrderTrackingScreen';
import OrderReviewScreen from './OrderReviewScreen';
import ProfileTab from './ProfileTab';
import ApplicationFormScreen from './ApplicationFormScreen';
import { DeliveryPartnerRatingPrompt } from './DeliveryPartnerRatingPrompt';
import { CartProvider, useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';

type Props = {
  session: SyncedTownPulseSession;
  onSignOut: () => void;
  onSessionUpdate?: (session: SyncedTownPulseSession) => void;
};

type Screen = 'home' | 'menu' | 'cart' | 'tracking' | 'review' | 'apply' | 'orders' | 'profile';

// ── Inner component (has access to CartContext) ────────────────────────────────
function DashboardInner({ session, onSignOut, onSessionUpdate }: Props) {
  const [screenStack, setScreenStack] = useState<Screen[]>(['home']);
  const screen = screenStack[screenStack.length - 1];
  const [selectedRestaurantId, setSelected] = useState<string>('');
  const [highlightedItemId, setHighlightedItemId] = useState<string>('');
  const [trackingOrder, setTrackingOrder] = useState<any>(null);
  const [ratedOrderIds, setRatedOrderIds] = useState<string[]>([]);
  const lastBackPressRef = useRef(0);

  const { idToken, user } = session;
  const { itemCount } = useCart();
  const { showToast } = useToast();

  const navigateTo = useCallback((next: Screen) => {
    setScreenStack(prev => (prev[prev.length - 1] === next ? prev : [...prev, next]));
  }, []);

  const resetTo = useCallback((next: Screen) => {
    setScreenStack(next === 'home' ? ['home'] : ['home', next]);
  }, []);

  const goBack = useCallback(() => {
    setScreenStack(prev => {
      const current = prev[prev.length - 1];
      if (current === 'tracking' || current === 'review') {
        setTrackingOrder(null);
      }
      if (current === 'menu') {
        setHighlightedItemId('');
      }
      return prev.length > 1 ? prev.slice(0, -1) : ['home'];
    });
  }, []);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (screenStack.length > 1) {
        goBack();
        return true;
      }
      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        return false;
      }
      lastBackPressRef.current = now;
      showToast({
        type: 'info',
        title: 'Exit App',
        body: 'Press back again to exit',
      });
      return true;
    });
    return () => sub.remove();
  }, [screenStack.length, goBack, showToast]);

  const openRestaurant = (id: string, itemId?: string) => {
    setSelected(id);
    setHighlightedItemId(itemId || '');
    navigateTo('menu');
  };

  const openTracking = (order: any) => {
    setTrackingOrder(order);
    navigateTo('tracking');
  };

  const openReview = (order: any) => {
    setTrackingOrder(order);
    navigateTo('review');
  };

  // Full-screen overlays
  if (screen === 'menu') {
    return (
      <RestaurantMenuScreen
        restaurantId={selectedRestaurantId}
        highlightItemId={highlightedItemId}
        idToken={idToken}
        currentUser={{ id: user.id, name: user.name, email: user.email }}
        onBack={goBack}
        onOpenCart={() => navigateTo('cart')}
      />
    );
  }
  if (screen === 'cart') {
    return (
      <CartScreen
        idToken={idToken}
        user={user}
        onBack={goBack}
        onOrderPlaced={() => { resetTo('orders'); }}
      />
    );
  }
  if (screen === 'tracking' && trackingOrder) {
    return (
      <OrderTrackingScreen
        order={trackingOrder}
        idToken={idToken}
        onBack={goBack}
      />
    );
  }
  if (screen === 'review' && trackingOrder) {
    return (
      <OrderReviewScreen
        order={trackingOrder}
        idToken={idToken}
        onSubmitted={oid => setRatedOrderIds(prev => (prev.includes(oid) ? prev : [...prev, oid]))}
        onClose={goBack}
      />
    );
  }
  if (screen === 'apply') {
    return (
      <ApplicationFormScreen
        idToken={idToken}
        onBack={goBack}
      />
    );
  }

  return (
    <View style={s.root}>
      <View style={s.content}>
        {screen === 'home' && (
          <UserHomeTab
            idToken={idToken}
            userName={user.name ?? 'there'}
            cartItemCount={itemCount}
            onOpenRestaurant={openRestaurant}
            onOpenCart={() => navigateTo('cart')}
            onOpenProfile={() => navigateTo('profile')}
            onOpenOrders={() => navigateTo('orders')}
            onOpenTracking={openTracking}
          />
        )}
        {screen === 'orders' && (
          <OrdersTab
            idToken={idToken}
            ratedOrderIds={ratedOrderIds}
            onOpenTracking={openTracking}
            onOpenReview={openReview}
            onBack={goBack}
          />
        )}
        {screen === 'profile' && (
          <ProfileTab
            session={session}
            onSignOut={onSignOut}
            onSessionUpdate={onSessionUpdate || (() => {})}
            onApplyPress={() => navigateTo('apply')}
            onOpenOrders={() => navigateTo('orders')}
            onBackToHome={() => resetTo('home')}
          />
        )}
      </View>
    </View>
  );
}

// ── Exported wrapper (provides CartContext) ────────────────────────────────────
export function UserDashboardScreen({ session, onSignOut, onSessionUpdate }: Props) {
  return (
    <CartProvider>
      <>
        <DashboardInner session={session} onSignOut={onSignOut} onSessionUpdate={onSessionUpdate} />
        <DeliveryPartnerRatingPrompt idToken={session.idToken} />
      </>
    </CartProvider>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F7F8FA' },
  content: { flex: 1 },
});
