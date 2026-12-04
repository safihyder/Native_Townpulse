import React, { useCallback, useRef, useState } from 'react';
import {
  View,
  StyleSheet,
  Modal,
  TouchableOpacity,
  Text,
  TextInput,
  FlatList,
  ActivityIndicator,
  Keyboard,
} from 'react-native';
import WebView from 'react-native-webview';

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

export function MapAddressPickerModal({ visible, onClose, onSelectLocation, initialLat = 24.7644, initialLng = 85.0016 }: Props) {
  const [loading, setLoading] = useState(true);
  const [selectedCoords, setSelectedCoords] = useState<{ lat: number; lng: number } | null>(null);
  const webviewRef = useRef<WebView>(null);

  // Search state
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  const handleSelectResult = (item: SearchResult) => {
    const lat = parseFloat(item.lat);
    const lng = parseFloat(item.lon);
    setSelectedCoords({ lat, lng });
    setShowResults(false);
    setQuery(formatDisplayName(item.display_name));
    Keyboard.dismiss();

    // Pan map to selected location
    webviewRef.current?.injectJavaScript(`
      map.setView([${lat}, ${lng}], 16);
      true;
    `);
  };

  const formatDisplayName = (name: string): string => {
    // Shorten long display names — keep first 3 parts
    const parts = name.split(', ');
    if (parts.length <= 3) return name;
    return parts.slice(0, 3).join(', ') + '…';
  };

  const getPlaceIcon = (type: string): string => {
    if (['city', 'town', 'village', 'hamlet'].includes(type)) return '🏙️';
    if (['state', 'state_district', 'county'].includes(type)) return '🗺️';
    if (['suburb', 'neighbourhood', 'quarter', 'residential'].includes(type)) return '🏘️';
    if (['railway', 'station'].includes(type)) return '🚉';
    return '📍';
  };

  const mapHtml = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
      <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
      <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
      <style>
        body { margin: 0; padding: 0; }
        #map { height: 100vh; width: 100vw; }
        .center-marker {
          position: absolute;
          top: 50%;
          left: 50%;
          transform: translate(-50%, -100%);
          z-index: 1000;
          pointer-events: none;
        }
      </style>
    </head>
    <body>
      <div id="map"></div>
      <svg class="center-marker" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#EF4444" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
        <circle cx="12" cy="10" r="3"></circle>
      </svg>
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
        
        // Initial center
        window.ReactNativeWebView.postMessage(JSON.stringify({
          event: 'onRegionChangeComplete',
          lat: ${initialLat},
          lng: ${initialLng}
        }));
      </script>
    </body>
    </html>
  `;

  return (
    <Modal visible={visible} animationType="slide" transparent={true} onRequestClose={onClose}>
      <View style={s.container}>
        {/* Header */}
        <View style={s.header}>
          <Text style={s.title}>Pick a location</Text>
          <TouchableOpacity onPress={onClose} style={s.closeBtn}>
            <Text style={s.closeTxt}>Close</Text>
          </TouchableOpacity>
        </View>

        {/* Search Bar */}
        <View style={s.searchContainer}>
          <View style={s.searchInputWrap}>
            <Text style={s.searchIcon}>🔍</Text>
            <TextInput
              style={s.searchInput}
              placeholder="Search city, area, district..."
              placeholderTextColor="#9CA3AF"
              value={query}
              onChangeText={handleQueryChange}
              onFocus={() => { if (results.length > 0) setShowResults(true); }}
              returnKeyType="search"
              onSubmitEditing={() => searchPlaces(query)}
              autoCorrect={false}
            />
            {query.length > 0 && (
              <TouchableOpacity onPress={() => { setQuery(''); setResults([]); setShowResults(false); }} style={s.clearBtn}>
                <Text style={s.clearBtnText}>✕</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Search Results Dropdown */}
          {showResults && (
            <View style={s.resultsDropdown}>
              {searching ? (
                <View style={s.searchingRow}>
                  <ActivityIndicator size="small" color="#F5A623" />
                  <Text style={s.searchingText}>Searching...</Text>
                </View>
              ) : results.length === 0 ? (
                <View style={s.searchingRow}>
                  <Text style={s.noResultText}>No results found</Text>
                </View>
              ) : (
                <FlatList
                  data={results}
                  keyExtractor={(item) => String(item.place_id)}
                  keyboardShouldPersistTaps="handled"
                  style={s.resultsList}
                  renderItem={({ item }) => (
                    <TouchableOpacity style={s.resultItem} onPress={() => handleSelectResult(item)} activeOpacity={0.7}>
                      <Text style={s.resultIcon}>{getPlaceIcon(item.type)}</Text>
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
          {loading && <ActivityIndicator size="large" color="#F5A623" style={s.loader} />}
          <WebView
            ref={webviewRef}
            source={{ html: mapHtml }}
            onLoadEnd={() => setLoading(false)}
            onMessage={(event) => {
              try {
                const data = JSON.parse(event.nativeEvent.data);
                if (data.event === 'onRegionChangeComplete') {
                  setSelectedCoords({ lat: data.lat, lng: data.lng });
                }
              } catch (e) {}
            }}
            style={s.webview}
          />
        </View>

        {/* Footer */}
        <View style={s.footer}>
          {selectedCoords && (
            <Text style={s.coordsText}>
              📍 {selectedCoords.lat.toFixed(5)}, {selectedCoords.lng.toFixed(5)}
            </Text>
          )}
          <TouchableOpacity
            style={[s.confirmBtn, !selectedCoords && s.disabledBtn]}
            onPress={() => {
              if (selectedCoords) onSelectLocation(selectedCoords.lat, selectedCoords.lng);
            }}
            disabled={!selectedCoords}
          >
            <Text style={s.confirmTxt}>Confirm Location</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFF', marginTop: 50, borderTopLeftRadius: 20, borderTopRightRadius: 20, overflow: 'hidden' },
  header: { flexDirection: 'row', justifyContent: 'space-between', padding: 16, backgroundColor: '#FFF', borderBottomWidth: 1, borderColor: '#F3F4F6' },
  title: { fontSize: 18, fontWeight: '700', color: '#1C2434' },
  closeBtn: { padding: 4 },
  closeTxt: { color: '#EF4444', fontWeight: '600' },

  // Search
  searchContainer: { backgroundColor: '#FFF', paddingHorizontal: 16, paddingVertical: 10, zIndex: 100 },
  searchInputWrap: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F3F4F6', borderRadius: 12, paddingHorizontal: 12, borderWidth: 1, borderColor: '#E5E7EB' },
  searchIcon: { fontSize: 16, marginRight: 8 },
  searchInput: { flex: 1, fontSize: 15, color: '#111827', paddingVertical: 10 },
  clearBtn: { padding: 6 },
  clearBtnText: { fontSize: 16, color: '#9CA3AF', fontWeight: '700' },

  // Results dropdown
  resultsDropdown: { position: 'absolute', top: 60, left: 16, right: 16, backgroundColor: '#FFF', borderRadius: 12, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 12, elevation: 8, zIndex: 200, maxHeight: 280, borderWidth: 1, borderColor: '#E5E7EB' },
  resultsList: { maxHeight: 280 },
  searchingRow: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 10 },
  searchingText: { color: '#6B7280', fontSize: 14 },
  noResultText: { color: '#9CA3AF', fontSize: 14 },
  resultItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 14, borderBottomWidth: 1, borderColor: '#F3F4F6' },
  resultIcon: { fontSize: 20, marginRight: 12, width: 28, textAlign: 'center' },
  resultTextWrap: { flex: 1 },
  resultTitle: { fontSize: 15, fontWeight: '600', color: '#111827' },
  resultSub: { fontSize: 12, color: '#6B7280', marginTop: 2 },

  // Map
  mapContainer: { flex: 1, backgroundColor: '#E5E7EB', position: 'relative' },
  loader: { position: 'absolute', top: '50%', left: '50%', transform: [{ translateX: -18 }, { translateY: -18 }], zIndex: 1 },
  webview: { flex: 1, backgroundColor: 'transparent' },

  // Footer
  footer: { padding: 16, paddingBottom: 28, backgroundColor: '#FFF', borderTopWidth: 1, borderColor: '#F3F4F6' },
  coordsText: { fontSize: 12, color: '#6B7280', textAlign: 'center', marginBottom: 10 },
  confirmBtn: { backgroundColor: '#F5A623', padding: 16, borderRadius: 12, alignItems: 'center' },
  disabledBtn: { backgroundColor: '#FCD34D' },
  confirmTxt: { color: '#FFF', fontWeight: '800', fontSize: 16 },
});
