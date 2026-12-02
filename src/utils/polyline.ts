/**
 * Decodes a Google Encoded Polyline string into an array of [lat, lng] pairs.
 * Shared utility — used by LeafletMap, DeliveryHomeTab, OrderTrackingScreen.
 * Includes strict validation against fallback placeholder strings and corrupted coordinates.
 */
export function decodePolyline(str: string): { latitude: number; longitude: number }[] {
  if (!str || typeof str !== 'string' || str.includes('fallback') || str.length < 5) {
    return [];
  }
  const points: { latitude: number; longitude: number }[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  try {
    while (index < str.length) {
      let b: number;
      let shift = 0;
      let result = 0;
      do {
        b = str.charCodeAt(index++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      lat += result & 1 ? ~(result >> 1) : result >> 1;

      shift = 0;
      result = 0;
      do {
        b = str.charCodeAt(index++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      lng += result & 1 ? ~(result >> 1) : result >> 1;

      const pLat = lat / 1e5;
      const pLng = lng / 1e5;

      // Strict coordinate sanity check: valid earth coordinates
      if (pLat >= -90 && pLat <= 90 && pLng >= -180 && pLng <= 180 && (pLat !== 0 || pLng !== 0)) {
        points.push({ latitude: pLat, longitude: pLng });
      } else {
        // If any decoded coordinate is bogus (e.g. 3620.8), reject the entire corrupt string
        return [];
      }
    }
  } catch {
    return [];
  }
  return points;
}
