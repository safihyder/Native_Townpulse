import { DeviceEventEmitter, Platform, PermissionsAndroid } from 'react-native';
import messaging from '@react-native-firebase/messaging';
import notifee, { AndroidImportance, AndroidCategory, AndroidStyle } from '@notifee/react-native';
import { appConfig } from '../config/appConfig';

/**
 * Requests notification permission from the user.
 * On Android 13+ (API 33), this triggers the system permission dialog.
 * On older Android versions, permissions are granted at install time.
 */
export async function requestNotificationPermission(): Promise<boolean> {
  try {
    if (Platform.OS === 'android' && Platform.Version >= 33) {
      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
        {
          title: 'Enable Notifications',
          message:
            'TownPulse needs notification access to alert you about new orders, delivery updates, and important messages.',
          buttonPositive: 'Allow',
          buttonNegative: 'Not Now',
        },
      );

      if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
        console.log('Notification permission denied by user');
        return false;
      }
    }

    const authStatus = await messaging().requestPermission();
    const isAuthorized =
      authStatus === messaging.AuthorizationStatus.AUTHORIZED ||
      authStatus === messaging.AuthorizationStatus.PROVISIONAL;

    if (isAuthorized) {
      console.log('Notification permission granted');
      if (Platform.OS === 'ios' && !messaging().isDeviceRegisteredForRemoteMessages) {
        await messaging().registerDeviceForRemoteMessages();
        console.log('[FCM] Registered device for iOS remote messages');
      }
    }

    return isAuthorized;
  } catch (error) {
    console.error('Error requesting notification permission:', error);
    return false;
  }
}

export const ORDER_CHANNEL_ID = 'townpulse_orders_v2';
export const GENERAL_CHANNEL_ID = 'townpulse_general_v2';
export const CUSTOM_ORDER_SOUND = 'townpulse_order';

/**
 * Creates both notification channels on app startup.
 * Safe to call multiple times — Android ignores duplicate channel creation.
 */
export async function setupNotificationChannels(): Promise<void> {
  if (Platform.OS !== 'android') return;

  try {
    // Clean up legacy channels whose sound was locked to 'default' on Android 8+
    await notifee.deleteChannel('townpulse_orders_bg').catch(() => {});
    await notifee.deleteChannel('townpulse_general').catch(() => {});

    await notifee.createChannel({
      id: ORDER_CHANNEL_ID,
      name: 'Order Alerts',
      importance: AndroidImportance.HIGH,
      sound: CUSTOM_ORDER_SOUND,
      vibration: true,
      vibrationPattern: [300, 500, 300, 500],
    });

    await notifee.createChannel({
      id: GENERAL_CHANNEL_ID,
      name: 'General Updates',
      importance: AndroidImportance.DEFAULT,
      sound: CUSTOM_ORDER_SOUND,
      vibration: true,
    });
  } catch (e) {
    console.error('Failed to create notification channels:', e);
  }
}

/**
 * Sets up THE ONE centralized foreground message handler.
 * This is the ONLY messaging().onMessage listener in the entire app.
 *
 * When a FCM message arrives in the foreground, the OS suppresses the
 * native tray banner. We use Notifee to manually show it on the
 * correct channel based on data.type.
 *
 * After displaying, emits DeviceEventEmitter events so individual
 * screens (Restaurant/Delivery) can react (vibrate, refresh, etc.)
 * WITHOUT creating their own onMessage listeners (which causes duplicates).
 */
export function setupForegroundNotificationHandler() {
  return messaging().onMessage(async remoteMessage => {
    console.log('[FCM Foreground] Received:', JSON.stringify(remoteMessage));

    const type = remoteMessage.data?.type;
    const rawTitle = String(
      remoteMessage.notification?.title || remoteMessage.data?.title || 'TownPulse',
    ).trim();
    const rawBody = String(
      remoteMessage.notification?.body || remoteMessage.data?.body || '',
    ).trim();
    const title = rawTitle.length > 60 ? `${rawTitle.slice(0, 57)}...` : rawTitle;
    const body = rawBody.length > 130 ? `${rawBody.slice(0, 127)}...` : rawBody;

    // Pick pre-created channel based on message type
    const isOrderType =
      type === 'NEW_ORDER_RECEIVED' || type === 'DELIVERY_REQUEST_ASSIGNED';
    const channelId = isOrderType ? ORDER_CHANNEL_ID : GENERAL_CHANNEL_ID;
    const imp = isOrderType ? AndroidImportance.HIGH : AndroidImportance.DEFAULT;

    try {
      await notifee.displayNotification({
        title,
        body,
        data: remoteMessage.data,
        android: {
          channelId,
          importance: imp,
          sound: CUSTOM_ORDER_SOUND,
          color: '#E11D48',
          ...(body.length > 70 ? { style: { type: AndroidStyle.BIGTEXT, text: body } } : {}),
          ...(isOrderType ? { category: AndroidCategory.ALARM } : {}),
          pressAction: { id: 'default' },
        },
        ios: {
          sound: `${CUSTOM_ORDER_SOUND}.mp3`,
          foregroundPresentationOptions: {
            alert: true,
            badge: true,
            sound: true,
          },
        },
      });
    } catch (e) {
      console.error('[FCM Foreground] Notifee display error:', e);
    }

    // Emit events so individual screens can react without duplicate listeners
    if (type === 'NEW_ORDER_RECEIVED') {
      DeviceEventEmitter.emit('tp:new_order', remoteMessage.data);
    } else if (type === 'DELIVERY_REQUEST_ASSIGNED') {
      DeviceEventEmitter.emit('tp:new_dispatch', remoteMessage.data);
    } else if (type === 'ORDER_CANCELLED') {
      DeviceEventEmitter.emit('tp:order_cancelled', remoteMessage.data);
    } else if (type === 'ORDER_DELIVERED') {
      DeviceEventEmitter.emit('tp:order_delivered', remoteMessage.data);
    } else if (type === 'ADMIN_BROADCAST') {
      DeviceEventEmitter.emit('tp:broadcast', remoteMessage.data);
    }
  });
}

/**
 * Gets the FCM token for this device.
 */
export async function getFcmToken(): Promise<string | null> {
  try {
    if (Platform.OS === 'ios') {
      if (!messaging().isDeviceRegisteredForRemoteMessages) {
        await messaging().registerDeviceForRemoteMessages();
      }
      const apnsToken = await messaging().getAPNSToken();
      console.log('[FCM] iOS APNs token:', apnsToken ? 'present' : 'missing');
    }

    const token = await messaging().getToken();
    console.log('[FCM] Token:', token);
    return token;
  } catch (error) {
    console.error('[FCM] Failed to get FCM token:', error);
    return null;
  }
}

export async function uploadFcmToken(idToken: string, fcmToken: string): Promise<boolean> {
  try {
    const res = await fetch(`${appConfig.apiBaseUrl}/api/auth/fcm-token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ token: fcmToken }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      console.warn(`[FCM] Backend token upload failed (${res.status}):`, body);
      return false;
    }
    console.log('[FCM] Token uploaded to backend');
    return true;
  } catch (error) {
    console.warn('[FCM] Backend token upload error:', error);
    return false;
  }
}

export async function syncFcmToken(idToken: string): Promise<string | null> {
  const token = await getFcmToken();
  if (!token) return null;
  await uploadFcmToken(idToken, token);
  return token;
}
