# Banners & Advertisements API Documentation

This document describes the Promo Banners system used in Townpulse, enabling administrators to configure image carousels and links on the customer home screen, complete with geographic location scoping to prevent cross-city advertisement leaks.

---

## File Footprint
*   **Model**: [Banner.js](file:///e:/Townpulse/TownpulseBackend/src/models/Banner.js)
*   **Controller**: [bannerController.js](file:///e:/Townpulse/TownpulseBackend/src/controllers/bannerController.js)
*   **Routes**: [bannerRoutes.js](file:///e:/Townpulse/TownpulseBackend/src/routes/bannerRoutes.js)
*   **Validations**: [bannerValidation.js](file:///e:/Townpulse/TownpulseBackend/src/validations/bannerValidation.js)

---

## 1. Database Schema Reference (`src/models/Banner.js`)

| Field Name | Type | Options / Enums | Description |
| :--- | :--- | :--- | :--- |
| **`title`** | `String` | Trimmed | Optional label/title for administrative cataloging. |
| **`imageUrl`** | `String` | Required, URL | Link to the hosted banner image (CDN or Cloud storage URL). |
| **`linkType`** | `String` | `RESTAURANT`, `EXTERNAL`, `PROMO`, `NONE` | Categorizes what action occurs when a user clicks the banner. |
| **`linkId`** | `String` | Default: `null` | Target reference. Restaurant ObjectId for `RESTAURANT`, external URL for `EXTERNAL`, coupon code for `PROMO`. |
| **`city`** | `String` | Trimmed, Default: `null`, Indexed | Target city name (e.g., `'Gaya'`, `'Patna'`). If `null`, banner is Universal across all cities. |
| **`deliveryAreaId`** | `ObjectId` | Ref: `DeliveryArea`, Default: `null`, Indexed | Target delivery operational zone. If `null`, banner applies to the whole city. |
| **`isActive`** | `Boolean` | Default: `true` | Allows enabling or disabling the banner. |
| **`displayOrder`** | `Number` | Default: `0`, Min 0 | Sort weight (lower values render first). |
| **`validFrom`** | `Date` | Default: `null` | Start date-time of banner visibility (null means immediate). |
| **`validUntil`** | `Date` | Default: `null` | Expiration date-time of banner visibility (null means permanent). |

---

## 2. Zod Validation Schemas (`src/validations/bannerValidation.js`)

### `createBannerSchema`
Enforced when creating new banners:
*   `title`: String (optional).
*   `imageUrl`: String containing a valid URL (required).
*   `linkType`: Enum (`RESTAURANT`, `EXTERNAL`, `PROMO`, `NONE`) (optional).
*   `linkId`: String (optional, nullable).
*   `city`: String trimmed (optional, nullable). Set `null` for platform-wide promotions.
*   `deliveryAreaId`: 24-character hexadecimal ObjectId string (optional, nullable).
*   `isActive`: Boolean (optional).
*   `displayOrder`: Number (min 0, optional).
*   `validFrom`: String containing valid ISO date (optional, nullable).
*   `validUntil`: String containing valid ISO date (optional, nullable).

### `updateBannerSchema`
Partial of `createBannerSchema` (all fields optional) used for `PUT` updates.

---

## 3. Route & Endpoint Definitions

The listing endpoint (`GET /api/banners`) is public. All write/delete operations are restricted to Admins.

| Method | Endpoint | Auth Required | Access Level | Controller Function | Description |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`GET`** | `/api/banners` | No | Public (Any) | `getBanners` | Fetches active banners sorted by `displayOrder`, filtered by customer location. |
| **`POST`** | `/api/banners` | Yes | Admin | `createBanner` | Creates a new banner advertisement with optional geographic targeting. |
| **`GET`** | `/api/banners/:id` | Yes | Admin | `getBanner` | Retrieves details of a specific banner. |
| **`PUT`** | `/api/banners/:id` | Yes | Admin | `updateBanner` | Updates fields on a specific banner. |
| **`DELETE`**| `/api/banners/:id` | Yes | Admin | `deleteBanner` | Deletes a banner. |

---

## 4. Location-Aware Banner Discovery

To prevent customers in City A from seeing promotions or restaurant links for City B, `GET /api/banners` supports geographic resolution parameters:

### Query Parameters
*   `activeOnly` (`String`, e.g. `'true'`): When `true`, filters for `isActive === true` and current timestamp between `validFrom` and `validUntil`.
* `lat`, `lng` (`Number`, required for customer requests with `activeOnly=true`): Customer coordinates, used by the server to resolve a serviceable `DeliveryArea`.
* `city` (`String`, optional): City name hint. For active customer requests, the resolved area's city is authoritative.
* `deliveryAreaId` (`String`, optional): `DeliveryArea` ObjectId hint. For active customer requests, the server resolves the area from coordinates and does not trust this value.

### 3-Tier Geographic Matching Logic
For `activeOnly=true` customer requests, the backend first requires valid coordinates and resolves them against active serviceable delivery-area polygons. If coordinates are missing, the request returns no banners. If coordinates are invalid, it returns a validation error. If no serviceable area contains the point, it returns an empty banner list; city-wide and universal banners are not shown outside delivery coverage.

After a serviceable area has been resolved, the backend applies a 3-tier `$or` filter:
1. **Universal Banners**: `{ city: null, deliveryAreaId: null }` (Visible everywhere).
2. **City-Wide Banners**: `{ city: resolvedCity, deliveryAreaId: null }` (Visible to all users in that city).
3. **Area-Specific Banners**: `{ deliveryAreaId: resolvedAreaId }` (Visible strictly to users in that delivery zone).

Banners for other cities or disjoint delivery zones are strictly excluded. Universal and city-wide banners remain visible only to customers whose coordinates resolve to a serviceable delivery area.

### Admin Discovery
When administrators list banners via `GET /api/banners` without `activeOnly='true'` and without location filters, the query returns all banners globally across all cities to allow administrative oversight.

---

## 5. Frontend Integration Guide

When the customer mobile app requests active banners, supply the selected delivery address coordinates. A city name alone is not enough to establish delivery coverage:
```javascript
// Fetch active banners only after location can be checked against serviceable areas
const res = await api.get('/api/banners', {
    params: {
        activeOnly: 'true',
        lat: customerLocation.latitude,
        lng: customerLocation.longitude,
        city: customerCity
    }
});
```

### Action Redirection Handling
In the mobile app, when a user taps a banner item, parse `linkType` and `linkId`:
*   `RESTAURANT`: Redirect within the app to the restaurant page matching `linkId`. The restaurant details page will verify serviceability if coordinates are passed.
*   `PROMO`: Apply coupon code `linkId` to the active cart or open the promotion details page.
*   `EXTERNAL`: Open the URL specified in `linkId` inside the device browser or webview.
*   `NONE`: The banner image is purely informative and has no click action.
