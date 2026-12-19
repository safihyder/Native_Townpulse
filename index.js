/**
 * @format
 */

import { AppRegistry } from 'react-native';
import App from './App';
import { name as appName } from './app.json';
import messaging from '@react-native-firebase/messaging';
import notifee, { AndroidImportance, AndroidCategory } from '@notifee/react-native';
import './src/services/deliveryBackgroundLocation';

/**
 * FCM Background Message Handler
 * This runs even when the app is completely CLOSED/KILLED.
 *
 * RULES:
 * 1. If `remoteMessage.notification` exists, the OS already displays it natively.
 *    DO NOT call notifee.displayNotification() — that causes double display.
 * 2. For data-only messages, gate on `data.type` to pick the correct channel.
 * 3. Never hardcode "New Order" for all message types.
 */
messaging().setBackgroundMessageHandler(async remoteMessage => {
  console.log('[FCM Background] Message received:', JSON.stringify(remoteMessage));

  const { data, notification } = remoteMessage;
  const messageType = data?.type;

  // RULE 1: If FCM notification block exists, the OS renders it natively. STOP.
  if (notification) {
    console.log('[FCM Background] OS natively displaying:', notification.title);
    return;
  }

  // RULE 2: For data-only payloads, handle by type
  const isOrderType =
    messageType === 'NEW_ORDER_RECEIVED' ||
    messageType === 'DELIVERY_REQUEST_ASSIGNED';

  if (isOrderType) {
    // High-priority order channel
    const channelId = await notifee.createChannel({
      id: 'townpulse_orders_bg',
      name: 'Order Alerts',
      importance: AndroidImportance.HIGH,
      sound: 'default',
      vibration: true,
      vibrationPattern: [300, 500, 300, 500],
    });

    await notifee.displayNotification({
      title: data?.title || '🟢 New Order!',
      body: data?.body || 'A new order has arrived. Please accept it!',
      data: data || {},
      android: {
        channelId,
        importance: AndroidImportance.HIGH,
        category: AndroidCategory.ALARM,
        pressAction: { id: 'default' },
      },
    });
  } else {
    // General channel for broadcasts, cancellations, updates, etc.
    const channelId = await notifee.createChannel({
      id: 'townpulse_general',
      name: 'General Updates',
      importance: AndroidImportance.DEFAULT,
      sound: 'default',
      vibration: true,
    });

    await notifee.displayNotification({
      title: data?.title || 'TownPulse',
      body: data?.body || '',
      data: data || {},
      android: {
        channelId,
        importance: AndroidImportance.DEFAULT,
        pressAction: { id: 'default' },
      },
    });
  }
});

AppRegistry.registerComponent(appName, () => App);
