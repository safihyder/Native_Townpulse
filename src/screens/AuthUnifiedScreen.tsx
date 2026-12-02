import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, Image, ActivityIndicator,
  KeyboardAvoidingView, Platform, ScrollView, Keyboard, LayoutAnimation, UIManager, Modal
} from 'react-native';
import { theme } from '../theme/tokens';
import LinearGradient from 'react-native-linear-gradient';
import { appConfig } from '../config/appConfig';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const IMG_1 = require('../assets/images/887afb413e71cf0163583602e8a9969c31cb6d3c.png');
const IMG_2 = require('../assets/images/3d8cc70c77177be243430454adce888c-removebg-preview.png');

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
  isBusy, errorMessage, otpSent, isGoogleLinked = false,
  onSendOtp, onVerifyOtp, onGoogleSignIn,
  phoneDraft, onChangePhone,
  otpDraft, onChangeOtp,
  emailDraft = '', onChangeEmail = () => {}
}: Props) {

  const [isNewUser, setIsNewUser] = useState(false);
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  const [wrongOtpModalVisible, setWrongOtpModalVisible] = useState(false);
  const scrollViewRef = useRef<ScrollView>(null);

  useEffect(() => {
    if (errorMessage && (
      errorMessage.toLowerCase().includes('otp') ||
      errorMessage.toLowerCase().includes('code') ||
      errorMessage.toLowerCase().includes('verification') ||
      errorMessage.toLowerCase().includes('invalid') ||
      errorMessage.toLowerCase().includes('incorrect')
    )) {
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
      }
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => {
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        setIsKeyboardVisible(false);
      }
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
    // Call the parent's OTP function immediately so the UI responds instantly (shows loading spinner)
    onSendOtp(phoneDraft);

    // Fire the check asynchronously in the background
    fetch(`${appConfig.apiBaseUrl}/api/auth/check-availability?phone=${encodeURIComponent(phoneDraft)}`)
      .then(res => res.json())
      .then(data => {
        setIsNewUser(data.available === true);
      })
      .catch(e => {
        // Default to asking for email if check fails just to be safe
        setIsNewUser(true);
      });
  };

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
        {/* Top Section */}
        <LinearGradient
          colors={['#DFEFF8', '#FEEBC5']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.topSection}
        >
          <View style={styles.headerTextContainer}>
            <Text style={styles.title}>{isGoogleLinked ? 'Link phone' : 'Sign in'}</Text>
            <Text style={styles.subtitle}>{isGoogleLinked ? 'Verify your phone number to continue' : 'Welcome to Town Pulse!'}</Text>
          </View>
          <Image source={IMG_1} style={styles.topImage} resizeMode="contain" />
        </LinearGradient>

        <View style={styles.formSection}>
          {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}

          {/* Phone Input */}
          <Text style={styles.label}>Phone Number</Text>
          <TextInput
            style={styles.input}
            placeholder="Enter your Phone Number"
            placeholderTextColor={theme.colors.ink500}
            keyboardType="phone-pad"
            value={phoneDraft}
            onChangeText={onChangePhone}
            editable={!isBusy}
          />

          <TouchableOpacity
            style={styles.sendOtpBtn}
            onPress={handleSendOtp}
            disabled={isBusy || phoneDraft.length < 10}
          >
            <Text style={[styles.sendOtpText, (isBusy || phoneDraft.length < 10) && { opacity: 0.5 }]}>
              {otpSent ? 'Resend OTP' : 'Send OTP'}
            </Text>
          </TouchableOpacity>

          {/* OTP Input */}
          <Text style={[styles.label, { marginTop: 16 }, !otpSent && { opacity: 0.5 }]}>OTP</Text>
          <TextInput
            style={[styles.input, !otpSent && { opacity: 0.5 }]}
            placeholder="Enter 6 digit otp"
            placeholderTextColor={theme.colors.ink500}
            keyboardType="number-pad"
            maxLength={6}
            value={otpDraft}
            onChangeText={onChangeOtp}
            editable={otpSent && !isBusy}
          />

          {/* Bottom Image — shown when keyboard is not visible, hides when dial pad opens so Sign In moves upward */}
          {!isKeyboardVisible && (
            <View style={styles.bottomImageContainer}>
              <Image source={IMG_2} style={styles.bottomImage} resizeMode="contain" />
            </View>
          )}

          {/* Primary Action Button */}
          <TouchableOpacity
            style={[
              styles.primaryBtn,
              (!otpSent || otpDraft.length !== 6 || isBusy) && { opacity: 0.5 }
            ]}
            onPress={() => onVerifyOtp(otpDraft, isNewUser ? emailDraft : undefined)}
            disabled={!otpSent || otpDraft.length !== 6 || isBusy}
          >
            {isBusy ? <ActivityIndicator color="#FFF" /> : (
              <Text style={styles.primaryBtnText}>{isGoogleLinked ? 'Verify & Continue' : 'Sign in'}</Text>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Incorrect OTP Modal Popup with Try Again Button */}
      <Modal visible={wrongOtpModalVisible} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalIconBox}>
              <Text style={{ fontSize: 36 }}>❌</Text>
            </View>
            <Text style={styles.modalTitle}>Incorrect OTP</Text>
            <Text style={styles.modalSubtitle}>
              The 6-digit verification code you entered is invalid or expired. Please check your SMS and try again.
            </Text>

            <TouchableOpacity style={styles.modalTryAgainBtn} activeOpacity={0.8} onPress={handleTryAgain}>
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
    backgroundColor: '#FFFFFF', // Form and bottom area is white
  },
  scrollContent: {
    flexGrow: 1,
    paddingBottom: 40,
  },
  topSection: {
    height: 280,
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
    flexDirection: 'row',
    paddingTop: 80,
    paddingHorizontal: 24,
    overflow: 'hidden',
    position: 'relative',
  },

  headerTextContainer: {
    flex: 1,
    zIndex: 2,
    maxWidth: '55%',
  },
  title: {
    fontSize: 32,
    fontWeight: '900',
    color: '#1C2434',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    color: '#4B5563',
    fontWeight: '500',
  },
  topImage: {
    position: 'absolute',
    right: -10,
    bottom: -10,
    width: 200,
    height: 220,
    zIndex: 1,
  },
  formSection: {
    paddingHorizontal: 24,
    paddingTop: 32,
  },
  errorText: {
    color: theme.colors.danger,
    fontSize: 13,
    marginBottom: 16,
    textAlign: 'center',
  },
  label: {
    fontSize: 14,
    color: '#6B7280',
    fontWeight: '600',
    marginBottom: 8,
  },
  input: {
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
    fontSize: 16,
    color: '#111827',
    paddingVertical: 8,
    marginBottom: 12,
    fontWeight: '500',
  },
  sendOtpBtn: {
    alignSelf: 'flex-start',
    marginBottom: 16,
  },
  sendOtpText: {
    color: theme.colors.accentOrange, // #F5C116 or orange
    fontSize: 14,
    fontWeight: '700',
  },
  bottomImageContainer: {
    alignItems: 'center',
    marginVertical: 24,
  },
  bottomImage: {
    width: 180,
    height: 140,
  },
  primaryBtn: {
    backgroundColor: theme.colors.accentOrange, // #F5C116
    borderRadius: 12,
    height: 54,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
    shadowColor: theme.colors.accentOrange,
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  primaryBtnText: {
    color: theme.colors.ink900,
    fontSize: 16,
    fontWeight: '800',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 28,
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
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#FEE2E2',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: '#1C2434',
    marginBottom: 8,
    textAlign: 'center',
  },
  modalSubtitle: {
    fontSize: 14,
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 24,
  },
  modalTryAgainBtn: {
    width: '100%',
    backgroundColor: '#F5A623',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginBottom: 10,
  },
  modalTryAgainText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  modalResendBtn: {
    paddingVertical: 10,
    alignItems: 'center',
  },
  modalResendText: {
    color: '#6B7280',
    fontSize: 14,
    fontWeight: '700',
  },
});
