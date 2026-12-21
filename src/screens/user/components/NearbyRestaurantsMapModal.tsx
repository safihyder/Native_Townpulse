import React, { useMemo } from 'react';
import {
  FlatList,
  Image,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import WebView from 'react-native-webview';
import { ChevronLeftIcon, StarIcon } from '../../../components/SvgIcons';
import { theme } from '../../../theme/tokens';

type Props = {
  visible: boolean;
  restaurants: any[];
  userLat?: number;
  userLng?: number;
  getIsOpen: (r: any) => boolean;
  onClose: () => void;
  onOpenRestaurant: (restaurantId: string) => void;
};

function extractCoords(r: any): { lat: number; lng: number } | null {
  const coords = r.location?.coordinates;
  if (Array.isArray(coords) && coords.length >= 2) {
    const lng = Number(coords[0]);
    const lat = Number(coords[1]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0) {
      return { lat, lng };
    }
  }
  const lat = Number(r.lat ?? r.latitude ?? r.location?.lat);
  const lng = Number(r.lng ?? r.longitude ?? r.location?.lng);
  if (Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0) {
    return { lat, lng };
  }
  return null;
}

export function NearbyRestaurantsMapModal({
  visible,
  restaurants,
  userLat = 24.7644,
  userLng = 85.0016,
  getIsOpen,
  onClose,
  onOpenRestaurant,
}: Props) {
  const htmlContent = useMemo(() => {
    const markers = restaurants
      .map(r => {
        const c = extractCoords(r);
        if (!c) return null;
        return {
          id: r.restaurantId || r._id,
          name: r.name || 'Restaurant',
          lat: c.lat,
          lng: c.lng,
          isOpen: getIsOpen(r),
        };
      })
      .filter(Boolean);

    const payload = JSON.stringify({
      userLat,
      userLng,
      markers,
    });

    return `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  html,body,#map{width:100%;height:100%;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;}
  .rest-pin{background:#E11D48;color:#fff;font-size:11px;font-weight:800;padding:4px 8px;border-radius:999px;border:2px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.25);white-space:nowrap;}
  .rest-pin.closed{background:#18181B;opacity:0.8;}
  .user-dot{width:14px;height:14px;border-radius:50%;background:#18181B;border:3px solid #fff;box-shadow:0 0 0 4px rgba(225,29,72,0.25);}
</style>
</head>
<body>
<div id="map"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
  const data = ${payload};
  const map = L.map('map', { zoomControl: false }).setView([data.userLat, data.userLng], 14);
  L.tileLayer('https://mt{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}&hl=en', {
    subdomains: ['0','1','2','3'],
    maxZoom: 19
  }).addTo(map);

  L.marker([data.userLat, data.userLng], {
    icon: L.divIcon({ className: '', html: '<div class="user-dot"></div>', iconSize: [14, 14], iconAnchor: [7, 7] })
  }).addTo(map);

  const bounds = [[data.userLat, data.userLng]];
  data.markers.forEach(m => {
    bounds.push([m.lat, m.lng]);
    const marker = L.marker([m.lat, m.lng], {
      icon: L.divIcon({
        className: '',
        html: '<div class="rest-pin ' + (m.isOpen ? '' : 'closed') + '">' + m.name.replace(/</g, '&lt;') + '</div>',
        iconAnchor: [40, 14]
      })
    }).addTo(map);
    marker.on('click', () => {
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'select', id: m.id }));
      }
    });
  });
  if (bounds.length > 1) {
    map.fitBounds(bounds, { padding: [48, 48], maxZoom: 15 });
  }
</script>
</body>
</html>`;
  }, [restaurants, userLat, userLng, getIsOpen]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={s.root}>
        <View style={s.header}>
          <TouchableOpacity style={s.backBtn} onPress={onClose} activeOpacity={0.8}>
            <ChevronLeftIcon size={20} color={theme.colors.ink900} />
          </TouchableOpacity>
          <Text style={s.headerTitle}>Nearby Restaurants Map</Text>
          <View style={s.countPill}>
            <Text style={s.countText}>{restaurants.length}</Text>
          </View>
        </View>

        <View style={s.mapWrap}>
          <WebView
            source={{ html: htmlContent }}
            style={s.webview}
            originWhitelist={['*']}
            onMessage={event => {
              try {
                const msg = JSON.parse(event.nativeEvent.data);
                if (msg?.type === 'select' && msg.id) {
                  onClose();
                  onOpenRestaurant(msg.id);
                }
              } catch {
                /* ignore */
              }
            }}
          />

          <View style={s.bottomStrip}>
            <FlatList
              data={restaurants.slice(0, 12)}
              keyExtractor={(r, idx) => `map-card-${r.restaurantId || r._id || idx}`}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}
              renderItem={({ item: r }) => {
                const rId = r.restaurantId || r._id;
                const img = r.logo || (Array.isArray(r.banner) ? r.banner[0] : r.banner);
                const isOpen = getIsOpen(r);
                return (
                  <TouchableOpacity
                    style={s.card}
                    activeOpacity={0.9}
                    onPress={() => {
                      onClose();
                      if (rId) onOpenRestaurant(rId);
                    }}
                  >
                    {img ? (
                      <Image source={{ uri: img }} style={s.cardImg} resizeMode="cover" />
                    ) : (
                      <View style={[s.cardImg, s.cardImgFallback]}>
                        <Text style={s.cardImgLetter}>{(r.name || 'R')[0]}</Text>
                      </View>
                    )}
                    <View style={s.cardBody}>
                      <Text style={s.cardTitle} numberOfLines={1}>
                        {r.name}
                      </Text>
                      <View style={s.cardMeta}>
                        {r.rating != null && Number(r.rating) > 0 && (
                          <View style={s.ratingRow}>
                            <StarIcon size={11} color={theme.colors.brandPrimary} />
                            <Text style={s.ratingTxt}>{Number(r.rating).toFixed(1)}</Text>
                          </View>
                        )}
                        <Text style={[s.statusTxt, { color: isOpen ? theme.colors.success : theme.colors.brandPrimary }]}>
                          {isOpen ? 'Open' : 'Closed'}
                        </Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                );
              }}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: theme.colors.brandCanvasDark,
  },
  header: {
    backgroundColor: theme.colors.brandCard,
    paddingTop: 48,
    paddingBottom: 12,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineLight,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: theme.colors.lineLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '900',
    color: theme.colors.ink900,
  },
  countPill: {
    minWidth: 34,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    alignItems: 'center',
  },
  countText: {
    fontSize: 12,
    fontWeight: '800',
    color: theme.colors.brandPrimary,
  },
  mapWrap: {
    flex: 1,
    position: 'relative',
  },
  webview: {
    flex: 1,
  },
  bottomStrip: {
    position: 'absolute',
    bottom: 24,
    left: 0,
    right: 0,
  },
  card: {
    width: 220,
    backgroundColor: theme.colors.brandCard,
    borderRadius: 16,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  cardImg: {
    width: 52,
    height: 52,
    borderRadius: 12,
  },
  cardImgFallback: {
    backgroundColor: theme.colors.dark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardImgLetter: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
  },
  cardBody: {
    flex: 1,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: theme.colors.ink900,
  },
  cardMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  ratingTxt: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.colors.ink700,
  },
  statusTxt: {
    fontSize: 11,
    fontWeight: '800',
  },
});
