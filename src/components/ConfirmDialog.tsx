import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { theme } from '../theme/tokens';

type ConfirmDialogProps = {
  visible: boolean;
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const scaleAnim = useRef(new Animated.Value(0.85)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.spring(scaleAnim, {
          toValue: 1,
          useNativeDriver: true,
          tension: 100,
          friction: 8,
        }),
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      scaleAnim.setValue(0.85);
      opacityAnim.setValue(0);
    }
  }, [visible]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onCancel}>
      <Animated.View style={[styles.overlay, { opacity: opacityAnim }]}>
        <Pressable style={styles.overlayTouchable} onPress={onCancel} />
        <Animated.View
          style={[
            styles.dialog,
            {
              transform: [{ scale: scaleAnim }],
              opacity: opacityAnim,
            },
          ]}>
          <View style={[styles.iconBadge, destructive ? styles.iconBadgeDanger : styles.iconBadgeDark]}>
            <Text style={[styles.iconBadgeText, destructive && { color: theme.colors.brandPrimary }]}>
              {destructive ? '!' : '?'}
            </Text>
          </View>
          <Text style={styles.title}>{title}</Text>
          {message ? (
            <Text style={styles.message} numberOfLines={3} ellipsizeMode="tail">
              {message}
            </Text>
          ) : null}

          <View style={styles.buttonRow}>
            <Pressable
              style={({ pressed }) => [
                styles.btn,
                styles.cancelBtn,
                pressed && styles.btnPressed,
              ]}
              onPress={onCancel}>
              <Text style={styles.cancelText}>{cancelLabel}</Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.btn,
                destructive ? styles.destructiveBtn : styles.confirmBtn,
                pressed && styles.btnPressed,
              ]}
              onPress={onConfirm}>
              <Text
                style={[
                  styles.confirmText,
                  destructive && styles.destructiveText,
                ]}>
                {confirmLabel}
              </Text>
            </Pressable>
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  overlayTouchable: {
    ...StyleSheet.absoluteFill as object,
  },
  dialog: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingTop: 24,
    paddingBottom: 18,
    paddingHorizontal: 20,
    width: '100%',
    maxWidth: 330,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    ...theme.shadow.card,
    elevation: 12,
  },
  iconBadge: {
    width: 44,
    height: 44,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  iconBadgeDanger: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
  },
  iconBadgeDark: {
    backgroundColor: theme.colors.dark,
  },
  iconBadgeText: {
    fontSize: 20,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  title: {
    fontSize: 17.5,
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
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
    width: '100%',
  },
  btn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnPressed: {
    transform: [{ scale: 0.96 }],
    opacity: 0.85,
  },
  cancelBtn: {
    backgroundColor: theme.colors.lineLight,
  },
  confirmBtn: {
    backgroundColor: theme.colors.dark,
  },
  destructiveBtn: {
    backgroundColor: theme.colors.brandPrimary,
  },
  cancelText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: theme.colors.ink700,
  },
  confirmText: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  destructiveText: {
    color: '#FFFFFF',
  },
});
