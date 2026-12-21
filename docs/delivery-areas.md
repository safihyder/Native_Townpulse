# Delivery Areas & Geofencing API Documentation

This document describes the geographical geofence boundaries (service zones) used in Townpulse for location availability validation, shipping estimates, dynamic surge pricing, and area-wise item display markups.

---

## File Footprint
*   **Model**: [DeliveryArea.js](file:///e:/Townpulse/TownpulseBackend/src/models/DeliveryArea.js)
*   **Controller**: [deliveryAreaController.js](file:///e:/Townpulse/TownpulseBackend/src/controllers/deliveryAreaController.js)
*   **Routes**: [deliveryAreaRoutes.js](file:///e:/Townpulse/TownpulseBackend/src/routes/deliveryAreaRoutes.js)
*   **Validations**: [deliveryAreaValidation.js](file:///e:/Townpulse/TownpulseBackend/src/validations/deliveryAreaValidation.js)
*   **Helper Service**: [deliveryAreaService.js](file:///e:/Townpulse/TownpulseBackend/src/services/deliveryAreaService.js)
*   **Guard**: [areaManagerGuard.js](file:///e:/Townpulse/TownpulseBackend/src/utils/areaManagerGuard.js)

---

## 1. Database Schema Reference (`src/models/DeliveryArea.js`)

| Field Name | Type | Options / Enums | Description |
| :--- | :--- | :--- | :--- |
| **`name`** | `String` | Required, Unique, Trimmed | Label of the delivery zone (e.g. `Koramangala Zone`). |
| **`city`** | `String` | Required, Trimmed | Targeted city (e.g. `BANGALORE`). |
| **`boundary`** | `Object` | GeoJSON `Polygon` | Coordinate boundary array definition. Details below. |
| **`config`** | `Object` | Nested structure | Operational fee & pricing policies for the zone. Details below. |
| **`lastUpdatedBy`** | `ObjectId`| Ref: `User` | ID of the admin/area manager who saved changes. |

### GeoJSON Boundary Subdocument (`boundary`)
*   **`type`** (`String`): Must be set to `"Polygon"`.
*   **`coordinates`** (`Array` of Longitude/Latitude pairs):
    *   Formatted as nested arrays: `[[ [lng, lat], [lng, lat], [lng, lat], [lng, lat] ]]`.
    *   *Note*: The polygon must close (the last coordinate point must match the first point).

### Zone Configuration Subdocument (`config`)
*   **`minOrderValue`** (`Number`): Minimum cart subtotal required to deliver in this zone.
*   **`baseDeliveryFee`** (`Number`): Default delivery charge for checkout in this zone.
*   **`itemMarkupPercent`** (`Number`, default `0`, range `0–50`): Area-level percentage markup added to customer item display prices in this zone.
*   **`isServiceable`** (`Boolean`): Toggle to suspend deliveries in the area (e.g., during disasters).
*   **`estimatedDeliveryTime`** (`String`): Human-readable SLA estimate (e.g., `30-45 mins`).
*   **`surgeMultiplier`** (`Number`): Dynamic multiplier (e.g. `1.5` for 1.5x fee) applied during weather/demand peaks.
*   **`surgeReason`** (`String`): Public reason shown for the surge pricing (e.g. `HEAVY_RAIN`).
*   **`partnerSurgeSharePercent`** (`Number`): Percentage split of the customer surge fee passed to delivery partners as bonus earnings (Default: `70`, Range: `0–100`). Configured by Admin or Area Manager in the portal.
*   **`maxDeliveryDistanceKm`** (`Number`): Maximum serviceable delivery radius in km (default `10`, range `1–50`). Acts as the server-enforced ceiling for restaurant discovery.

---

## 2. Dynamic Location Verification (`$geoIntersects`)

To resolve which delivery zone matches a user's location, the server queries the boundary database index:
```javascript
const zone = await DeliveryArea.findOne({
    boundary: {
        $geoIntersects: {
            $geometry: {
                type: 'Point',
                coordinates: [lng, lat]
            }
        }
    }
});
```

---

## 3. Route & Endpoint Definitions

Listing and checks are public. Mutating routes are restricted to Admins and Area Managers (scoped to their assigned zone).

| Method | Endpoint | Auth Required | Access Level | Controller Function | Description |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`GET`** | `/api/delivery-areas` | No | Public | `getDeliveryAreas` | Returns all delivery zones. |
| **`GET`** | `/api/delivery-areas/check`| No | Public | `checkLocation` | Resolves which zone coordinates `?lat=&lng=` fall inside. |
| **`GET`** | `/api/delivery-areas/active-surges`| No | Public | `getActiveSurges` | Returns all zones with active surge multipliers (>1.0x), split percentages, and reasons for rider app maps/heatmaps. |
| **`POST`** | `/api/delivery-areas` | Yes | Admin Only | `createDeliveryArea` | Creates a new geofenced delivery zone. |
| **`PUT`** | `/api/delivery-areas/:id`| Yes | Admin / Area Manager | `updateDeliveryArea` | Updates a zone's boundary, surge multipliers, or `config.itemMarkupPercent`. Automatically invalidates menu caches and triggers driver mobilization if surge is active. |
| **`DELETE`**| `/api/delivery-areas/:id`| Yes | Admin Only | `deleteDeliveryArea` | Deletes a delivery area zone. |

---

## 4. Area-Level Item Display Markups

When an Admin or Area Manager sets `config.itemMarkupPercent` (e.g. `10%`):
1. **Fallback in Precedence Hierarchy**: Unless overridden by an item-specific markup (`Item.markupPercent`) or restaurant-specific markup (`Restaurant.flags.itemMarkupPercent`), all items delivered to this zone automatically receive the zone markup.
2. **Real-time Price Resolution**: `Display Price = Base Price + round((Base Price * itemMarkupPercent) / 100)`.
3. **Cache Invalidation**: Updating `itemMarkupPercent` flushes all restaurant menu caches in Redis (`restaurant:menu:*`) to ensure instant propagation across customer apps.
4. **Settlement Protection**: The extra percentage is platform profit and is not paid out to the restaurant.

---

## 5. Surge Pricing Driver Mobilization & Revenue Split

When an Admin or Area Manager updates a delivery zone with `surgeMultiplier > 1.0`:
1. **Automated Driver Notification Dispatch**:
   The backend's `notifyDeliveryPartnersOfSurge` automatically locates all delivery partners matching:
   * Assigned to this area (`deliveryProfile.assignedAreaId == area._id`),
   * Assigned to this city (`deliveryProfile.assignedCity == area.city`), or
   * Currently located inside the polygon boundary (`lastLocation` within boundary).
2. **High-Priority Push Notification**:
   Sends an immediate FCM push (`ZONE_SURGE_ACTIVATED`):
   * **Title**: `⚡ High Demand Surge: {zone.name}`
   * **Body**: `Surge multiplier of {multiplier}x is now active in {zone.name} ({reason}). Go online now to earn {partnerShare}% surge bonus on every delivery!`
3. **Dynamic Percentage Split**:
   * Customer pays: `baseDeliveryFee * surgeMultiplier` (e.g. ₹30 * 1.5x = ₹45 -> ₹15 surge fee).
   * Rider bonus: `Math.round(customerSurgeFee * (partnerSurgeSharePercent / 100))` (e.g. 70% of ₹15 = +₹11 bonus).
   * Platform margin: `customerSurgeFee - riderBonus` (e.g. 30% = +₹4 platform revenue).

---

## 6. Customer Home Delivery-Area & Banner Implementation Plan

### Goal

Resolve the customer's selected delivery coordinates against an active delivery area before loading area-dependent home content. Customers outside every serviceable area must see a clear **"We're not delivering in your area"** state instead of a misleading zero-restaurant result or delivery promotion. Customers in one area must not receive banners targeted to another area.

This section records the intended behavior and follow-up plan. The customer home screen now checks the selected coordinates before loading delivery content. It shows a separate **"We're not delivering in your area"** view, with a location-change action, when the check finds no serviceable area. Missing coordinates and check failures have separate prompts. Backend hardening and the remaining acceptance criteria below should still be verified as part of the full rollout.

### Current behavior to account for

* [`UserHomeTab.tsx`](../src/screens/user/UserHomeTab.tsx) starts banner, restaurant, item, and coupon requests together. It supplies coordinates and optional city to the banner request, but does not resolve or retain a `deliveryAreaId` first.
* The home screen treats an empty restaurant array as "No restaurants match this filter." It has no separate state for an unresolved location, an out-of-area location, or an availability-check failure.
* [`userApi.ts`](../src/services/userApi.ts) already supports a `deliveryAreaId` parameter for banner and restaurant requests.
* The backend's [`deliveryAreaService.js`](../../TownpulseBackend/src/services/deliveryAreaService.js) resolves coordinates to an area only when that area is serviceable. `GET /api/delivery-areas/check` returns `{ success: true, data: area }` for a match and `{ success: false, message: ... }` when there is no match.
* [`bannerController.js`](../../TownpulseBackend/src/controllers/bannerController.js) currently includes universal and same-city banners in active banner results. It also resolves an area from coordinates when possible. The home flow must not request/display banners when no serviceable area is resolved.
* [`restaurantLocationService.js`](../../TownpulseBackend/src/services/restaurantLocationService.js) can still apply distance-based restaurant discovery when coordinates do not resolve to an area. Confirm and close this backend path so an out-of-area point cannot be treated as serviceable merely because a restaurant is nearby.

### Target behavior and request flow

1. **Use the selected delivery address as the source of truth.** Read its latitude and longitude (including the existing `coordinates` and top-level field formats). If coordinates are missing, do not infer serviceability from city text or show area-targeted home content. Prompt the customer to select an address or enable location.
2. **Resolve serviceability before loading home content.** Call `GET /api/delivery-areas/check?lat={lat}&lng={lng}`. Treat a successful response with a valid area ID as serviceable. Treat a successful response with no matching serviceable area as out-of-area. Treat network, malformed-coordinate, and server errors as a distinct retryable check failure—not as an empty restaurant list.
3. **Gate area-dependent requests on a successful area resolution.** Only after resolving a serviceable area, load banners, restaurants, popular items, and delivery-dependent coupons. Send the resolved `deliveryAreaId` and coordinates to location-aware endpoints. The server remains authoritative: it must verify the area against the coordinates rather than trusting a client-supplied ID.
4. **Discard stale responses.** If the customer changes the delivery address while resolution or content requests are in flight, ignore the older request results and render only content for the latest selected address.
5. **Clear scoped content when location changes or becomes unserviceable.** Do not leave a previous area's banners or restaurants visible while a new location is being checked or after the check reports no serviceable area.

### Banner targeting rules

* For a serviceable customer, include banners targeted to the resolved `deliveryAreaId`; never include banners targeted to a different area.
* Do not return or render delivery banners when coordinates resolve to no serviceable area, even if a banner is global or city-wide.
* Make any permitted city-wide or global campaigns explicit in banner targeting/admin behavior. Do not use an implicit fallback that can accidentally expose another area's campaign. Recommended default: exact-area banners only until the product explicitly approves broader campaign scopes.
* Keep validity windows, active status, display ordering, and existing banner navigation behavior unchanged.

### Home screen states

Render an explicit state instead of overloading the restaurant empty state:

| State | Home behavior |
| --- | --- |
| Location not selected / coordinates unavailable | Ask the customer to choose a delivery address or enable location; do not show area-targeted banners or restaurant results. |
| Checking serviceability | Show a loading state and suppress stale location-specific content. |
| Outside all serviceable areas | Show **"We're not delivering in your area"**, offer the location selector, and hide delivery banners, restaurant results, and other delivery-dependent browse content. Keep independent account/navigation UI and any active-order UI intact. |
| Serviceable area, content loading | Show normal loading UI for that area's content. |
| Serviceable area, no restaurants | Show a distinct "No restaurants are currently available in {area}" message; this is not the out-of-area state. |
| Availability/content request failed | Show a retry action and an appropriate error message; do not silently convert failures to "not delivering" or "no restaurants." |
| Serviceable area with results | Show only content returned for that area and its permitted banner scopes. |

### API and backend alignment

1. Keep `/api/delivery-areas/check` as the canonical coordinate-resolution contract, or return equivalent explicit availability metadata from the home-data endpoint if the team later consolidates requests.
2. Validate that `lat` and `lng` are finite numbers within geographic bounds, accepting valid zero values (for example, coordinates on the equator or prime meridian). Distinguish invalid input from a valid point outside coverage.
3. Ensure restaurant discovery returns no serviceable restaurants when coordinates do not resolve to an active serviceable area. Consider adding backward-compatible response fields such as `serviceable`, `availabilityReason`, and `deliveryArea` so the client can distinguish `NO_DELIVERY_AREA` from `NO_RESTAURANTS_IN_AREA` without relying on an empty array.
4. Ensure banner queries require a resolved serviceable area for customer requests. Validate that a supplied `deliveryAreaId` matches the coordinates; return no customer banners for an out-of-area point. Preserve an explicit admin path for retrieving all banners if it is currently used.
5. Review the banner schema/admin workflow for how exact-area, city-wide, and global scopes are represented. Preserve existing banner records during any migration and make ambiguous legacy null scopes an explicit product decision.
6. If two serviceable polygons overlap, define a deterministic resolution rule and validate area boundaries/admin edits against it. The customer should receive one stable area ID for both banner and restaurant requests.

### Implementation sequence

1. **Confirm existing contracts and targeting policy:** verify actual API responses, caller usage, and how current banner records are scoped. Decide whether city-wide/global campaigns are allowed for customers inside a serviceable area.
2. **Harden backend availability and content filtering:** prevent distance-only discovery outside serviceable polygons; make the availability distinction explicit; enforce area matching and out-of-area banner suppression. Add focused backend tests first.
3. **Add typed client API support:** type the area-check response and home availability state; consistently pass the resolved area ID and coordinates to banner/restaurant requests.
4. **Refactor home loading:** resolve the current address first, then request dependent content; cancel or ignore stale results and clear old scoped content on address changes.
5. **Add the distinct user experience:** implement location-required, checking, outside-coverage, serviceable-empty, retry, and normal content states. Keep the existing location selector as the recovery action.
6. **Verify and release gradually:** test API and UI behavior against representative inside/outside coordinates and existing banner records; release behind a feature flag or staged rollout if available, then monitor availability and banner results.

### Acceptance criteria and test cases

* Coordinates inside Area A produce Area A's ID; Area B-targeted banners never appear for that customer.
* Coordinates outside every active serviceable area produce the explicit out-of-area state, no delivery banners, and no serviceable restaurant results—even if a restaurant is within the configured distance radius.
* An area marked non-serviceable is treated as outside coverage.
* A serviceable area with zero restaurants shows the distinct in-area empty state, not the out-of-area message.
* Missing coordinates, malformed coordinates, permission denial, network timeout, and server error each have deterministic UX and do not display stale or wrongly scoped content.
* Changing from Area A to Area B while requests are in flight cannot leave Area A banners or restaurant data on screen.
* Same-area banners retain active/date filtering and display order. Any approved city-wide/global banner behavior is covered by explicit tests.
* Existing restaurant search, menu, cart, and location selection continue to use the selected delivery address and remain compatible with the availability response.

### Product decisions to confirm before implementation

* Should city-wide or global banners be visible to customers inside a serviceable area, or should all customer banners be assigned to one exact delivery area? The recommended initial behavior is exact-area only.
* When the customer denies GPS permission and has no saved address, should the app offer manual address selection, request permission again, or both?
* What localized copy and support/contact action should accompany the out-of-area state?
* How should overlapping delivery-area polygons be resolved or prevented in the admin workflow?
