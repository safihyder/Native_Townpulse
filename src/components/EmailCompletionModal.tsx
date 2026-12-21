import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { theme } from '../theme/tokens';

type Props = {
  visible: boolean;
  currentEmail?: string;
  onSaveEmail: (email: string) => Promise<void>;
  onDismiss?: () => void;
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function EmailCompletionModal({
  visible,
  currentEmail,
  onSaveEmail,
  onDismiss,
}: Props) {
  const [emailInput, setEmailInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async () => {
    const trimmed = emailInput.trim();
    if (!trimmed) {
      setErrorMessage('Please enter an email address.');
      return;
    }

    if (!EMAIL_REGEX.test(trimmed)) {
      setErrorMessage('Please enter a valid email address (e.g. name@domain.com).');
      return;
    }

    if (trimmed.endsWith('@townpulse.local')) {
      setErrorMessage('Please enter your real personal or work email address.');
      return;
    }

    setSaving(true);
    setErrorMessage(null);

    try {
      await onSaveEmail(trimmed);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to update email. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onDismiss}
    >
      <View style={s.overlay}>
        <View style={s.card}>
          {/* Header Icon */}
          <View style={s.iconCircle}>
            <Text style={s.iconText}>✉️</Text>
          </View>

          <Text style={s.title}>Add Your Email</Text>
          <Text style={s.subtitle} numberOfLines={2}>
            Get order receipts, live updates, and exclusive offers.
          </Text>

          {/* Email Input */}
          <View style={[s.inputWrap, errorMessage ? s.inputError : null]}>
            <TextInput
              style={s.input}
              placeholder="e.g. name@example.com"
              placeholderTextColor={theme.colors.ink500}
              value={emailInput}
              onChangeText={(text) => {
                setEmailInput(text);
                if (errorMessage) setErrorMessage(null);
              }}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              returnKeyType="done"
              onSubmitEditing={handleSubmit}
              editable={!saving}
            />
          </View>

          {errorMessage ? (
            <Text style={s.errorText}>{errorMessage}</Text>
          ) : null}

          {/* Action Buttons */}
          <TouchableOpacity
            style={[s.primaryBtn, saving ? s.btnDisabled : null]}
            onPress={handleSubmit}
            disabled={saving}
            activeOpacity={0.85}
          >
            {saving ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={s.primaryBtnText}>Save Email</Text>
            )}
          </TouchableOpacity>

          {onDismiss ? (
            <TouchableOpacity
              style={s.secondaryBtn}
              onPress={onDismiss}
              disabled={saving}
              activeOpacity={0.7}
            >
              <Text style={s.secondaryBtnText}>Remind Me Later</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 18,
    alignItems: 'center',
    ...theme.shadow.card,
    elevation: 8,
  },
  iconCircle: {
    width: 54,
    height: 54,
    borderRadius: 16,
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  iconText: {
    fontSize: 26,
  },
  title: {
    fontSize: 18,
    fontWeight: '900',
    color: theme.colors.ink900,
    textAlign: 'center',
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 13.5,
    lineHeight: 19,
    color: theme.colors.ink500,
    textAlign: 'center',
    marginBottom: 16,
    paddingHorizontal: 4,
  },
  inputWrap: {
    width: '100%',
    height: 48,
    backgroundColor: theme.colors.brandCanvasDark,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.line,
    paddingHorizontal: 14,
    justifyContent: 'center',
    marginBottom: 8,
  },
  inputError: {
    borderColor: theme.colors.brandPrimary,
    backgroundColor: theme.colors.brandPrimarySoft,
  },
  input: {
    fontSize: 14.5,
    color: theme.colors.ink900,
    paddingVertical: 0,
    fontWeight: '600',
  },
  errorText: {
    color: theme.colors.brandPrimary,
    fontSize: 12.5,
    marginBottom: 10,
    textAlign: 'center',
    fontWeight: '600',
  },
  primaryBtn: {
    width: '100%',
    height: 48,
    backgroundColor: theme.colors.brandPrimary,
    borderRadius: 13,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 6,
    ...theme.shadow.heavy,
  },
  btnDisabled: {
    opacity: 0.65,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
  secondaryBtn: {
    marginTop: 10,
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  secondaryBtnText: {
    color: theme.colors.ink500,
    fontSize: 13.5,
    fontWeight: '700',
  },
});

