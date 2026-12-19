# iOS Delivery Partner Background Location

This is a future implementation reference for keeping a delivery partner's location current while TownPulse is in the background on iOS. It is not implemented yet; the current background location foreground service is Android-only.

## Why iOS needs separate work

iOS does not use Android foreground services or their persistent notification. Background location must be enabled through Core Location, the app's location authorization, and the iOS Background Modes capability. A remote FCM/APNs alert can be displayed while the app is backgrounded, but the backend only dispatches to partners with a recent location.

The backend currently considers a partner's location stale after 40 seconds (`DEFAULT_STALE_LOCATION_SECONDS` in `deliveryDispatchService.js`). Background tracking must therefore keep sending real location updates, or dispatch eligibility must be deliberately redesigned. Do not refresh the server timestamp using old coordinates just to appear active.

## Current integration points

- [`Info.plist`](../ios/TownPulseMobileAuth/Info.plist) has an empty `NSLocationWhenInUseUsageDescription`; it has no Always usage descriptions or `UIBackgroundModes` location entry.
- [`locationService.ts`](../src/services/locationService.ts) currently returns success for iOS in `requestLocationPermission()` without requesting iOS authorization.
- [`DeliveryHomeTab.tsx`](../src/screens/delivery/DeliveryHomeTab.tsx) starts and stops the location watch based on delivery mode. It currently sends foreground location updates and a 25-second heartbeat.
- [`deliveryApi.ts`](../src/services/deliveryApi.ts) exposes `updateLiveLocation()` for posting coordinates to the backend.

## iOS project configuration

1. In Xcode, open the TownPulse target's **Signing & Capabilities** tab and add **Background Modes**. Enable **Location updates**.
2. Ensure `Info.plist` contains clear purpose strings. Adapt the wording to the actual product disclosure; do not ship blank values.

   ```xml
   <key>NSLocationWhenInUseUsageDescription</key>
   <string>Your location helps show delivery requests near you while you are online.</string>
   <key>NSLocationAlwaysAndWhenInUseUsageDescription</key>
   <string>When you choose to go online, TownPulse uses your location in the background to keep your availability accurate and deliver nearby orders.</string>
   <key>NSLocationAlwaysUsageDescription</key>
   <string>When you choose to go online, TownPulse uses your location in the background to keep your availability accurate and deliver nearby orders.</string>
   <key>UIBackgroundModes</key>
   <array>
       <string>location</string>
   </array>
   ```

   `NSLocationAlwaysUsageDescription` is retained for compatibility with the current React Native Geolocation package's authorization selection. Keep the two Always descriptions consistent.
3. Keep the app's location privacy policy and App Store privacy disclosures accurate. Background location should only run while the partner is signed in and has explicitly chosen an online/active mode.

## Permission and tracking implementation

The project uses `@react-native-community/geolocation`, which supports iOS Always authorization and background location updates. Configure it before starting the delivery watch:

```ts
Geolocation.setRNConfiguration({
  skipPermissionRequests: false,
  authorizationLevel: 'always',
});
```

Request authorization while the app is in the foreground and before marking the partner online. Handle denial explicitly and direct the partner to iOS Settings when they need to change a denied permission. Do not silently treat the current `requestLocationPermission()` iOS success return as proof that permission was granted.

When online, keep Core Location updates active while the app is backgrounded and forward valid fixes through `updateLiveLocation()`. Stop the watch when the partner goes offline or signs out. Use an appropriate accuracy/distance policy to balance dispatch freshness, battery use, and route needs.

Do not rely only on a JavaScript timer for background heartbeats: iOS may suspend timers. Verify that native location events continue while the device is locked and the app is backgrounded. Because the backend freshness limit is 40 seconds, test the stationary-partner case as well as movement. If Core Location cannot meet that limit reliably, coordinate a backend freshness/dispatch policy change instead of posting stale coordinates as fresh.

## Push notifications are separate

Background location is needed for dispatch eligibility; it is not what displays an incoming-order alert. For iOS alerts, verify all of the following separately:

- The user has granted notification authorization.
- The app's APNs configuration/key is valid in Firebase Cloud Messaging.
- The iOS app target has the Push Notifications capability.
- A background order notification is visible on a physical iPhone when the app is backgrounded.

An iOS background location indicator may be shown by the system while location is being used. There is no Android-style ongoing foreground-service notification on iOS.

## Device test checklist

- Test on a physical iPhone; simulator results are not sufficient for background behavior.
- Grant location and notification permissions, go online, lock the device, and confirm location updates continue reaching the backend for longer than 40 seconds.
- Repeat while stationary and while moving; verify battery use and the system location indicator.
- Confirm order pushes appear with TownPulse foregrounded, backgrounded, and after returning from the lock screen.
- Go offline and sign out; confirm location updates stop.
- Test denied/restricted location permission, Precise Location disabled, notification permission denied, GPS disabled, and network loss.
- Force-quitting the app stops background work. Do not promise order dispatch while the user has force-quit TownPulse.
