import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { launchImageLibrary, type Asset } from 'react-native-image-picker';
import ReactNativeBlobUtil from 'react-native-blob-util';
import { appConfig } from '../../config/appConfig';
import { useToast } from '../../context/ToastContext';
import { PressableScale } from '../../components/PressableScale';
import { getCurrentPosition, requestLocationPermission } from '../../services/locationService';
import { MapAddressPickerModal } from './MapAddressPickerModal';

type Props = {
  idToken: string;
  onBack: () => void;
};

type AppType = 'restaurant' | 'delivery' | null;

type PickedFile = { uri: string; fileName: string; type: string };

export default function ApplicationFormScreen({ idToken, onBack }: Props) {
  const { showToast } = useToast();
  const [appType, setAppType] = useState<AppType>(null);
  const [submitting, setSubmitting] = useState(false);
  const [existingApps, setExistingApps] = useState<any[]>([]);
  const [loadingApps, setLoadingApps] = useState(true);

  // Restaurant Form State
  const [rName, setRName] = useState('');
  const [rEmail, setREmail] = useState('');
  const [rPhone, setRPhone] = useState('');
  const [rType, setRType] = useState<'RESTAURANT' | 'CLOUD_KITCHEN'>('RESTAURANT');
  const [rCuisine, setRCuisine] = useState('');
  const [rStreet, setRStreet] = useState('');
  const [rCity, setRCity] = useState('');
  const [rState, setRState] = useState('');
  const [rZip, setRZip] = useState('');
  const [rDesc, setRDesc] = useState('');
  const [rFssai, setRFssai] = useState('');
  const [rFssaiCert, setRFssaiCert] = useState<PickedFile | null>(null);
  const [rGstin, setRGstin] = useState('');
  const [rGstCert, setRGstCert] = useState<PickedFile | null>(null);
  const [rLat, setRLat] = useState<number | null>(null);
  const [rLng, setRLng] = useState<number | null>(null);
  const [fetchingLocation, setFetchingLocation] = useState(false);
  const [showMapPicker, setShowMapPicker] = useState(false);

  // Delivery Form State
  const [dVehicle, setDVehicle] = useState<'BIKE' | 'BICYCLE' | 'CAR' | 'SCOOTER'>('BIKE');
  const [dVehicleNum, setDVehicleNum] = useState('');
  const [dLicense, setDLicense] = useState('');
  const [dAadhaar, setDAadhaar] = useState('');
  const [dPhoto, setDPhoto] = useState<PickedFile | null>(null);
  const [dAadhaarFront, setDAadhaarFront] = useState<PickedFile | null>(null);
  const [dAadhaarBack, setDAadhaarBack] = useState<PickedFile | null>(null);
  const [dLicenseDoc, setDLicenseDoc] = useState<PickedFile | null>(null);

  useEffect(() => {
    fetchExistingApps();
  }, []);

  useEffect(() => {
    if (appType === 'restaurant' && rLat === null) {
      fetchMyLocation(true);
    }
  }, [appType]);

  const fetchExistingApps = async () => {
    try {
      const res = await fetch(`${appConfig.apiBaseUrl}/api/applications/mine`, {
        headers: { Authorization: `Bearer ${idToken}` }
      });
      const json = await res.json();
      if (json.success) setExistingApps(json.applications);
    } catch (err) {
      console.warn('Failed to fetch applications', err);
    } finally {
      setLoadingApps(false);
    }
  };

  const pickImage = async (): Promise<PickedFile | null> => {
    try {
      const result = await launchImageLibrary({
        mediaType: 'photo',
        quality: 0.7,
        maxWidth: 1200,
        maxHeight: 1200,
      });
      if (result.didCancel || !result.assets?.length) return null;
      const asset = result.assets[0];
      if (!asset.uri) return null;
      return {
        uri: asset.uri,
        fileName: asset.fileName || `img_${Date.now()}.jpg`,
        type: asset.type || 'image/jpeg',
      };
    } catch {
      return null;
    }
  };

  const handlePickPhoto = async (setter: (f: PickedFile | null) => void) => {
    const file = await pickImage();
    if (file) setter(file);
  };

  const fetchMyLocation = async (silent = false) => {
    try {
      setFetchingLocation(true);
      const granted = await requestLocationPermission();
      if (!granted) {
        if (!silent) {
          showToast({ type: 'error', title: 'Permission Denied', body: 'Location permission is required to detect restaurant coordinates' });
        }
        return;
      }
      const coords = await getCurrentPosition();
      setRLat(coords.latitude);
      setRLng(coords.longitude);

      // Best-effort reverse geocoding to prefill address fields
      try {
        const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${coords.latitude}&lon=${coords.longitude}&zoom=18&addressdetails=1&accept-language=en`;
        const res = await fetch(url, { headers: { 'User-Agent': 'TownPulseApp/1.0' } });
        const data = await res.json();
        if (data?.address) {
          const a = data.address;
          const streetVal = [a.road, a.suburb, a.neighbourhood].filter(Boolean).join(', ');
          if (streetVal && !rStreet) setRStreet(streetVal);
          const cityVal = a.city || a.town || a.village || a.county || '';
          if (cityVal && !rCity) setRCity(cityVal);
          if (a.state && !rState) setRState(a.state);
          if (a.postcode && !rZip) setRZip(a.postcode.replace(/\D/g, '').slice(0, 6));
        }
      } catch {}

      if (!silent) {
        showToast({ type: 'success', title: 'Location Detected', body: `${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}` });
      }
    } catch (err: any) {
      if (!silent) {
        showToast({ type: 'error', title: 'Location Error', body: err.message || 'Could not fetch location' });
      }
    } finally {
      setFetchingLocation(false);
    }
  };

  const handleSubmit = async () => {
    if (appType === 'restaurant') {
      if (!rName || !rEmail || !rPhone || !rCuisine || !rStreet || !rCity || !rZip) {
        showToast({ type: 'error', title: 'Error', body: 'Please fill all required fields' });
        return;
      }
      if (!rFssai || rFssai.length !== 14) {
        showToast({ type: 'error', title: 'Error', body: 'FSSAI number must be exactly 14 digits' });
        return;
      }
      if (!rFssaiCert) {
        showToast({ type: 'error', title: 'Error', body: 'Please upload FSSAI certificate' });
        return;
      }
      if (rLat === null || rLng === null) {
        showToast({ type: 'error', title: 'Error', body: 'Please fetch your restaurant location' });
        return;
      }
    } else if (appType === 'delivery') {
      if (!dVehicleNum || !dLicense || !dAadhaar) {
        showToast({ type: 'error', title: 'Error', body: 'Please fill all required fields' });
        return;
      }
      if (dAadhaar.length !== 12) {
        showToast({ type: 'error', title: 'Error', body: 'Aadhaar number must be exactly 12 digits' });
        return;
      }
      if (!dPhoto) {
        showToast({ type: 'error', title: 'Error', body: 'Please upload your photo' });
        return;
      }
      if (!dAadhaarFront) {
        showToast({ type: 'error', title: 'Error', body: 'Please upload Aadhaar card front' });
        return;
      }
      if (!dLicenseDoc) {
        showToast({ type: 'error', title: 'Error', body: 'Please upload driving license photo' });
        return;
      }
    }

    try {
      setSubmitting(true);

      if (appType === 'delivery') {
        // Multipart upload for delivery application
        const parts: any[] = [
          { name: 'vehicleType', data: dVehicle },
          { name: 'vehicleNumber', data: dVehicleNum.trim().toUpperCase() },
          { name: 'licenseNumber', data: dLicense.trim().toUpperCase() },
          { name: 'aadhaarNumber', data: dAadhaar.trim() },
        ];

        if (dPhoto) {
          parts.push({
            name: 'photo',
            filename: dPhoto.fileName,
            type: dPhoto.type,
            data: ReactNativeBlobUtil.wrap(dPhoto.uri.replace('file://', '')),
          });
        }
        if (dAadhaarFront) {
          parts.push({
            name: 'aadhaarFront',
            filename: dAadhaarFront.fileName,
            type: dAadhaarFront.type,
            data: ReactNativeBlobUtil.wrap(dAadhaarFront.uri.replace('file://', '')),
          });
        }
        if (dAadhaarBack) {
          parts.push({
            name: 'aadhaarBack',
            filename: dAadhaarBack.fileName,
            type: dAadhaarBack.type,
            data: ReactNativeBlobUtil.wrap(dAadhaarBack.uri.replace('file://', '')),
          });
        }
        if (dLicenseDoc) {
          parts.push({
            name: 'licenseDocument',
            filename: dLicenseDoc.fileName,
            type: dLicenseDoc.type,
            data: ReactNativeBlobUtil.wrap(dLicenseDoc.uri.replace('file://', '')),
          });
        }

        const response = await ReactNativeBlobUtil.fetch(
          'POST',
          `${appConfig.apiBaseUrl}/api/applications/delivery`,
          {
            Authorization: `Bearer ${idToken}`,
            'Content-Type': 'multipart/form-data',
          },
          parts,
        );

        const status = response.respInfo.status;
        const json = JSON.parse(response.data);
        if (status < 200 || status >= 300) throw new Error(json.message || `Submit failed (${status})`);

        showToast({ type: 'success', title: 'Success', body: json.message });
      } else if (appType === 'restaurant') {
        // Multipart upload for restaurant application
        const parts: any[] = [
          { name: 'name', data: rName.trim() },
          { name: 'email', data: rEmail.trim() },
          { name: 'phone', data: rPhone.trim() },
          { name: 'restaurantType', data: rType },
          { name: 'cuisine', data: JSON.stringify(rCuisine.split(',').map(s => s.trim()).filter(Boolean)) },
          { name: 'address', data: JSON.stringify({
            line1: rStreet.trim(),
            city: rCity.trim(),
            pincode: rZip.trim(),
            coordinates: { lat: rLat, lng: rLng },
          })},
          { name: 'fssaiNumber', data: rFssai.trim() },
        ];
        if (rDesc) parts.push({ name: 'description', data: rDesc.trim() });
        if (rGstin) parts.push({ name: 'gstin', data: rGstin.trim().toUpperCase() });

        if (rFssaiCert) {
          parts.push({
            name: 'fssaiCertificate',
            filename: rFssaiCert.fileName,
            type: rFssaiCert.type,
            data: ReactNativeBlobUtil.wrap(rFssaiCert.uri.replace('file://', '')),
          });
        }
        if (rGstCert) {
          parts.push({
            name: 'gstCertificate',
            filename: rGstCert.fileName,
            type: rGstCert.type,
            data: ReactNativeBlobUtil.wrap(rGstCert.uri.replace('file://', '')),
          });
        }

        const response = await ReactNativeBlobUtil.fetch(
          'POST',
          `${appConfig.apiBaseUrl}/api/applications/restaurant`,
          {
            Authorization: `Bearer ${idToken}`,
            'Content-Type': 'multipart/form-data',
          },
          parts,
        );

        const status = response.respInfo.status;
        const json = JSON.parse(response.data);
        if (status < 200 || status >= 300) throw new Error(json.message || `Submit failed (${status})`);

        showToast({ type: 'success', title: 'Success', body: json.message });
      }

      setAppType(null);
      fetchExistingApps();
    } catch (err: any) {
      showToast({ type: 'error', title: 'Error', body: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const renderStatusBadge = (status: string) => {
    let color = '#F59E0B'; // Pending
    if (status === 'approved') color = '#10B981';
    if (status === 'rejected') color = '#EF4444';
    
    return (
      <View style={[st.badge, { backgroundColor: color }]}>
        <Text style={st.badgeText}>{status.toUpperCase()}</Text>
      </View>
    );
  };

  const renderUploadBtn = (label: string, file: PickedFile | null, onPress: () => void, required = true) => (
    <View style={st.uploadRow}>
      <TouchableOpacity style={st.uploadBtn} onPress={onPress} activeOpacity={0.7}>
        <Text style={st.uploadBtnText}>{file ? '✅ ' + (file.fileName.length > 20 ? file.fileName.slice(0, 20) + '…' : file.fileName) : `📷 ${label}`}{required ? ' *' : ''}</Text>
      </TouchableOpacity>
      {file && (
        <Image source={{ uri: file.uri }} style={st.uploadPreview} />
      )}
    </View>
  );

  if (appType === null) {
    return (
      <ScrollView style={st.root} contentContainerStyle={st.content}>
        <View style={st.header}>
          <TouchableOpacity onPress={onBack} style={st.backBtn}>
            <Text style={st.backIcon}>←</Text>
          </TouchableOpacity>
          <Text style={st.headerTitle}>Partner with Us</Text>
          <View style={{ width: 40 }} />
        </View>

        <TouchableOpacity style={st.optionCard} onPress={() => setAppType('restaurant')} activeOpacity={0.8}>
          <Text style={st.optionEmoji}>🍽️</Text>
          <Text style={st.optionTitle}>Open a Restaurant</Text>
          <Text style={st.optionDesc}>Sell your food to thousands of customers in your city.</Text>
        </TouchableOpacity>

        <TouchableOpacity style={st.optionCard} onPress={() => setAppType('delivery')} activeOpacity={0.8}>
          <Text style={st.optionEmoji}>🛵</Text>
          <Text style={st.optionTitle}>Become a Delivery Partner</Text>
          <Text style={st.optionDesc}>Earn money by delivering food on your own schedule.</Text>
        </TouchableOpacity>

        {loadingApps ? (
          <ActivityIndicator color="#F5C116" style={{ marginTop: 40 }} />
        ) : existingApps.length > 0 ? (
          <View style={st.existingSection}>
            <Text style={st.sectionTitle}>Your Applications</Text>
            {existingApps.map((app) => (
              <View key={app._id} style={st.appCard}>
                <View style={st.appHeader}>
                  <Text style={st.appType}>{app.type === 'restaurant' ? '🍽️ Restaurant' : '🛵 Delivery Partner'}</Text>
                  {renderStatusBadge(app.status)}
                </View>
                <Text style={st.appDate}>Applied on {new Date(app.createdAt).toLocaleDateString()}</Text>
                {app.adminNote ? (
                  <View style={st.noteBox}>
                    <Text style={st.noteText}><Text style={{ fontWeight: 'bold' }}>Note:</Text> {app.adminNote}</Text>
                  </View>
                ) : null}
                {app.status === 'approved' && (
                  <Text style={st.successMsg}>✓ Approved. Your role will update on next sign-in.</Text>
                )}
              </View>
            ))}
          </View>
        ) : null}
      </ScrollView>
    );
  }

  return (
    <ScrollView style={st.root} contentContainerStyle={st.content}>
      <View style={st.header}>
        <TouchableOpacity onPress={() => setAppType(null)} style={st.backBtn}>
          <Text style={st.backIcon}>←</Text>
        </TouchableOpacity>
        <Text style={st.headerTitle}>{appType === 'restaurant' ? 'Restaurant Application' : 'Delivery Application'}</Text>
        <View style={{ width: 40 }} />
      </View>

      <View style={st.formCard}>
        {appType === 'restaurant' && (
          <View style={st.formGroup}>
            <Text style={st.label}>Restaurant Name *</Text>
            <TextInput style={st.input} value={rName} onChangeText={setRName} placeholder="TownPulse Cafe" />

            <Text style={st.label}>Business Email *</Text>
            <TextInput style={st.input} value={rEmail} onChangeText={setREmail} keyboardType="email-address" autoCapitalize="none" />

            <Text style={st.label}>Business Phone *</Text>
            <TextInput style={st.input} value={rPhone} onChangeText={setRPhone} keyboardType="phone-pad" />

            <Text style={st.label}>Restaurant Type *</Text>
            <View style={st.row}>
              <TouchableOpacity style={[st.radio, rType === 'RESTAURANT' && st.radioActive]} onPress={() => setRType('RESTAURANT')}>
                <Text style={[st.radioText, rType === 'RESTAURANT' && st.radioTextActive]}>Restaurant</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[st.radio, rType === 'CLOUD_KITCHEN' && st.radioActive]} onPress={() => setRType('CLOUD_KITCHEN')}>
                <Text style={[st.radioText, rType === 'CLOUD_KITCHEN' && st.radioTextActive]}>Cloud Kitchen</Text>
              </TouchableOpacity>
            </View>

            <Text style={st.label}>Cuisines (comma separated) *</Text>
            <TextInput style={st.input} value={rCuisine} onChangeText={setRCuisine} placeholder="Indian, Chinese, Fast Food" />

            <Text style={st.sectionSub}>Location Details</Text>
            <Text style={st.label}>Street Address *</Text>
            <TextInput style={st.input} value={rStreet} onChangeText={setRStreet} />
            <Text style={st.label}>City *</Text>
            <TextInput style={st.input} value={rCity} onChangeText={setRCity} />
            <View style={st.row}>
              <View style={{ flex: 1 }}>
                <Text style={st.label}>State</Text>
                <TextInput style={st.input} value={rState} onChangeText={setRState} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={st.label}>Pincode *</Text>
                <TextInput style={st.input} value={rZip} onChangeText={setRZip} keyboardType="number-pad" maxLength={6} />
              </View>
            </View>

            <Text style={st.label}>Restaurant GPS Location *</Text>
            {rLat !== null && rLng !== null ? (
              <View style={st.coordsBanner}>
                <Text style={st.coordsBannerText}>
                  ✅ Coordinates: {rLat.toFixed(5)}, {rLng.toFixed(5)}
                </Text>
              </View>
            ) : null}
            <View style={st.row}>
              <TouchableOpacity
                style={[st.locationBtn, { flex: 1 }]}
                onPress={() => fetchMyLocation(false)}
                disabled={fetchingLocation}
                activeOpacity={0.7}
              >
                {fetchingLocation ? (
                  <ActivityIndicator color="#FFF" size="small" />
                ) : (
                  <Text style={st.locationBtnText}>📍 Auto-Detect GPS</Text>
                )}
              </TouchableOpacity>
              <TouchableOpacity
                style={[st.locationBtn, { flex: 1, backgroundColor: '#374151' }]}
                onPress={() => setShowMapPicker(true)}
                activeOpacity={0.7}
              >
                <Text style={st.locationBtnText}>🗺️ Pick on Map</Text>
              </TouchableOpacity>
            </View>

            <Text style={st.sectionSub}>Compliance Documents</Text>
            <Text style={st.label}>FSSAI License Number (14 digits) *</Text>
            <TextInput style={st.input} value={rFssai} onChangeText={setRFssai} keyboardType="number-pad" maxLength={14} placeholder="12345678901234" />

            {renderUploadBtn('Upload FSSAI Certificate', rFssaiCert, () => handlePickPhoto(setRFssaiCert))}

            <Text style={st.label}>GSTIN (optional)</Text>
            <TextInput style={st.input} value={rGstin} onChangeText={setRGstin} autoCapitalize="characters" placeholder="22AAAAA0000A1Z5" maxLength={15} />

            {rGstin.length > 0 && renderUploadBtn('Upload GST Certificate', rGstCert, () => handlePickPhoto(setRGstCert), false)}

            <Text style={st.label}>Description</Text>
            <TextInput style={[st.input, { height: 80 }]} value={rDesc} onChangeText={setRDesc} multiline textAlignVertical="top" />
          </View>
        )}

        {appType === 'delivery' && (
          <View style={st.formGroup}>
            <Text style={st.label}>Vehicle Type *</Text>
            <View style={st.rowWrap}>
              {['BIKE', 'BICYCLE', 'CAR', 'SCOOTER'].map((vt) => (
                <TouchableOpacity key={vt} style={[st.radio, dVehicle === vt && st.radioActive]} onPress={() => setDVehicle(vt as any)}>
                  <Text style={[st.radioText, dVehicle === vt && st.radioTextActive]}>{vt}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={st.label}>Vehicle Registration Number *</Text>
            <TextInput style={st.input} value={dVehicleNum} onChangeText={setDVehicleNum} placeholder="MH 01 AB 1234" autoCapitalize="characters" />

            <Text style={st.label}>Driving License Number *</Text>
            <TextInput style={st.input} value={dLicense} onChangeText={setDLicense} autoCapitalize="characters" />

            <Text style={st.label}>Aadhaar Number (12 Digits) *</Text>
            <TextInput style={st.input} value={dAadhaar} onChangeText={setDAadhaar} keyboardType="number-pad" maxLength={12} placeholder="123456789012" />

            <Text style={st.sectionSub}>Upload Documents</Text>

            {renderUploadBtn('Your Photo (Selfie)', dPhoto, () => handlePickPhoto(setDPhoto))}
            {renderUploadBtn('Aadhaar Card Front', dAadhaarFront, () => handlePickPhoto(setDAadhaarFront))}
            {renderUploadBtn('Aadhaar Card Back', dAadhaarBack, () => handlePickPhoto(setDAadhaarBack), false)}
            {renderUploadBtn('Driving License Photo', dLicenseDoc, () => handlePickPhoto(setDLicenseDoc))}
          </View>
        )}

        <PressableScale onPress={handleSubmit} disabled={submitting} style={st.submitBtn}>
          {submitting ? <ActivityIndicator color="#FFF" /> : <Text style={st.submitBtnText}>Submit Application</Text>}
        </PressableScale>
      </View>

      <MapAddressPickerModal
        visible={showMapPicker}
        onClose={() => setShowMapPicker(false)}
        initialLat={rLat || 24.7644}
        initialLng={rLng || 85.0016}
        onSelectLocation={async (lat, lng) => {
          setRLat(lat);
          setRLng(lng);
          setShowMapPicker(false);
          try {
            const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1&accept-language=en`;
            const res = await fetch(url, { headers: { 'User-Agent': 'TownPulseApp/1.0' } });
            const data = await res.json();
            if (data?.address) {
              const a = data.address;
              const streetVal = [a.road, a.suburb, a.neighbourhood].filter(Boolean).join(', ');
              if (streetVal && !rStreet) setRStreet(streetVal);
              const cityVal = a.city || a.town || a.village || a.county || '';
              if (cityVal && !rCity) setRCity(cityVal);
              if (a.state && !rState) setRState(a.state);
              if (a.postcode && !rZip) setRZip(a.postcode.replace(/\D/g, '').slice(0, 6));
            }
          } catch {}
          showToast({ type: 'success', title: 'Location Pinned', body: `${lat.toFixed(5)}, ${lng.toFixed(5)}` });
        }}
      />
    </ScrollView>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F3F4F6' },
  content: { padding: 20, paddingTop: 50, paddingBottom: 40 },
  
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 },
  backBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#FAE08B', justifyContent: 'center', alignItems: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4, elevation: 2 },
  backIcon: { fontSize: 20, color: '#111827', fontWeight: 'bold' },
  headerTitle: { fontSize: 20, fontWeight: '800', color: '#111827' },

  optionCard: { backgroundColor: '#FAE08B', borderRadius: 16, padding: 24, marginBottom: 16, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 6, elevation: 3, alignItems: 'center' },
  optionEmoji: { fontSize: 48, marginBottom: 12 },
  optionTitle: { fontSize: 18, fontWeight: '700', color: '#111827', marginBottom: 6 },
  optionDesc: { fontSize: 14, color: '#6B7280', textAlign: 'center', lineHeight: 20 },

  existingSection: { marginTop: 32 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#111827', marginBottom: 16 },
  appCard: { backgroundColor: '#FAE08B', borderRadius: 12, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: '#E5E7EB' },
  appHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  appType: { fontSize: 16, fontWeight: '700', color: '#111827' },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  badgeText: { color: '#FFF', fontSize: 10, fontWeight: 'bold' },
  appDate: { fontSize: 13, color: '#6B7280', marginBottom: 8 },
  noteBox: { backgroundColor: '#FEF2F2', padding: 12, borderRadius: 8, marginTop: 8 },
  noteText: { fontSize: 13, color: '#D4A510' },
  successMsg: { color: '#10B981', fontSize: 13, fontWeight: '600', marginTop: 8 },

  formCard: { backgroundColor: '#FAE08B', borderRadius: 16, padding: 20, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 6, elevation: 3 },
  formGroup: { gap: 12, marginBottom: 24 },
  sectionSub: { fontSize: 16, fontWeight: '700', color: '#111827', marginTop: 12, marginBottom: 4 },
  label: { fontSize: 13, color: '#4B5563', fontWeight: '600' },
  input: { backgroundColor: '#F9FAFB', borderWidth: 1, borderColor: '#D1D5DB', borderRadius: 8, paddingHorizontal: 14, paddingVertical: 10, fontSize: 15, color: '#111827' },
  
  row: { flexDirection: 'row', gap: 12 },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  radio: { flex: 1, paddingVertical: 10, alignItems: 'center', borderWidth: 1, borderColor: '#D1D5DB', borderRadius: 8, backgroundColor: '#F9FAFB' },
  radioActive: { borderColor: '#F5C116', backgroundColor: '#FEF2F2' },
  radioText: { color: '#4B5563', fontWeight: '600', fontSize: 13 },
  radioTextActive: { color: '#F5C116' },

  submitBtn: { backgroundColor: '#F5C116', borderRadius: 8, paddingVertical: 14, alignItems: 'center' },
  submitBtnText: { color: '#FFF', fontSize: 16, fontWeight: '700' },

  uploadRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  uploadBtn: { flex: 1, backgroundColor: '#F9FAFB', borderWidth: 1, borderColor: '#D1D5DB', borderRadius: 8, paddingVertical: 12, paddingHorizontal: 14, borderStyle: 'dashed' },
  uploadBtnText: { fontSize: 13, color: '#4B5563', fontWeight: '600' },
  uploadPreview: { width: 48, height: 48, borderRadius: 8, borderWidth: 1, borderColor: '#D1D5DB' },

  locationBtn: { backgroundColor: '#111827', borderRadius: 8, paddingVertical: 12, alignItems: 'center' },
  locationBtnText: { color: '#FFF', fontSize: 14, fontWeight: '600' },

  coordsBanner: { backgroundColor: '#ECFDF5', borderWidth: 1, borderColor: '#A7F3D0', borderRadius: 8, padding: 10, alignItems: 'center' },
  coordsBannerText: { color: '#065F46', fontSize: 13, fontWeight: '700' },
});
