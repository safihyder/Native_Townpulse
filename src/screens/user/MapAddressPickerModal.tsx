import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import WebView from 'react-native-webview';
import { getCurrentPosition, reverseGeocode } from '../../services/locationService';
import { LocationPinIcon, SearchIcon } from '../../components/SvgIcons';
import { theme } from '../../theme/tokens';

type Props = {
  visible: boolean;
  onClose: () => void;
  onSelectLocation: (lat: number, lng: number) => void;
  initialLat?: number;
  initialLng?: number;
};

type SearchResult = {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  type: string;
  address?: Record<string, string>;
};

export function MapAddressPickerModal({
  visible,
  onClose,
  onSelectLocation,
  initialLat = 24.7644,
  initialLng = 85.0016,
}: Props) {
  const [loading, setLoading] = useState(true);
  const [selectedCoords, setSelectedCoords] = useState<{ lat: number; lng: number } | null>({
    lat: initialLat,
    lng: initialLng,
  });
  const [resolvedAddress, setResolvedAddress] = useState<string>('Move map to adjust pin');
  const [resolvingAddr, setResolvingAddr] = useState(false);
  const [recentering, setRecentering] = useState(false);

  const webviewRef = useRef<WebView>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const geocodeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (visible) {
      setSelectedCoords({ lat: initialLat, lng: initialLng });
    }
  }, [visible, initialLat, initialLng]);

  const scheduleReverseGeocode = useCallback((lat: number, lng: number) => {
    if (geocodeTimerRef.current) clearTimeout(geocodeTimerRef.current);
    setResolvingAddr(true);
    geocodeTimerRef.current = setTimeout(async () => {
      try {
        const addr = await reverseGeocode({ latitude: lat, longitude: lng });
        setResolvedAddress(addr || `${lat.toFixed(4)}, ${lng.toFixed(4)}`);
      } catch {
        setResolvedAddress(`${lat.toFixed(4)}, ${lng.toFixed(4)}`);
      } finally {
        setResolvingAddr(false);
      }
    }, 450);
  }, []);

  const searchPlaces = useCallback(async (text: string) => {
    if (text.trim().length < 2) {
      setResults([]);
      setShowResults(false);
      return;
    }

    setSearching(true);
    setShowResults(true);

    try {
      const encoded = encodeURIComponent(text.trim());
      const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encoded}&countrycodes=in&addressdetails=1&limit=6&accept-language=en`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'TownPulse-App/1.0' },
      });
      const data: SearchResult[] = await res.json();
      setResults(data);
    } catch {
      setResults([]);
    } finally {
      setSearching(false);
    }
  }, []);

  const handleQueryChange = (text: string) => {
    setQuery(text);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => searchPlaces(text), 400);
  };

  const formatDisplayName = (name: string): string => {
    const parts = name.split(', ');
    if (parts.length <= 3) return name;
    return parts.slice(0, 3).join(', ') + '…';
  };

  const handleSelectResult = (item: SearchResult) => {
    const lat = parseFloat(item.lat);
    const lng = parseFloat(item.lon);
    setSelectedCoords({ lat, lng });
    setResolvedAddress(formatDisplayName(item.display_name));
    setShowResults(false);
    setQuery(formatDisplayName(item.display_name));
    Keyboard.dismiss();

    webviewRef.current?.injectJavaScript(`
      map.setView([${lat}, ${lng}], 16);
      true;
    `);
  };

  const handleRecenter = async () => {
    setRecentering(true);
    try {
      const coords = await getCurrentPosition();
      setSelectedCoords({ lat: coords.latitude, lng: coords.longitude });
      webviewRef.current?.injectJavaScript(`
        map.setView([${coords.latitude}, ${coords.longitude}], 16);
        true;
      `);
      scheduleReverseGeocode(coords.latitude, coords.longitude);
    } catch {
      /* ignore if GPS unavailable */
    } finally {
      setRecentering(false);
    }
  };

  const mapHtml = useMemo(() => `
    <!DOCTYPE html>
    <html>
    <head>
      <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
      <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
      <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
      <style>
        body { margin: 0; padding: 0; }
        #map { height: 100vh; width: 100vw; }
        .pin-wrap {
          position: absolute;
          top: 50%;
          left: 50%;
          transform: translate(-50%, -100%);
          z-index: 1000;
          pointer-events: none;
          display: flex;
          flex-direction: column;
          align-items: center;
        }
        .pin-shadow {
          width: 14px;
          height: 5px;
          background: rgba(24,24,27,0.35);
          border-radius: 50%;
          margin-top: -3px;
        }
      </style>
    </head>
    <body>
      <div id="map"></div>
      <div class="pin-wrap">
        <svg width="42" height="42" viewBox="0 0 24 24" fill="#E11D48" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
          <circle cx="12" cy="10" r="3.2" fill="#FFFFFF" stroke="none"></circle>
        </svg>
        <div class="pin-shadow"></div>
      </div>
      <script>
        var map = L.map('map', { zoomControl: false, minZoom: 11, maxZoom: 20 }).setView([${initialLat}, ${initialLng}], 15);
        L.tileLayer('https://mt{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}&hl=en', {
          maxZoom: 20,
          minZoom: 11,
          subdomains: ['0', '1', '2', '3'],
          attribution: '© Google Maps'
        }).addTo(map);

        map.on('moveend', function() {
          var center = map.getCenter();
          window.ReactNativeWebView.postMessage(JSON.stringify({
            event: 'onRegionChangeComplete',
            lat: center.lat,
            lng: center.lng
          }));
        });

        window.ReactNativeWebView.postMessage(JSON.stringify({
          event: 'onRegionChangeComplete',
          lat: ${initialLat},
          lng: ${initialLng}
        }));
      </script>
    </body>
    </html>
  `, [initialLat, initialLng]);
  const mapSource = useMemo(() => ({ html: mapHtml }), [mapHtml]);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={s.overlay}>
        <View style={s.container}>
          <View style={s.handleBar} />

          {/* Header */}
          <View style={s.header}>
            <View>
              <Text style={s.title}>Pin Delivery Location</Text>
              <Text style={s.subtitle}>Drag map to place the pin at your doorstep</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={s.closeBtn} activeOpacity={0.75}>
              <Text style={s.closeTxt}>✕</Text>
            </TouchableOpacity>
          </View>

          {/* Search Bar */}
          <View style={s.searchContainer}>
            <View style={s.searchInputWrap}>
              <SearchIcon size={17} color={theme.colors.brandPrimary} />
              <TextInput
                style={s.searchInput}
                placeholder="Search area, street, landmark..."
                placeholderTextColor={theme.colors.ink400}
                value={query}
                onChangeText={handleQueryChange}
                onFocus={() => {
                  if (results.length > 0) setShowResults(true);
                }}
                returnKeyType="search"
                onSubmitEditing={() => searchPlaces(query)}
                autoCorrect={false}
              />
              {query.length > 0 && (
                <TouchableOpacity
                  onPress={() => {
                    setQuery('');
                    setResults([]);
                    setShowResults(false);
                  }}
                  style={s.clearBtn}
                >
                  <Text style={s.clearBtnText}>✕</Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Search Results Dropdown */}
            {showResults && (
              <View style={s.resultsDropdown}>
                {searching ? (
                  <View style={s.searchingRow}>
                    <ActivityIndicator size="small" color={theme.colors.brandPrimary} />
                    <Text style={s.searchingText}>Searching places…</Text>
                  </View>
                ) : results.length === 0 ? (
                  <View style={s.searchingRow}>
                    <Text style={s.noResultText}>No matching places found</Text>
                  </View>
                ) : (
                  <FlatList
                    data={results}
                    keyExtractor={item => String(item.place_id)}
                    keyboardShouldPersistTaps="handled"
                    style={s.resultsList}
                    renderItem={({ item }) => (
                      <TouchableOpacity
                        style={s.resultItem}
                        onPress={() => handleSelectResult(item)}
                        activeOpacity={0.75}
                      >
                        <View style={s.resultPinBadge}>
                          <LocationPinIcon size={14} color={theme.colors.brandPrimary} />
                        </View>
                        <View style={s.resultTextWrap}>
                          <Text style={s.resultTitle} numberOfLines={1}>
                            {item.display_name.split(',')[0]}
                          </Text>
                          <Text style={s.resultSub} numberOfLines={1}>
                            {item.display_name.split(',').slice(1).join(',').trim()}
                          </Text>
                        </View>
                      </TouchableOpacity>
                    )}
                  />
                )}
              </View>
            )}
          </View>

          {/* Map */}
          <View style={s.mapContainer}>
            {loading && <ActivityIndicator size="large" color={theme.colors.brandPrimary} style={s.loader} />}
            <WebView
              ref={webviewRef}
              source={mapSource}
              onLoadEnd={() => setLoading(false)}
              onMessage={event => {
                try {
                  const data = JSON.parse(event.nativeEvent.data);
                  if (data.event === 'onRegionChangeComplete') {
                    setSelectedCoords({ lat: data.lat, lng: data.lng });
                    scheduleReverseGeocode(data.lat, data.lng);
                  }
                } catch {}
              }}
              style={s.webview}
            />

            {/* Floating Recenter GPS button */}
            <TouchableOpacity
              style={s.recenterBtn}
              onPress={handleRecenter}
              disabled={recentering}
              activeOpacity={0.85}
            >
              {recentering ? (
                <ActivityIndicator size="small" color={theme.colors.brandPrimary} />
              ) : (
                <>
                  <LocationPinIcon size={16} color={theme.colors.brandPrimary} />
                  <Text style={s.recenterText}>Locate Me</Text>
                </>
              )}
            </TouchableOpacity>
          </View>

          {/* Footer with Live Address Preview */}
          <View style={s.footer}>
            <View style={s.previewCard}>
              <View style={s.previewPin}>
                <LocationPinIcon size={16} color="#FFFFFF" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.previewLabel}>SELECTED LOCATION</Text>
                <Text style={s.previewAddress} numberOfLines={2}>
                  {resolvingAddr ? 'Fetching address…' : resolvedAddress}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              style={[s.confirmBtn, !selectedCoords && s.disabledBtn]}
              onPress={() => {
                if (selectedCoords) onSelectLocation(selectedCoords.lat, selectedCoords.lng);
              }}
              disabled={!selectedCoords}
              activeOpacity={0.88}
            >
              <Text style={s.confirmTxt}>Confirm Location</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(24,24,27,0.6)',
  },
  container: {
    flex: 1,
    backgroundColor: theme.colors.white,
    marginTop: 46,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
  },
  handleBar: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D4D4D8',
    alignSelf: 'center',
    marginTop: 10,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 12,
    backgroundColor: theme.colors.white,
    borderBottomWidth: 1,
    borderColor: theme.colors.lineLight,
  },
  title: { fontSize: 18, fontWeight: '900', color: theme.colors.ink900 },
  subtitle: { fontSize: 12, color: theme.colors.ink500, marginTop: 1, fontWeight: '500' },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: theme.colors.lineLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeTxt: { color: theme.colors.ink900, fontWeight: '900', fontSize: 14 },

  searchContainer: {
    backgroundColor: theme.colors.white,
    paddingHorizontal: 16,
    paddingVertical: 10,
    zIndex: 100,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineLight,
  },
  searchInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.brandCanvasDark,
    borderRadius: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: theme.colors.line,
    gap: 8,
    height: 44,
  },
  searchInput: { flex: 1, fontSize: 14, color: theme.colors.ink900, fontWeight: '600', paddingVertical: 0 },
  clearBtn: { padding: 4 },
  clearBtnText: { fontSize: 13, color: theme.colors.ink500, fontWeight: '800' },

  resultsDropdown: {
    position: 'absolute',
    top: 60,
    left: 16,
    right: 16,
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 14,
    elevation: 10,
    zIndex: 200,
    maxHeight: 280,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
  },
  resultsList: { maxHeight: 280 },
  searchingRow: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 10 },
  searchingText: { color: theme.colors.ink500, fontSize: 13.5, fontWeight: '600' },
  noResultText: { color: theme.colors.ink500, fontSize: 13.5 },
  resultItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderColor: theme.colors.lineLight,
    gap: 12,
  },
  resultPinBadge: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: theme.colors.brandPrimarySoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  resultTextWrap: { flex: 1 },
  resultTitle: { fontSize: 14, fontWeight: '800', color: theme.colors.ink900 },
  resultSub: { fontSize: 11.5, color: theme.colors.ink500, marginTop: 2 },

  mapContainer: { flex: 1, backgroundColor: '#E4E4E7', position: 'relative' },
  loader: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    transform: [{ translateX: -18 }, { translateY: -18 }],
    zIndex: 1,
  },
  webview: { flex: 1, backgroundColor: 'transparent' },
  recenterBtn: {
    position: 'absolute',
    bottom: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: theme.colors.white,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.colors.line,
    ...theme.shadow.card,
  },
  recenterText: { color: theme.colors.ink900, fontSize: 12, fontWeight: '800' },

  footer: {
    padding: 16,
    paddingBottom: 26,
    backgroundColor: theme.colors.white,
    borderTopWidth: 1,
    borderColor: theme.colors.lineLight,
    gap: 12,
  },
  previewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: theme.colors.brandCanvasDark,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
  },
  previewPin: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: theme.colors.dark,
    justifyContent: 'center',
    alignItems: 'center',
  },
  previewLabel: { fontSize: 9.5, fontWeight: '800', color: theme.colors.brandPrimary, letterSpacing: 0.6 },
  previewAddress: { fontSize: 13, fontWeight: '700', color: theme.colors.ink900, marginTop: 2, lineHeight: 17 },

  confirmBtn: {
    backgroundColor: theme.colors.brandPrimary,
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: 'center',
    ...theme.shadow.heavy,
  },
  disabledBtn: { backgroundColor: '#FDA4AF', shadowOpacity: 0, elevation: 0 },
  confirmTxt: { color: '#FFF', fontWeight: '900', fontSize: 15.5 },
});
