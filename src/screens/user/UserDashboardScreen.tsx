import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  BackHandler,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import type { SyncedTownPulseSession } from '../../services/backendAuth';
import { UserHomeTab } from './UserHomeTab';
import SearchScreen from './SearchScreen';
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
import {
  HomeIcon,
  ProfileIcon,
  ReceiptIcon,
  SearchIcon,
} from '../../components/SvgIcons';
import { theme } from '../../theme/tokens';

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
  const [searchVisible, setSearchVisible] = useState(false);
  const [menuExpanded, setMenuExpanded] = useState(true);
  const menuExpandAnim = useRef(new Animated.Value(1)).current;
  const lastBackPressRef = useRef(0);

  const setExpandedAnimated = useCallback(
    (expanded: boolean) => {
      setMenuExpanded(expanded);
      Animated.spring(menuExpandAnim, {
        toValue: expanded ? 1 : 0,
        friction: 8,
        tension: 75,
        useNativeDriver: true,
      }).start();
    },
    [menuExpandAnim],
  );

  const handleScrollDirection = useCallback(
    (dir: 'up' | 'down') => {
      if (dir === 'down' && menuExpanded) {
        setExpandedAnimated(false);
      } else if (dir === 'up' && !menuExpanded) {
        setExpandedAnimated(true);
      }
    },
    [menuExpanded, setExpandedAnimated],
  );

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
        userEmail={user.email}
        userPhone={user.phone}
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
            onScrollDirection={handleScrollDirection}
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

      {/* ── Expandable / Scroll-Aware Floating Menu ──────────────── */}
      <View style={s.floatingAnchor} pointerEvents="box-none">
        {menuExpanded ? (
          <Animated.View
            style={[
              s.bottomBar,
              {
                opacity: menuExpandAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.4, 1],
                }),
                transform: [
                  {
                    scaleX: menuExpandAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.42, 1],
                    }),
                  },
                  {
                    scaleY: menuExpandAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.9, 1],
                    }),
                  },
                ],
              },
            ]}
          >
            <TouchableOpacity
              style={[s.tabItem, screen === 'home' && !searchVisible && s.tabItemActive]}
              onPress={() => {
                resetTo('home');
                setExpandedAnimated(false);
              }}
              activeOpacity={0.8}
            >
              <HomeIcon
                size={20}
                color={screen === 'home' && !searchVisible ? theme.colors.brandPrimary : theme.colors.ink500}
              />
              <Text style={[s.tabLabel, screen === 'home' && !searchVisible && s.tabLabelActive]}>
                Home
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[s.tabItem, searchVisible && s.tabItemActive]}
              onPress={() => {
                setSearchVisible(true);
                setExpandedAnimated(false);
              }}
              activeOpacity={0.8}
            >
              <SearchIcon
                size={20}
                color={searchVisible ? theme.colors.brandPrimary : theme.colors.ink500}
              />
              <Text style={[s.tabLabel, searchVisible && s.tabLabelActive]}>Search</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[s.tabItem, screen === 'orders' && s.tabItemActive]}
              onPress={() => {
                navigateTo('orders');
                setExpandedAnimated(false);
              }}
              activeOpacity={0.8}
            >
              <ReceiptIcon
                size={20}
                color={screen === 'orders' ? theme.colors.brandPrimary : theme.colors.ink500}
              />
              <Text style={[s.tabLabel, screen === 'orders' && s.tabLabelActive]}>Orders</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[s.tabItem, screen === 'profile' && s.tabItemActive]}
              onPress={() => {
                navigateTo('profile');
                setExpandedAnimated(false);
              }}
              activeOpacity={0.8}
            >
              <ProfileIcon
                size={20}
                color={screen === 'profile' ? theme.colors.brandPrimary : theme.colors.ink500}
              />
              <Text style={[s.tabLabel, screen === 'profile' && s.tabLabelActive]}>Profile</Text>
            </TouchableOpacity>
          </Animated.View>
        ) : (
          <TouchableOpacity
            style={s.compactPill}
            onPress={() => setExpandedAnimated(true)}
            activeOpacity={0.88}
          >
            <View style={s.compactIconWrap}>
              {screen === 'orders' ? (
                <ReceiptIcon size={18} color={theme.colors.brandPrimary} />
              ) : screen === 'profile' ? (
                <ProfileIcon size={18} color={theme.colors.brandPrimary} />
              ) : (
                <HomeIcon size={18} color={theme.colors.brandPrimary} />
              )}
            </View>
            <Text style={s.compactLabel}>
              {screen === 'orders' ? 'Orders' : screen === 'profile' ? 'Profile' : 'Menu'}
            </Text>
            <View style={s.compactDots}>
              <View style={s.compactDot} />
              <View style={s.compactDot} />
            </View>
          </TouchableOpacity>
        )}
      </View>

      {searchVisible && (
        <SearchScreen
          onClose={() => setSearchVisible(false)}
          onSelectRestaurant={(id, itemId) => {
            setSearchVisible(false);
            openRestaurant(id, itemId);
          }}
        />
      )}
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
  root: { flex: 1, backgroundColor: theme.colors.brandCanvasDark },
  content: { flex: 1 },
  floatingAnchor: {
    position: 'absolute',
    bottom: 14,
    left: 16,
    right: 16,
    alignItems: 'center',
  },
  bottomBar: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: theme.colors.brandCard,
    borderRadius: 28,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    elevation: 10,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
  },
  compactPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: theme.colors.brandCard,
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    elevation: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 12,
  },
  compactIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: theme.colors.brandPrimarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactLabel: {
    fontSize: 13,
    fontWeight: '800',
    color: theme.colors.ink900,
  },
  compactDots: {
    flexDirection: 'row',
    gap: 3,
    marginLeft: 2,
  },
  compactDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.colors.brandPrimary,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    borderRadius: 20,
    gap: 2,
  },
  tabItemActive: {
    backgroundColor: theme.colors.brandPrimarySoft,
  },
  tabLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: theme.colors.ink500,
  },
  tabLabelActive: {
    color: theme.colors.brandPrimary,
    fontWeight: '800',
  },
});
