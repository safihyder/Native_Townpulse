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

          <Text style={s.title}>Complete Your Profile</Text>
          <Text style={s.subtitle}>
            Enter your email to receive order updates, receipts, and personalized deals.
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
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 22,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 16,
    elevation: 8,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#FFF5E5',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  iconText: {
    fontSize: 30,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: theme.colors.ink900,
    textAlign: 'center',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: theme.colors.ink700,
    textAlign: 'center',
    marginBottom: 20,
    paddingHorizontal: 8,
  },
  inputWrap: {
    width: '100%',
    height: 50,
    backgroundColor: '#F9FAFB',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#E5E7EB',
    paddingHorizontal: 16,
    justifyContent: 'center',
    marginBottom: 8,
  },
  inputError: {
    borderColor: '#EF4444',
    backgroundColor: '#FEF2F2',
  },
  input: {
    fontSize: 15,
    color: theme.colors.ink900,
    paddingVertical: 0,
    fontWeight: '500',
  },
  errorText: {
    color: '#EF4444',
    fontSize: 13,
    marginBottom: 12,
    textAlign: 'center',
    fontWeight: '500',
  },
  primaryBtn: {
    width: '100%',
    height: 50,
    backgroundColor: theme.colors.accentOrange,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 8,
    shadowColor: theme.colors.accentOrange,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  btnDisabled: {
    opacity: 0.65,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  secondaryBtn: {
    marginTop: 12,
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  secondaryBtnText: {
    color: theme.colors.ink500,
    fontSize: 14,
    fontWeight: '600',
  },
});

