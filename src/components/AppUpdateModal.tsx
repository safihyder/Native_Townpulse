import React from 'react';
import {
  BackHandler,
  Linking,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import type { UpdateStatus } from '../hooks/useAppUpdateCheck';
import { APP_VERSION } from '../hooks/useAppUpdateCheck';
import { theme } from '../theme/tokens';

type Props = {
  visible: boolean;
  updateStatus: UpdateStatus;
  onSkip: () => void;
};

// ── SVG Icons ────────────────────────────────────────────────────────────────
function UpdateIcon({ size = 56 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <Circle cx="32" cy="32" r="30" stroke={theme.colors.brandPrimary} strokeWidth="3" fill={theme.colors.brandPrimarySoft} />
      <Path d="M32 46V22" stroke={theme.colors.brandPrimary} strokeWidth="3" strokeLinecap="round" />
      <Path d="M24 30l8-8 8 8" stroke={theme.colors.brandPrimary} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M22 46h20" stroke={theme.colors.brandPrimary} strokeWidth="3" strokeLinecap="round" />
    </Svg>
  );
}

function MandatoryIcon({ size = 56 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <Path
        d="M32 4L8 16v16c0 14.4 10.2 27.9 24 32 13.8-4.1 24-17.6 24-32V16L32 4z"
        stroke={theme.colors.brandPrimary}
        strokeWidth="2.5"
        fill={theme.colors.brandPrimarySoft}
      />
      <Path d="M32 22v14" stroke={theme.colors.brandPrimary} strokeWidth="3" strokeLinecap="round" />
      <Circle cx="32" cy="44" r="2" fill={theme.colors.brandPrimary} />
    </Svg>
  );
}

export function AppUpdateModal({ visible, updateStatus, onSkip }: Props) {
  const isMandatory = updateStatus.updateType === 'MANDATORY';
  const banner = updateStatus.banner;
  const title = banner?.title || (isMandatory ? 'Critical Update Required' : 'Update Available');
  const message = updateStatus.message || 'A new version of TownPulse is available.';
  const skipAllowed = !isMandatory && (banner?.skipAllowed !== false);

  // Block back button on mandatory updates
  React.useEffect(() => {
    if (!visible || !isMandatory) return;

    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      // Block back press for mandatory updates
      return true;
    });
    return () => subscription.remove();
  }, [visible, isMandatory]);

  const handleUpdate = () => {
    const storeUrl = updateStatus.storeUrl || banner?.primaryAction?.url;
    if (storeUrl) {
      Linking.openURL(storeUrl).catch(() => {});
    }
  };

  const handleSkip = async () => {
    // Track the skip on backend (fire-and-forget)
    try {
      const { appConfig } = await import('../config/appConfig');
      fetch(`${appConfig.apiBaseUrl}/api/system/update-warning/skip`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform: Platform.OS,
          appVersion: APP_VERSION,
        }),
      }).catch(() => {});
    } catch {}

    onSkip();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {
        if (!isMandatory) onSkip();
      }}
    >
      <View style={styles.overlay}>
        <View style={styles.card}>
          {/* Icon */}
          <View style={styles.iconContainer}>
            {isMandatory ? <MandatoryIcon size={56} /> : <UpdateIcon size={56} />}
          </View>

          {/* Title */}
          <Text style={[styles.title, isMandatory && styles.titleMandatory]}>
            {title}
          </Text>

          {/* Message */}
          <Text style={styles.message} numberOfLines={3} ellipsizeMode="tail">
            {message}
          </Text>

          {/* Version info */}
          <View style={styles.versionRow}>
            <View style={styles.versionBadge}>
              <Text style={styles.versionLabel}>Current</Text>
              <Text style={styles.versionValue}>{APP_VERSION}</Text>
            </View>
            <View style={styles.versionArrow}>
              <Svg width={18} height={18} viewBox="0 0 20 20" fill="none">
                <Path d="M4 10h12M12 6l4 4-4 4" stroke={theme.colors.ink400} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </Svg>
            </View>
            <View style={[styles.versionBadge, styles.versionBadgeNew]}>
              <Text style={[styles.versionLabel, { color: theme.colors.brandPrimary }]}>Latest</Text>
              <Text style={[styles.versionValue, styles.versionValueNew]}>
                {updateStatus.latestVersion}
              </Text>
            </View>
          </View>

          {/* Action buttons */}
          <TouchableOpacity
            style={[styles.updateBtn, isMandatory && styles.updateBtnMandatory]}
            onPress={handleUpdate}
            activeOpacity={0.8}
          >
            <Svg width={20} height={20} viewBox="0 0 20 20" fill="none" style={{ marginRight: 8 }}>
              <Path d="M10 3v10M6 9l4 4 4-4" stroke="#FFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              <Path d="M4 15h12" stroke="#FFF" strokeWidth="2" strokeLinecap="round" />
            </Svg>
            <Text style={styles.updateBtnText}>Update Now</Text>
          </TouchableOpacity>

          {skipAllowed && (
            <TouchableOpacity
              style={styles.skipBtn}
              onPress={handleSkip}
              activeOpacity={0.7}
            >
              <Text style={styles.skipBtnText}>Skip for Now</Text>
            </TouchableOpacity>
          )}

          {isMandatory && (
            <View style={styles.mandatoryNotice}>
              <Svg width={14} height={14} viewBox="0 0 14 14" fill="none" style={{ marginRight: 6 }}>
                <Circle cx="7" cy="7" r="6" stroke="#EF4444" strokeWidth="1.5" />
                <Path d="M7 4v3" stroke="#EF4444" strokeWidth="1.5" strokeLinecap="round" />
                <Circle cx="7" cy="10" r="0.75" fill="#EF4444" />
              </Svg>
              <Text style={styles.mandatoryText}>
                This update is required to continue using the app.
              </Text>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 22,
    width: '100%',
    maxWidth: 340,
    alignItems: 'center',
    ...theme.shadow.card,
    elevation: 16,
  },
  iconContainer: {
    marginBottom: 14,
  },
  title: {
    fontSize: 19,
    fontWeight: '900',
    color: theme.colors.ink900,
    textAlign: 'center',
    marginBottom: 6,
  },
  titleMandatory: {
    color: theme.colors.brandPrimary,
  },
  message: {
    fontSize: 13.5,
    color: theme.colors.ink500,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 16,
    paddingHorizontal: 4,
  },
  versionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 18,
    gap: 10,
  },
  versionBadge: {
    backgroundColor: theme.colors.lineLight,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    alignItems: 'center',
  },
  versionBadgeNew: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
  },
  versionLabel: {
    fontSize: 10,
    color: theme.colors.ink400,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  versionValue: {
    fontSize: 15,
    color: theme.colors.ink900,
    fontWeight: '800',
    marginTop: 2,
  },
  versionValueNew: {
    color: theme.colors.brandPrimary,
  },
  versionArrow: {
    padding: 4,
  },
  updateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.brandPrimary,
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 13,
    width: '100%',
    ...theme.shadow.heavy,
  },
  updateBtnMandatory: {
    backgroundColor: theme.colors.brandPrimary,
  },
  updateBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
  skipBtn: {
    paddingVertical: 10,
    paddingHorizontal: 20,
    marginTop: 8,
  },
  skipBtnText: {
    color: theme.colors.ink500,
    fontSize: 13.5,
    fontWeight: '700',
  },
  mandatoryNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  mandatoryText: {
    fontSize: 11.5,
    color: theme.colors.brandPrimary,
    fontWeight: '700',
    flex: 1,
  },
});
