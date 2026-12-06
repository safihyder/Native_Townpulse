import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  LayoutAnimation,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  UIManager,
  View,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { theme } from '../theme/tokens';
import { appConfig } from '../config/appConfig';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const LOGO_IMG = require('../../assets/images/logo.png');
const IMG_1 = require('../../assets/images/lg.png');

interface Props {
  isBusy: boolean;
  errorMessage: string | null;
  otpSent: boolean;
  isGoogleLinked?: boolean;
  onSendOtp: (phone: string) => void;
  onVerifyOtp: (otp: string, email?: string) => void;
  onGoogleSignIn?: () => void;
  phoneDraft: string;
  onChangePhone: (phone: string) => void;
  otpDraft: string;
  onChangeOtp: (otp: string) => void;
  emailDraft?: string;
  onChangeEmail?: (email: string) => void;
}

export function AuthUnifiedScreen({
  isBusy,
  errorMessage,
  otpSent,
  isGoogleLinked = false,
  onSendOtp,
  onVerifyOtp,
  phoneDraft,
  onChangePhone,
  otpDraft,
  onChangeOtp,
  emailDraft = '',
}: Props) {
  const [isNewUser, setIsNewUser] = useState(false);
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  const [wrongOtpModalVisible, setWrongOtpModalVisible] = useState(false);
  const scrollViewRef = useRef<ScrollView>(null);

  useEffect(() => {
    if (
      errorMessage &&
      (errorMessage.toLowerCase().includes('otp') ||
        errorMessage.toLowerCase().includes('code') ||
        errorMessage.toLowerCase().includes('verification') ||
        errorMessage.toLowerCase().includes('invalid') ||
        errorMessage.toLowerCase().includes('incorrect'))
    ) {
      setWrongOtpModalVisible(true);
    }
  }, [errorMessage]);

  const handleTryAgain = () => {
    setWrongOtpModalVisible(false);
    onChangeOtp('');
  };

  useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      () => {
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        setIsKeyboardVisible(true);
        setTimeout(() => {
          scrollViewRef.current?.scrollToEnd({ animated: true });
        }, 50);
      },
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => {
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        setIsKeyboardVisible(false);
      },
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    if (otpDraft.length === 6) {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    }
  }, [otpDraft]);

  const handleSendOtp = () => {
    onSendOtp(phoneDraft);

    fetch(`${appConfig.apiBaseUrl}/api/auth/check-availability?phone=${encodeURIComponent(phoneDraft)}`)
      .then(res => res.json())
      .then(data => {
        setIsNewUser(data.available === true);
      })
      .catch(() => {
        setIsNewUser(true);
      });
  };

  const canSendOtp = !isBusy && phoneDraft.length >= 10;
  const canSignIn = otpSent && otpDraft.length === 6 && !isBusy;

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        ref={scrollViewRef}
        contentContainerStyle={styles.scrollContent}
        bounces={false}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Top Brand Row */}
        <View style={styles.brandHeader}>
          <Image source={LOGO_IMG} style={styles.logo} resizeMode="contain" />
          <View style={{ flex: 1 }}>
            <Text style={styles.brandName}>TownPulse</Text>
            <Text style={styles.brandTagline}>THE HEARTBEAT OF SMART DELIVERY</Text>
          </View>
        </View>

        {/* Dark Charcoal Hero Card */}
        {!isKeyboardVisible && (
          <LinearGradient
            colors={[theme.colors.dark, theme.colors.darkElevated]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.heroCard}
          >
            <View style={styles.heroTextCol}>
              <View style={styles.heroPill}>
                <Text style={styles.heroPillText}>
                  {isGoogleLinked ? 'SECURITY STEP' : 'QUICK LOGIN'}
                </Text>
              </View>
              <Text style={styles.title}>{isGoogleLinked ? 'Link phone' : 'Sign in'}</Text>
              <Text style={styles.subtitle}>
                {isGoogleLinked
                  ? 'Verify your mobile number to continue'
                  : 'Enter your phone number to get a one-time code'}
              </Text>
            </View>
            <Image source={IMG_1} style={styles.heroImage} resizeMode="contain" />
          </LinearGradient>
        )}

        {/* Form Card */}
        <View style={styles.formSection}>
          {isKeyboardVisible && (
            <View style={styles.compactHeading}>
              <Text style={styles.compactTitle}>{isGoogleLinked ? 'Link phone' : 'Sign in'}</Text>
              <Text style={styles.compactSub}>
                {isGoogleLinked ? 'Verify your phone number' : 'Welcome to TownPulse'}
              </Text>
            </View>
          )}

          {errorMessage ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          ) : null}

          {/* Phone Number Input Card */}
          <Text style={styles.label}>Phone Number</Text>
          <View style={styles.inputCard}>
            <View style={styles.countryBadge}>
              <Text style={styles.countryCode}>+91</Text>
            </View>
            <TextInput
              style={styles.inputField}
              placeholder="10-digit mobile number"
              placeholderTextColor={theme.colors.ink400}
              keyboardType="phone-pad"
              maxLength={10}
              value={phoneDraft}
              onChangeText={onChangePhone}
              editable={!isBusy}
            />
            <TouchableOpacity
              style={[styles.sendOtpPill, !canSendOtp && { opacity: 0.45 }]}
              onPress={handleSendOtp}
              disabled={!canSendOtp}
              activeOpacity={0.8}
            >
              <Text style={styles.sendOtpText}>{otpSent ? 'Resend' : 'Send OTP'}</Text>
            </TouchableOpacity>
          </View>

          {/* OTP Input Card */}
          <View style={styles.otpHeaderRow}>
            <Text style={[styles.label, !otpSent && { opacity: 0.5 }]}>Verification Code (OTP)</Text>
            {otpSent && <Text style={styles.otpSentBadge}>SMS Sent ✓</Text>}
          </View>
          <View
            style={[
              styles.inputCard,
              otpSent && styles.inputCardActive,
              !otpSent && { backgroundColor: '#F4F4F5', opacity: 0.7 },
            ]}
          >
            <TextInput
              style={[styles.inputField, styles.otpInput]}
              placeholder="• • • • • •"
              placeholderTextColor={theme.colors.ink400}
              keyboardType="number-pad"
              maxLength={6}
              value={otpDraft}
              onChangeText={onChangeOtp}
              editable={otpSent && !isBusy}
            />
          </View>

          {/* Primary Sign In Button */}
          <TouchableOpacity
            style={[styles.primaryBtn, !canSignIn && styles.primaryBtnDisabled]}
            onPress={() => onVerifyOtp(otpDraft, isNewUser ? emailDraft : undefined)}
            disabled={!canSignIn}
            activeOpacity={0.88}
          >
            {isBusy ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryBtnText}>
                {isGoogleLinked ? 'Verify & Continue' : 'Sign in'}
              </Text>
            )}
          </TouchableOpacity>

          <Text style={styles.termsHint}>
            By continuing, you agree to TownPulse Terms & Privacy Policy.
          </Text>
        </View>
      </ScrollView>

      {/* Incorrect OTP Modal */}
      <Modal visible={wrongOtpModalVisible} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalIconBox}>
              <Text style={{ fontSize: 30, color: theme.colors.brandPrimary, fontWeight: '900' }}>!</Text>
            </View>
            <Text style={styles.modalTitle}>Incorrect OTP</Text>
            <Text style={styles.modalSubtitle}>
              The 6-digit verification code you entered is invalid or expired. Please check your SMS and try again.
            </Text>

            <TouchableOpacity style={styles.modalTryAgainBtn} activeOpacity={0.85} onPress={handleTryAgain}>
              <Text style={styles.modalTryAgainText}>Try Again</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.modalResendBtn}
              activeOpacity={0.7}
              onPress={() => {
                setWrongOtpModalVisible(false);
                onChangeOtp('');
                onSendOtp(phoneDraft);
              }}
            >
              <Text style={styles.modalResendText}>Resend OTP Code</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.brandCanvasDark,
  },
  scrollContent: {
    flexGrow: 1,
    paddingBottom: 36,
  },
  brandHeader: {
    paddingTop: 48,
    paddingHorizontal: 20,
    paddingBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: theme.colors.white,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineLight,
  },
  logo: {
    width: 44,
    height: 44,
  },
  brandName: {
    fontSize: 18,
    fontWeight: '900',
    color: theme.colors.ink900,
  },
  brandTagline: {
    fontSize: 9,
    fontWeight: '800',
    color: theme.colors.brandPrimary,
    letterSpacing: 0.7,
    marginTop: 1,
  },
  heroCard: {
    marginHorizontal: 20,
    marginTop: 18,
    borderRadius: 22,
    padding: 20,
    minHeight: 162,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  heroTextCol: {
    flex: 1,
    maxWidth: '62%',
    zIndex: 2,
  },
  heroPill: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(225,29,72,0.22)',
    borderWidth: 1,
    borderColor: 'rgba(251,113,133,0.35)',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    marginBottom: 8,
  },
  heroPillText: {
    color: theme.colors.brandRedLight,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  title: {
    fontSize: 28,
    fontWeight: '900',
    color: '#FFFFFF',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 13,
    color: '#D4D4D8',
    lineHeight: 18,
    fontWeight: '500',
  },
  heroImage: {
    position: 'absolute',
    right: -8,
    bottom: -10,
    width: 155,
    height: 168,
    zIndex: 1,
  },
  formSection: {
    paddingHorizontal: 20,
    paddingTop: 24,
  },
  compactHeading: {
    marginBottom: 16,
  },
  compactTitle: {
    fontSize: 26,
    fontWeight: '900',
    color: theme.colors.ink900,
  },
  compactSub: {
    fontSize: 13,
    color: theme.colors.ink500,
    marginTop: 2,
    fontWeight: '500',
  },
  errorBox: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 16,
  },
  errorText: {
    color: theme.colors.brandPrimary,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  label: {
    fontSize: 13,
    color: theme.colors.ink900,
    fontWeight: '700',
    marginBottom: 8,
  },
  inputCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.white,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: theme.colors.line,
    paddingHorizontal: 12,
    height: 54,
    marginBottom: 18,
    gap: 10,
  },
  inputCardActive: {
    borderColor: theme.colors.brandPrimary,
  },
  countryBadge: {
    backgroundColor: theme.colors.lineLight,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  countryCode: {
    color: theme.colors.ink900,
    fontSize: 13,
    fontWeight: '800',
  },
  inputField: {
    flex: 1,
    fontSize: 15,
    color: theme.colors.ink900,
    fontWeight: '600',
    paddingVertical: 0,
  },
  sendOtpPill: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  sendOtpText: {
    color: theme.colors.brandPrimary,
    fontSize: 12,
    fontWeight: '800',
  },
  otpHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  otpSentBadge: {
    fontSize: 11,
    fontWeight: '800',
    color: theme.colors.success,
    marginBottom: 8,
  },
  otpInput: {
    letterSpacing: 6,
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  primaryBtn: {
    backgroundColor: theme.colors.brandPrimary,
    borderRadius: 14,
    height: 54,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 4,
    ...theme.shadow.heavy,
  },
  primaryBtnDisabled: {
    backgroundColor: '#FDA4AF',
    shadowOpacity: 0,
    elevation: 0,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  termsHint: {
    textAlign: 'center',
    color: theme.colors.ink500,
    fontSize: 11,
    marginTop: 14,
    fontWeight: '500',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(24, 24, 27, 0.62)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 26,
    width: '100%',
    maxWidth: 340,
    alignItems: 'center',
    elevation: 12,
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
  },
  modalIconBox: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 21,
    fontWeight: '900',
    color: theme.colors.ink900,
    marginBottom: 8,
    textAlign: 'center',
  },
  modalSubtitle: {
    fontSize: 13.5,
    color: theme.colors.ink500,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 22,
  },
  modalTryAgainBtn: {
    width: '100%',
    backgroundColor: theme.colors.brandPrimary,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginBottom: 10,
  },
  modalTryAgainText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  modalResendBtn: {
    paddingVertical: 10,
    alignItems: 'center',
  },
  modalResendText: {
    color: theme.colors.ink500,
    fontSize: 13.5,
    fontWeight: '700',
  },
});
