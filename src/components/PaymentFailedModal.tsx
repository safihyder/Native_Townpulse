import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { theme } from '../theme/tokens';

type Props = {
  visible: boolean;
  onRetry: () => void;
  onCloseAndLeaveCart: () => void;
};

export function PaymentFailedModal({ visible, onRetry, onCloseAndLeaveCart }: Props) {
  const scaleAnim = useRef(new Animated.Value(0.88)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.spring(scaleAnim, {
          toValue: 1,
          useNativeDriver: true,
          tension: 90,
          friction: 8,
        }),
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      scaleAnim.setValue(0.88);
      opacityAnim.setValue(0);
    }
  }, [visible]);

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onCloseAndLeaveCart}>
      <Animated.View style={[styles.backdrop, { opacity: opacityAnim }]}>
        <Animated.View style={[styles.dialog, { transform: [{ scale: scaleAnim }] }]}>
          {/* Upper side SVG Cross button — closes modal & closes cart */}
          <TouchableOpacity
            style={styles.closeBtn}
            onPress={onCloseAndLeaveCart}
            activeOpacity={0.7}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
              <Path
                d="M18 6L6 18M6 6l12 12"
                stroke="#6B7280"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          </TouchableOpacity>

          {/* Icon Badge */}
          <View style={styles.iconCircle}>
            <Text style={styles.iconText}>ℹ</Text>
          </View>

          {/* Heading & Description */}
          <Text style={styles.title}>Payment Unsuccessful</Text>
          <Text style={styles.message} numberOfLines={3}>
            Could not complete your online payment. Retry now or switch to Cash on Delivery.
          </Text>

          {/* Retry Payment Button — leaves user on the cart */}
          <TouchableOpacity style={styles.retryBtn} onPress={onRetry} activeOpacity={0.85}>
            <Text style={styles.retryBtnText}>Retry Payment</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.leaveBtn} onPress={onCloseAndLeaveCart} activeOpacity={0.8}>
            <Text style={styles.leaveBtnText}>Back to Menu</Text>
          </TouchableOpacity>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  dialog: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 20,
    width: '100%',
    maxWidth: 340,
    alignItems: 'center',
    position: 'relative',
    ...theme.shadow.card,
    elevation: 10,
  },
  closeBtn: {
    position: 'absolute',
    top: 14,
    right: 14,
    padding: 6,
    borderRadius: 16,
    backgroundColor: theme.colors.lineLight,
    zIndex: 10,
  },
  iconCircle: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: theme.colors.brandPrimarySoft,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
  },
  iconText: {
    fontSize: 24,
    fontWeight: '900',
    color: theme.colors.brandPrimary,
  },
  title: {
    fontSize: 18,
    fontWeight: '900',
    color: theme.colors.ink900,
    textAlign: 'center',
    marginBottom: 6,
  },
  message: {
    fontSize: 13.5,
    color: theme.colors.ink500,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 18,
  },
  retryBtn: {
    backgroundColor: theme.colors.brandPrimary,
    height: 48,
    borderRadius: 13,
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
    ...theme.shadow.heavy,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
  leaveBtn: {
    marginTop: 10,
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  leaveBtnText: {
    color: theme.colors.ink500,
    fontSize: 13.5,
    fontWeight: '700',
  },
});

