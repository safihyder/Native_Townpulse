import React, { useEffect, useRef } from 'react';
import {
  Animated,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { theme } from '../theme/tokens';

export type ToastType = 'error' | 'success' | 'warning' | 'info';

export type ToastData = {
  id: string;
  type: ToastType;
  title: string;
  body?: string;
  autoDismissMs?: number | null; // null = no auto dismiss
};

type ToastItemProps = {
  toast: ToastData;
  onDismiss: (id: string) => void;
  index: number;
};

const TOAST_ACCENTS: Record<ToastType, { accent: string; badgeBg: string; icon: string }> = {
  error: {
    accent: theme.colors.brandPrimary,
    badgeBg: 'rgba(225, 29, 72, 0.2)',
    icon: '!',
  },
  success: {
    accent: '#22C55E',
    badgeBg: 'rgba(34, 197, 94, 0.2)',
    icon: '✓',
  },
  warning: {
    accent: '#F59E0B',
    badgeBg: 'rgba(245, 158, 11, 0.2)',
    icon: '!',
  },
  info: {
    accent: theme.colors.brandRedLight,
    badgeBg: 'rgba(251, 113, 133, 0.2)',
    icon: 'i',
  },
};

function ToastItem({ toast, onDismiss, index }: ToastItemProps) {
  const translateY = useRef(new Animated.Value(-120)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const palette = TOAST_ACCENTS[toast.type];
  const autoDismiss =
    toast.autoDismissMs !== null
      ? (toast.autoDismissMs ??
        (toast.type === 'error' ? 4500 : toast.type === 'warning' ? 4000 : 3000))
      : null;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(translateY, {
        toValue: 0,
        useNativeDriver: true,
        tension: 80,
        friction: 10,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start();

    if (autoDismiss) {
      const timer = setTimeout(() => handleDismiss(), autoDismiss);
      return () => clearTimeout(timer);
    }
  }, []);

  const handleDismiss = () => {
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: -120,
        duration: 250,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start(() => onDismiss(toast.id));
  };

  return (
    <Animated.View
      style={[
        styles.toast,
        {
          transform: [{ translateY }],
          opacity,
          marginTop: index > 0 ? 8 : 0,
        },
      ]}>
      <View style={[styles.accentBar, { backgroundColor: palette.accent }]} />

      {/* Icon */}
      <View style={[styles.iconWrap, { backgroundColor: palette.badgeBg }]}>
        <Text style={[styles.iconText, { color: palette.accent }]}>{palette.icon}</Text>
      </View>

      {/* Content */}
      <View style={styles.content}>
        <Text style={styles.title} numberOfLines={1} ellipsizeMode="tail">
          {toast.title}
        </Text>
        {toast.body ? (
          <Text style={styles.body} numberOfLines={2} ellipsizeMode="tail">
            {toast.body}
          </Text>
        ) : null}
      </View>

      {/* Dismiss */}
      <TouchableOpacity
        onPress={handleDismiss}
        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        style={styles.dismissBtn}>
        <Text style={styles.dismissText}>✕</Text>
      </TouchableOpacity>
    </Animated.View>
  );
}

type ToastContainerProps = {
  toasts: ToastData[];
  onDismiss: (id: string) => void;
};

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  const insets = useSafeAreaInsets();

  if (toasts.length === 0) return null;

  return (
    <View
      style={[styles.container, { top: insets.top + 8 }]}
      pointerEvents="box-none">
      {toasts.slice(0, 3).map((toast, i) => (
        <ToastItem key={toast.id} toast={toast} onDismiss={onDismiss} index={i} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 9999,
    elevation: 9999,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.dark,
    paddingVertical: 11,
    paddingHorizontal: 13,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.colors.darkElevated,
    overflow: 'hidden',
    ...theme.shadow.heavy,
    elevation: 10,
  },
  accentBar: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 3.5,
  },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 11,
  },
  iconText: {
    fontSize: 15,
    fontWeight: '900',
  },
  content: {
    flex: 1,
    marginRight: 8,
  },
  title: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.1,
  },
  body: {
    fontSize: 12.5,
    fontWeight: '500',
    color: '#D4D4D8',
    marginTop: 2,
    lineHeight: 17,
  },
  dismissBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: theme.colors.darkElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dismissText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#A1A1AA',
  },
});
