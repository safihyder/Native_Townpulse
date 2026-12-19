import { Platform } from 'react-native';
import notifee, {
  AndroidForegroundServiceType,
  AndroidImportance,
} from '@notifee/react-native';
import { getFreshFirebaseIdToken } from './firebaseAuth';
import { getCurrentPosition } from './locationService';
import { updateLiveLocation } from './deliveryApi';

const CHANNEL_ID = 'delivery_location_tracking';
const NOTIFICATION_ID = 'delivery-location-tracking';
const UPDATE_INTERVAL_MS = 15_000;

let serviceRequested = false;
let stopRequested = false;
let currentToken: string | null = null;

const wait = (milliseconds: number) =>
  new Promise<void>(resolve => setTimeout(resolve, milliseconds));

notifee.registerForegroundService(async () => {
  while (!stopRequested) {
    try {
      const location = await getCurrentPosition();
      const token = (await getFreshFirebaseIdToken().catch(() => null)) || currentToken;

      if (token) {
        await updateLiveLocation(token, location.latitude, location.longitude);
      }
    } catch (error) {
      console.warn('[DeliveryBackground] Location update failed:', error);
    }

    await wait(UPDATE_INTERVAL_MS);
  }

  serviceRequested = false;
  currentToken = null;
});

export async function startDeliveryLocationService(idToken: string): Promise<void> {
  if (Platform.OS !== 'android') return;

  currentToken = idToken;
  stopRequested = false;
  if (serviceRequested) return;

  await notifee.createChannel({
    id: CHANNEL_ID,
    name: 'Delivery partner location',
    importance: AndroidImportance.LOW,
  });

  serviceRequested = true;
  try {
    await notifee.displayNotification({
      id: NOTIFICATION_ID,
      title: 'TownPulse delivery partner online',
      body: 'Location sharing stays active while the app is in the background.',
      android: {
        channelId: CHANNEL_ID,
        asForegroundService: true,
        foregroundServiceTypes: [
          AndroidForegroundServiceType.FOREGROUND_SERVICE_TYPE_LOCATION,
        ],
        onlyAlertOnce: true,
        pressAction: { id: 'default' },
      },
    });
  } catch (error) {
    serviceRequested = false;
    throw error;
  }
}

export async function stopDeliveryLocationService(): Promise<void> {
  if (Platform.OS !== 'android' || !serviceRequested) return;

  stopRequested = true;
  try {
    await notifee.stopForegroundService();
  } finally {
    await notifee.cancelNotification(NOTIFICATION_ID);
    serviceRequested = false;
    currentToken = null;
  }
}
