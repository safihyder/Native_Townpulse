/**
 * ApplicationFormScreen.tsx — Modern 3-step Light Red & Light Black partner onboarding
 * Aligned with TownpulseBackend/docs/applications.md
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Image,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { errorCodes, isErrorWithCode, pick, types } from '@react-native-documents/picker';
import { launchImageLibrary } from 'react-native-image-picker';
import ReactNativeBlobUtil from 'react-native-blob-util';
import { appConfig } from '../../config/appConfig';
import { useToast } from '../../context/ToastContext';
import { PressableScale } from '../../components/PressableScale';
import { getCurrentPosition, requestLocationPermission } from '../../services/locationService';
import { MapAddressPickerModal } from './MapAddressPickerModal';
import { ChevronLeftIcon } from '../../components/SvgIcons';
import { theme } from '../../theme/tokens';

type Props = {
  idToken: string;
  userEmail?: string;
  userPhone?: string;
  onBack: () => void;
};

type AppType = 'restaurant' | 'delivery' | null;
type Step = 1 | 2 | 3;
type PickedFile = { uri: string; fileName: string; type: string };

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const FSSAI_REGEX = /^\d{14}$/;
const AADHAAR_REGEX = /^\d{12}$/;
const EMAIL_REGEX = /^\S+@\S+\.\S+$/;

const RESTAURANT_STEPS = ['Business Info', 'Location', 'Compliance'];
const DELIVERY_STEPS = ['Rider & Info', 'Vehicle', 'KYC Docs'];

function getValidEmail(raw?: string): string {
  const email = (raw || '').trim();
  if (
    !email ||
    email.endsWith('@townpulse.local') ||
    email.includes('placeholder') ||
    email.includes('example.com')
  ) {
    return '';
  }
  return email;
}

export default function ApplicationFormScreen({
  idToken,
  userEmail,
  userPhone,
  onBack,
}: Props) {
  const { showToast } = useToast();
  const [appType, setAppType] = useState<AppType>(null);
  const [step, setStep] = useState<Step>(1);
  const [submitting, setSubmitting] = useState(false);
  const [existingApps, setExistingApps] = useState<any[]>([]);
  const [loadingApps, setLoadingApps] = useState(true);

  // Restaurant Form State
  const [rName, setRName] = useState('');
  const [rEmail, setREmail] = useState(() => getValidEmail(userEmail));
  const [rPhone, setRPhone] = useState(() => (userPhone || '').trim());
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
  const [rPan, setRPan] = useState('');
  const [rBankName, setRBankName] = useState('');
  const [rBankNumber, setRBankNumber] = useState('');
  const [rBankIfsc, setRBankIfsc] = useState('');
  const [rLat, setRLat] = useState<number | null>(null);
  const [rLng, setRLng] = useState<number | null>(null);
  const [fetchingLocation, setFetchingLocation] = useState(false);
  const [showMapPicker, setShowMapPicker] = useState(false);

  // Delivery Form State
  const [dCity, setDCity] = useState('');
  const [dPhone, setDPhone] = useState('');
  const [dEmergencyName, setDEmergencyName] = useState('');
  const [dEmergencyPhone, setDEmergencyPhone] = useState('');
  const [dVehicle, setDVehicle] = useState<'BIKE' | 'BICYCLE' | 'CAR' | 'SCOOTER'>('BIKE');
  const [dVehicleNum, setDVehicleNum] = useState('');
  const [dLicense, setDLicense] = useState('');
  const [dAadhaar, setDAadhaar] = useState('');
  const [dPhoto, setDPhoto] = useState<PickedFile | null>(null);
  const [dAadhaarFront, setDAadhaarFront] = useState<PickedFile | null>(null);
  const [dAadhaarBack, setDAadhaarBack] = useState<PickedFile | null>(null);
  const [dLicenseDoc, setDLicenseDoc] = useState<PickedFile | null>(null);

  const isMotorizedDelivery = dVehicle !== 'BICYCLE';

  const hasPendingRestaurant = useMemo(
    () =>
      existingApps.some(
        a => a.type === 'restaurant' && String(a.status || '').toLowerCase() === 'pending',
      ),
    [existingApps],
  );
  const hasPendingDelivery = useMemo(
    () =>
      existingApps.some(
        a => a.type === 'delivery' && String(a.status || '').toLowerCase() === 'pending',
      ),
    [existingApps],
  );

  const cuisineTags = useMemo(
    () =>
      rCuisine
        .split(',')
        .map(s => s.trim())
        .filter(Boolean),
    [rCuisine],
  );

  useEffect(() => {
    if (appType === null) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (step > 1) {
        setStep(prev => (prev > 1 ? ((prev - 1) as Step) : 1));
      } else {
        setAppType(null);
      }
      return true;
    });
    return () => sub.remove();
  }, [appType, step]);

  useEffect(() => {
    const valid = getValidEmail(userEmail);
    if (valid && !rEmail) {
      setREmail(valid);
    }
  }, [userEmail, rEmail]);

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
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const json = await res.json();
      if (json.success) setExistingApps(json.applications || []);
    } catch (err) {
      console.warn('Failed to fetch applications', err);
    } finally {
      setLoadingApps(false);
    }
  };

  const openApplication = (type: 'restaurant' | 'delivery') => {
    if (type === 'restaurant' && hasPendingRestaurant) {
      showToast({
        type: 'info',
        title: 'Application Pending',
        body: 'You already have a pending restaurant application under review.',
      });
      return;
    }
    if (type === 'delivery' && hasPendingDelivery) {
      showToast({
        type: 'info',
        title: 'Application Pending',
        body: 'You already have a pending delivery application under review.',
      });
      return;
    }
    setStep(1);
    setAppType(type);
  };

  const pickImage = async (): Promise<PickedFile | null> => {
    if (Platform.OS === 'android') {
      try {
        const [asset] = await pick({ type: [types.images] });
        if (!asset) return null;
        const mimeType = asset.type || asset.nativeType;
        if (!mimeType?.startsWith('image/')) {
          throw new Error('Please select an image file.');
        }
        return {
          uri: asset.uri,
          fileName: asset.name || `img_${Date.now()}.jpg`,
          type: mimeType,
        };
      } catch (error) {
        if (isErrorWithCode(error) && error.code === errorCodes.OPERATION_CANCELED) {
          return null;
        }
        throw error;
      }
    }

    const result = await launchImageLibrary({
      mediaType: 'photo',
      quality: 0.7,
      maxWidth: 1200,
      maxHeight: 1200,
    });
    if (result.errorCode) {
      throw new Error(result.errorMessage || 'Could not open the photo library.');
    }
    if (result.didCancel || !result.assets?.length) return null;
    const asset = result.assets[0];
    if (!asset.uri) return null;
    return {
      uri: asset.uri,
      fileName: asset.fileName || `img_${Date.now()}.jpg`,
      type: asset.type || 'image/jpeg',
    };
  };

  const handlePickPhoto = async (setter: (f: PickedFile | null) => void) => {
    try {
      const file = await pickImage();
      if (file) setter(file);
    } catch (error) {
      showToast({
        type: 'error',
        title: 'Photo Selection Failed',
        body: error instanceof Error ? error.message : 'Could not select the photo.',
      });
    }
  };

  const applyReverseGeocode = async (lat: number, lng: number) => {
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
  };

  const fetchMyLocation = async (silent = false) => {
    try {
      setFetchingLocation(true);
      const granted = await requestLocationPermission();
      if (!granted) {
        if (!silent) {
          showToast({
            type: 'error',
            title: 'Permission Denied',
            body: 'Location permission is required to detect restaurant coordinates',
          });
        }
        return;
      }
      const coords = await getCurrentPosition();
      setRLat(coords.latitude);
      setRLng(coords.longitude);
      await applyReverseGeocode(coords.latitude, coords.longitude);

      if (!silent) {
        showToast({
          type: 'success',
          title: 'Location Detected',
          body: `${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`,
        });
      }
    } catch (err: any) {
      if (!silent) {
        showToast({
          type: 'error',
          title: 'Location Error',
          body: err.message || 'Could not fetch location',
        });
      }
    } finally {
      setFetchingLocation(false);
    }
  };

  const validateStep = (targetStep: Step): boolean => {
    if (appType === 'restaurant') {
      if (targetStep === 1) {
        if (rName.trim().length < 2) {
          showToast({ type: 'error', title: 'Invalid Name', body: 'Restaurant name must be at least 2 characters.' });
          return false;
        }
        if (!EMAIL_REGEX.test(rEmail.trim())) {
          showToast({ type: 'error', title: 'Invalid Email', body: 'Please enter a valid business email.' });
          return false;
        }
        const digits = rPhone.replace(/\D/g, '');
        if (digits.length < 10 || digits.length > 15) {
          showToast({ type: 'error', title: 'Invalid Phone', body: 'Business phone must be 10–15 digits.' });
          return false;
        }
        if (cuisineTags.length === 0) {
          showToast({ type: 'error', title: 'Cuisines Required', body: 'Enter at least one cuisine.' });
          return false;
        }
        return true;
      }
      if (targetStep === 2) {
        if (!rStreet.trim() || !rCity.trim() || !rZip.trim()) {
          showToast({ type: 'error', title: 'Address Required', body: 'Please fill street address, city, and pincode.' });
          return false;
        }
        if (rLat === null || rLng === null) {
          showToast({ type: 'error', title: 'GPS Required', body: 'Please detect or pin your restaurant coordinates.' });
          return false;
        }
        return true;
      }
      if (targetStep === 3) {
        if (!FSSAI_REGEX.test(rFssai.trim())) {
          showToast({ type: 'error', title: 'Invalid FSSAI', body: 'FSSAI number must be exactly 14 digits.' });
          return false;
        }
        if (!rFssaiCert) {
          showToast({ type: 'error', title: 'Certificate Required', body: 'Please upload your FSSAI certificate.' });
          return false;
        }
        if (rGstin.trim() && rGstin.trim().length !== 15) {
          showToast({ type: 'error', title: 'Invalid GSTIN', body: 'GSTIN must be 15 characters.' });
          return false;
        }
        if (rPan.trim() && !PAN_REGEX.test(rPan.trim().toUpperCase())) {
          showToast({ type: 'error', title: 'Invalid PAN', body: 'PAN must match 10-char format (e.g. ABCDE1234F).' });
          return false;
        }
        const anyBank = rBankName.trim() || rBankNumber.trim() || rBankIfsc.trim();
        if (anyBank && (!rBankName.trim() || !rBankNumber.trim() || !rBankIfsc.trim())) {
          showToast({
            type: 'error',
            title: 'Incomplete Bank Details',
            body: 'Fill Account Name, Account Number, and IFSC, or leave all blank.',
          });
          return false;
        }
        return true;
      }
    }

    if (appType === 'delivery') {
      if (targetStep === 1) {
        if (dCity.trim() && dCity.trim().length < 2) {
          showToast({ type: 'error', title: 'Invalid City', body: 'Operating city must be at least 2 characters.' });
          return false;
        }
        if (dPhone.trim()) {
          const digits = dPhone.replace(/\D/g, '');
          if (digits.length < 10 || digits.length > 15) {
            showToast({ type: 'error', title: 'Invalid Phone', body: 'Phone number must be 10–15 digits.' });
            return false;
          }
        }
        const anyEmergency = dEmergencyName.trim() || dEmergencyPhone.trim();
        if (anyEmergency) {
          const eDigits = dEmergencyPhone.replace(/\D/g, '');
          if (!dEmergencyName.trim() || eDigits.length < 10 || eDigits.length > 15) {
            showToast({
              type: 'error',
              title: 'Invalid Emergency Contact',
              body: 'Enter both emergency contact name and a 10–15 digit phone.',
            });
            return false;
          }
        }
        return true;
      }
      if (targetStep === 2) {
        if (isMotorizedDelivery) {
          if (dVehicleNum.trim().length < 2) {
            showToast({
              type: 'error',
              title: 'Vehicle Number Required',
              body: 'Enter your vehicle registration number (min 2 characters).',
            });
            return false;
          }
          if (dLicense.trim().length < 3) {
            showToast({
              type: 'error',
              title: 'License Number Required',
              body: 'Enter your driving license number (min 3 characters).',
            });
            return false;
          }
        }
        return true;
      }
      if (targetStep === 3) {
        if (!AADHAAR_REGEX.test(dAadhaar.trim())) {
          showToast({ type: 'error', title: 'Invalid Aadhaar', body: 'Aadhaar number must be exactly 12 digits.' });
          return false;
        }
        if (!dPhoto) {
          showToast({ type: 'error', title: 'Photo Required', body: 'Please upload your selfie photo.' });
          return false;
        }
        if (!dAadhaarFront) {
          showToast({ type: 'error', title: 'Aadhaar Required', body: 'Please upload Aadhaar card front.' });
          return false;
        }
        if (isMotorizedDelivery && !dLicenseDoc) {
          showToast({ type: 'error', title: 'License Required', body: 'Please upload your driving license photo.' });
          return false;
        }
        return true;
      }
    }
    return true;
  };

  const handleNext = () => {
    if (!validateStep(step)) return;
    if (step < 3) setStep(prev => (prev + 1) as Step);
  };

  const handleBackStep = () => {
    if (step > 1) {
      setStep(prev => (prev - 1) as Step);
    } else {
      setAppType(null);
    }
  };

  const handleSubmit = async () => {
    if (!validateStep(1) || !validateStep(2) || !validateStep(3)) return;

    try {
      setSubmitting(true);

      if (appType === 'delivery') {
        const parts: any[] = [
          { name: 'vehicleType', data: dVehicle },
          { name: 'aadhaarNumber', data: dAadhaar.trim() },
        ];
        if (dCity.trim()) parts.push({ name: 'city', data: dCity.trim().toUpperCase() });
        if (dPhone.trim()) parts.push({ name: 'phone', data: dPhone.trim() });
        if (dEmergencyName.trim() && dEmergencyPhone.trim()) {
          parts.push({
            name: 'emergencyContact',
            data: JSON.stringify({
              name: dEmergencyName.trim(),
              phone: dEmergencyPhone.trim(),
            }),
          });
        }
        if (dVehicleNum.trim()) {
          parts.push({ name: 'vehicleNumber', data: dVehicleNum.trim().toUpperCase() });
        }
        if (dLicense.trim()) {
          parts.push({ name: 'licenseNumber', data: dLicense.trim().toUpperCase() });
        }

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

        showToast({ type: 'success', title: 'Application Submitted!', body: json.message });
      } else if (appType === 'restaurant') {
        const parts: any[] = [
          { name: 'name', data: rName.trim() },
          { name: 'email', data: rEmail.trim() },
          { name: 'phone', data: rPhone.trim() },
          { name: 'restaurantType', data: rType },
          { name: 'cuisine', data: JSON.stringify(cuisineTags) },
          {
            name: 'address',
            data: JSON.stringify({
              line1: rStreet.trim(),
              city: rCity.trim(),
              pincode: rZip.trim(),
              coordinates: { lat: rLat, lng: rLng },
            }),
          },
          { name: 'fssaiNumber', data: rFssai.trim() },
        ];
        if (rDesc.trim()) parts.push({ name: 'description', data: rDesc.trim() });
        if (rGstin.trim()) parts.push({ name: 'gstin', data: rGstin.trim().toUpperCase() });
        if (rPan.trim()) parts.push({ name: 'pan', data: rPan.trim().toUpperCase() });
        if (rBankName.trim() && rBankNumber.trim() && rBankIfsc.trim()) {
          parts.push({
            name: 'bankDetails',
            data: JSON.stringify({
              accountName: rBankName.trim(),
              accountNumber: rBankNumber.trim(),
              ifsc: rBankIfsc.trim().toUpperCase(),
            }),
          });
        }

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

        showToast({ type: 'success', title: 'Application Submitted!', body: json.message });
      }

      setAppType(null);
      setStep(1);
      fetchExistingApps();
    } catch (err: any) {
      showToast({ type: 'error', title: 'Submission Failed', body: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const renderStatusBadge = (status: string) => {
    const s = (status || '').toLowerCase();
    let bg = '#FEF3C7';
    let fg = '#B45309';
    if (s === 'approved') {
      bg = '#DCFCE7';
      fg = '#16A34A';
    } else if (s === 'rejected') {
      bg = theme.colors.brandPrimarySoft;
      fg = theme.colors.brandPrimary;
    }

    return (
      <View style={[st.badge, { backgroundColor: bg }]}>
        <Text style={[st.badgeText, { color: fg }]}>{status.toUpperCase()}</Text>
      </View>
    );
  };

  const renderDocTile = (
    label: string,
    file: PickedFile | null,
    onPress: () => void,
    required = true,
  ) => (
    <TouchableOpacity
      style={[st.docTile, file && st.docTileDone]}
      onPress={onPress}
      activeOpacity={0.8}
    >
      {file ? (
        <Image source={{ uri: file.uri }} style={st.docPreview} resizeMode="cover" />
      ) : (
        <View style={st.docPlusCircle}>
          <Text style={st.docPlusText}>+</Text>
        </View>
      )}
      <Text style={[st.docLabel, file && st.docLabelDone]} numberOfLines={2}>
        {label}
        {required ? ' *' : ''}
      </Text>
      <Text style={st.docSub}>{file ? 'Tap to replace' : required ? 'Required' : 'Optional'}</Text>
    </TouchableOpacity>
  );

  // ── Partner Hub ──────────────────────────────────────────────────────────────
  if (appType === null) {
    return (
      <View style={st.root}>
        <StatusBar barStyle="dark-content" backgroundColor={theme.colors.white} />

        <View style={st.header}>
          <TouchableOpacity onPress={onBack} style={st.backBtn} activeOpacity={0.75}>
            <ChevronLeftIcon size={20} color={theme.colors.ink900} />
          </TouchableOpacity>
          <Text style={st.headerTitle}>Partner Hub</Text>
          <View style={{ width: 38 }} />
        </View>

        <ScrollView contentContainerStyle={st.content} showsVerticalScrollIndicator={false}>
          <View style={st.heroCard}>
            <Text style={st.heroTag}>TOWNPULSE PARTNERS</Text>
            <Text style={st.heroTitle}>Grow with TownPulse</Text>
            <Text style={st.heroSub}>
              Onboard your kitchen or start delivering in 3 simple guided steps.
            </Text>
          </View>

          <TouchableOpacity
            style={[st.optionCard, hasPendingRestaurant && { opacity: 0.72 }]}
            onPress={() => openApplication('restaurant')}
            activeOpacity={0.85}
          >
            <View style={st.optionTop}>
              <View style={st.optionIconBox}>
                <Text style={st.optionEmoji}>🍽️</Text>
              </View>
              <View style={st.optionBody}>
                <Text style={st.optionTitle}>Open a Restaurant</Text>
                <Text style={st.optionDesc}>
                  Sell your food to thousands of customers in your city.
                </Text>
              </View>
              <View style={st.optionCtaPill}>
                <Text style={st.optionCtaText}>
                  {hasPendingRestaurant ? 'Pending' : 'Apply ›'}
                </Text>
              </View>
            </View>
            <View style={st.reqChipsRow}>
              <View style={st.reqChip}>
                <Text style={st.reqChipText}>FSSAI (14-digit)</Text>
              </View>
              <View style={st.reqChip}>
                <Text style={st.reqChipText}>GPS Location</Text>
              </View>
              <View style={st.reqChip}>
                <Text style={st.reqChipText}>PAN & Bank (Optional)</Text>
              </View>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={[st.optionCard, hasPendingDelivery && { opacity: 0.72 }]}
            onPress={() => openApplication('delivery')}
            activeOpacity={0.85}
          >
            <View style={st.optionTop}>
              <View style={[st.optionIconBox, { backgroundColor: theme.colors.dark }]}>
                <Text style={st.optionEmoji}>🛵</Text>
              </View>
              <View style={st.optionBody}>
                <Text style={st.optionTitle}>Become a Delivery Partner</Text>
                <Text style={st.optionDesc}>
                  Earn money delivering on bike, scooter, car, or bicycle.
                </Text>
              </View>
              <View style={st.optionCtaPill}>
                <Text style={st.optionCtaText}>
                  {hasPendingDelivery ? 'Pending' : 'Apply ›'}
                </Text>
              </View>
            </View>
            <View style={st.reqChipsRow}>
              <View style={st.reqChip}>
                <Text style={st.reqChipText}>Aadhaar KYC</Text>
              </View>
              <View style={st.reqChip}>
                <Text style={st.reqChipText}>Selfie</Text>
              </View>
              <View style={st.reqChip}>
                <Text style={st.reqChipText}>DL (Motorized only)</Text>
              </View>
            </View>
          </TouchableOpacity>

          {loadingApps ? (
            <ActivityIndicator color={theme.colors.brandPrimary} style={{ marginTop: 32 }} />
          ) : existingApps.length > 0 ? (
            <View style={st.existingSection}>
              <Text style={st.sectionTitle}>Your Applications</Text>
              {existingApps.map(app => (
                <View key={app._id} style={st.appCard}>
                  <View style={st.appHeader}>
                    <Text style={st.appType}>
                      {app.type === 'restaurant' ? '🍽️ Restaurant' : '🛵 Delivery Partner'}
                    </Text>
                    {renderStatusBadge(app.status)}
                  </View>
                  <Text style={st.appDate}>
                    Applied on {new Date(app.createdAt).toLocaleDateString()}
                    {app.reviewedAt
                      ? ` • Reviewed ${new Date(app.reviewedAt).toLocaleDateString()}`
                      : ''}
                  </Text>
                  {app.adminNote ? (
                    <View style={st.noteBox}>
                      <Text style={st.noteText}>
                        <Text style={{ fontWeight: '800' }}>Reviewer Note: </Text>
                        {app.adminNote}
                      </Text>
                    </View>
                  ) : null}
                  {app.status === 'approved' && (
                    <Text style={st.successMsg}>
                      ✓ Approved. Your account role is promoted on next sign-in.
                    </Text>
                  )}
                </View>
              ))}
            </View>
          ) : null}
        </ScrollView>
      </View>
    );
  }

  const stepLabels = appType === 'restaurant' ? RESTAURANT_STEPS : DELIVERY_STEPS;

  // ── 3-Step Form ──────────────────────────────────────────────────────────────
  return (
    <View style={st.root}>
      <StatusBar barStyle="dark-content" backgroundColor={theme.colors.white} />

      <View style={st.header}>
        <TouchableOpacity onPress={handleBackStep} style={st.backBtn} activeOpacity={0.75}>
          <ChevronLeftIcon size={20} color={theme.colors.ink900} />
        </TouchableOpacity>
        <View style={{ alignItems: 'center' }}>
          <Text style={st.headerTitle}>
            {appType === 'restaurant' ? 'Restaurant Onboarding' : 'Rider Onboarding'}
          </Text>
          <Text style={st.headerStepSub}>
            Step {step} of 3 • {stepLabels[step - 1]}
          </Text>
        </View>
        <View style={{ width: 38 }} />
      </View>

      {/* Step Progress Bar */}
      <View style={st.stepperWrap}>
        {stepLabels.map((lbl, idx) => {
          const num = (idx + 1) as Step;
          const active = step === num;
          const done = step > num;
          return (
            <TouchableOpacity
              key={lbl}
              style={st.stepItem}
              onPress={() => {
                if (num < step) setStep(num);
              }}
              activeOpacity={num < step ? 0.75 : 1}
            >
              <View
                style={[
                  st.stepCircle,
                  active && st.stepCircleActive,
                  done && st.stepCircleDone,
                ]}
              >
                <Text
                  style={[
                    st.stepNum,
                    (active || done) && { color: '#FFFFFF' },
                  ]}
                >
                  {done ? '✓' : num}
                </Text>
              </View>
              <Text
                style={[st.stepLabel, active && st.stepLabelActive]}
                numberOfLines={1}
              >
                {lbl}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <ScrollView
        contentContainerStyle={st.formScrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={st.formCard}>
          {/* ── RESTAURANT STEPS ─────────────────────────────────────── */}
          {appType === 'restaurant' && step === 1 && (
            <View style={st.formGroup}>
              <Text style={st.cardHeading}>Business Details</Text>

              <Text style={st.label}>Restaurant Name *</Text>
              <TextInput
                style={st.input}
                value={rName}
                onChangeText={setRName}
                placeholder="TownPulse Cafe"
                placeholderTextColor={theme.colors.ink400}
              />

              <Text style={st.label}>Business Email *</Text>
              <TextInput
                style={st.input}
                value={rEmail}
                onChangeText={setREmail}
                placeholder="contact@restaurant.com"
                placeholderTextColor={theme.colors.ink400}
                keyboardType="email-address"
                autoCapitalize="none"
              />

              <Text style={st.label}>Business Phone *</Text>
              <TextInput
                style={st.input}
                value={rPhone}
                onChangeText={setRPhone}
                placeholder="9876543210"
                placeholderTextColor={theme.colors.ink400}
                keyboardType="phone-pad"
              />

              <Text style={st.label}>Kitchen Format *</Text>
              <View style={st.row}>
                <TouchableOpacity
                  style={[st.radio, rType === 'RESTAURANT' && st.radioActive]}
                  onPress={() => setRType('RESTAURANT')}
                >
                  <Text style={[st.radioText, rType === 'RESTAURANT' && st.radioTextActive]}>
                    Restaurant
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[st.radio, rType === 'CLOUD_KITCHEN' && st.radioActive]}
                  onPress={() => setRType('CLOUD_KITCHEN')}
                >
                  <Text style={[st.radioText, rType === 'CLOUD_KITCHEN' && st.radioTextActive]}>
                    Cloud Kitchen
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={st.label}>Cuisines (comma separated) *</Text>
              <TextInput
                style={st.input}
                value={rCuisine}
                onChangeText={setRCuisine}
                placeholder="Indian, Chinese, Fast Food"
                placeholderTextColor={theme.colors.ink400}
              />
              {cuisineTags.length > 0 && (
                <View style={st.tagsPreviewRow}>
                  {cuisineTags.map((tag, i) => (
                    <View key={`${tag}-${i}`} style={st.tagChip}>
                      <Text style={st.tagChipText}>{tag}</Text>
                    </View>
                  ))}
                </View>
              )}

              <Text style={st.label}>Short Description (optional)</Text>
              <TextInput
                style={[st.input, { height: 78 }]}
                value={rDesc}
                onChangeText={setRDesc}
                placeholder="Tell customers what makes your kitchen special..."
                placeholderTextColor={theme.colors.ink400}
                multiline
                textAlignVertical="top"
              />
            </View>
          )}

          {appType === 'restaurant' && step === 2 && (
            <View style={st.formGroup}>
              <Text style={st.cardHeading}>Kitchen Address & GPS</Text>

              <Text style={st.label}>Street Address (Line 1) *</Text>
              <TextInput
                style={st.input}
                value={rStreet}
                onChangeText={setRStreet}
                placeholder="Main Market Road"
                placeholderTextColor={theme.colors.ink400}
              />

              <Text style={st.label}>City *</Text>
              <TextInput
                style={st.input}
                value={rCity}
                onChangeText={setRCity}
                placeholder="City"
                placeholderTextColor={theme.colors.ink400}
              />

              <View style={st.row}>
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={st.label}>State</Text>
                  <TextInput
                    style={st.input}
                    value={rState}
                    onChangeText={setRState}
                    placeholder="State"
                    placeholderTextColor={theme.colors.ink400}
                  />
                </View>
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={st.label}>Pincode *</Text>
                  <TextInput
                    style={st.input}
                    value={rZip}
                    onChangeText={setRZip}
                    placeholder="185101"
                    placeholderTextColor={theme.colors.ink400}
                    keyboardType="number-pad"
                    maxLength={6}
                  />
                </View>
              </View>

              <Text style={st.label}>GPS Coordinates (Required for Geofencing) *</Text>
              {rLat !== null && rLng !== null ? (
                <View style={st.coordsBanner}>
                  <Text style={st.coordsBannerText}>
                    ✓ Coordinates: {rLat.toFixed(5)}, {rLng.toFixed(5)}
                  </Text>
                </View>
              ) : null}

              <View style={st.row}>
                <TouchableOpacity
                  style={[st.locationBtn, { flex: 1 }]}
                  onPress={() => fetchMyLocation(false)}
                  disabled={fetchingLocation}
                  activeOpacity={0.8}
                >
                  {fetchingLocation ? (
                    <ActivityIndicator color="#FFF" size="small" />
                  ) : (
                    <Text style={st.locationBtnText}>Auto-Detect GPS</Text>
                  )}
                </TouchableOpacity>
                <TouchableOpacity
                  style={[st.locationBtn, st.locationBtnDark, { flex: 1 }]}
                  onPress={() => setShowMapPicker(true)}
                  activeOpacity={0.8}
                >
                  <Text style={st.locationBtnText}>Pin on Map</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {appType === 'restaurant' && step === 3 && (
            <View style={st.formGroup}>
              <Text style={st.cardHeading}>Compliance & Payouts</Text>

              <Text style={st.label}>FSSAI License Number (14 digits) *</Text>
              <TextInput
                style={st.input}
                value={rFssai}
                onChangeText={setRFssai}
                keyboardType="number-pad"
                maxLength={14}
                placeholder="12345678901234"
                placeholderTextColor={theme.colors.ink400}
              />

              <View style={st.docGrid}>
                {renderDocTile('FSSAI Certificate', rFssaiCert, () => handlePickPhoto(setRFssaiCert), true)}
                {rGstin.trim().length > 0
                  ? renderDocTile('GST Certificate', rGstCert, () => handlePickPhoto(setRGstCert), false)
                  : null}
              </View>

              <Text style={st.label}>GSTIN (optional, 15 chars)</Text>
              <TextInput
                style={st.input}
                value={rGstin}
                onChangeText={t => setRGstin(t.toUpperCase())}
                autoCapitalize="characters"
                placeholder="22AAAAA0000A1Z5"
                placeholderTextColor={theme.colors.ink400}
                maxLength={15}
              />

              <Text style={st.label}>PAN Card Number (optional — TDS 194O compliance)</Text>
              <TextInput
                style={st.input}
                value={rPan}
                onChangeText={t => setRPan(t.toUpperCase())}
                autoCapitalize="characters"
                placeholder="ABCDE1234F"
                placeholderTextColor={theme.colors.ink400}
                maxLength={10}
              />

              <Text style={st.sectionSub}>Payout Bank Details (Optional)</Text>
              <TextInput
                style={st.input}
                value={rBankName}
                onChangeText={setRBankName}
                placeholder="Account Holder Name"
                placeholderTextColor={theme.colors.ink400}
              />
              <TextInput
                style={st.input}
                value={rBankNumber}
                onChangeText={setRBankNumber}
                placeholder="Account Number"
                placeholderTextColor={theme.colors.ink400}
                keyboardType="number-pad"
              />
              <TextInput
                style={st.input}
                value={rBankIfsc}
                onChangeText={t => setRBankIfsc(t.toUpperCase())}
                placeholder="IFSC Code (e.g. HDFC0001234)"
                placeholderTextColor={theme.colors.ink400}
                autoCapitalize="characters"
                maxLength={11}
              />
            </View>
          )}

          {/* ── DELIVERY STEPS ───────────────────────────────────────── */}
          {appType === 'delivery' && step === 1 && (
            <View style={st.formGroup}>
              <Text style={st.cardHeading}>Rider & Contact Info</Text>

              <Text style={st.label}>Operating City (optional)</Text>
              <TextInput
                style={st.input}
                value={dCity}
                onChangeText={setDCity}
                placeholder="e.g. Poonch"
                placeholderTextColor={theme.colors.ink400}
              />

              <Text style={st.label}>Contact Phone (optional)</Text>
              <TextInput
                style={st.input}
                value={dPhone}
                onChangeText={setDPhone}
                placeholder="9876543210"
                placeholderTextColor={theme.colors.ink400}
                keyboardType="phone-pad"
              />

              <Text style={st.sectionSub}>Emergency Contact (Optional)</Text>
              <TextInput
                style={st.input}
                value={dEmergencyName}
                onChangeText={setDEmergencyName}
                placeholder="Emergency Contact Name"
                placeholderTextColor={theme.colors.ink400}
              />
              <TextInput
                style={st.input}
                value={dEmergencyPhone}
                onChangeText={setDEmergencyPhone}
                placeholder="Emergency Contact Phone (10–15 digits)"
                placeholderTextColor={theme.colors.ink400}
                keyboardType="phone-pad"
              />
            </View>
          )}

          {appType === 'delivery' && step === 2 && (
            <View style={st.formGroup}>
              <Text style={st.cardHeading}>Vehicle & License</Text>

              <Text style={st.label}>Select Vehicle Type *</Text>
              <View style={st.rowWrap}>
                {(['BIKE', 'SCOOTER', 'CAR', 'BICYCLE'] as const).map(vt => (
                  <TouchableOpacity
                    key={vt}
                    style={[st.radioChip, dVehicle === vt && st.radioActive]}
                    onPress={() => setDVehicle(vt)}
                  >
                    <Text style={[st.radioText, dVehicle === vt && st.radioTextActive]}>{vt}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {!isMotorizedDelivery && (
                <View style={st.infoBanner}>
                  <Text style={st.infoBannerText}>
                    Bicycle selected — vehicle registration and driving license are optional.
                  </Text>
                </View>
              )}

              <Text style={st.label}>
                Vehicle Registration Number {isMotorizedDelivery ? '*' : '(optional)'}
              </Text>
              <TextInput
                style={st.input}
                value={dVehicleNum}
                onChangeText={t => setDVehicleNum(t.toUpperCase())}
                placeholder="MH 01 AB 1234"
                placeholderTextColor={theme.colors.ink400}
                autoCapitalize="characters"
              />

              <Text style={st.label}>
                Driving License Number {isMotorizedDelivery ? '*' : '(optional)'}
              </Text>
              <TextInput
                style={st.input}
                value={dLicense}
                onChangeText={t => setDLicense(t.toUpperCase())}
                placeholder="DL1420110012345"
                placeholderTextColor={theme.colors.ink400}
                autoCapitalize="characters"
              />
            </View>
          )}

          {appType === 'delivery' && step === 3 && (
            <View style={st.formGroup}>
              <Text style={st.cardHeading}>KYC & Documents</Text>

              <Text style={st.label}>Aadhaar Number (12 Digits) *</Text>
              <TextInput
                style={st.input}
                value={dAadhaar}
                onChangeText={setDAadhaar}
                keyboardType="number-pad"
                maxLength={12}
                placeholder="123456789012"
                placeholderTextColor={theme.colors.ink400}
              />

              <Text style={st.sectionSub}>Upload Photos</Text>
              <View style={st.docGrid}>
                {renderDocTile('Your Selfie Photo', dPhoto, () => handlePickPhoto(setDPhoto), true)}
                {renderDocTile('Aadhaar Front', dAadhaarFront, () => handlePickPhoto(setDAadhaarFront), true)}
                {renderDocTile('Aadhaar Back', dAadhaarBack, () => handlePickPhoto(setDAadhaarBack), false)}
                {renderDocTile(
                  'Driving License',
                  dLicenseDoc,
                  () => handlePickPhoto(setDLicenseDoc),
                  isMotorizedDelivery,
                )}
              </View>
            </View>
          )}
        </View>
      </ScrollView>

      {/* Sticky Footer */}
      <View style={st.footer}>
        <TouchableOpacity style={st.footerBackBtn} onPress={handleBackStep} activeOpacity={0.8}>
          <Text style={st.footerBackText}>{step === 1 ? 'Cancel' : 'Back'}</Text>
        </TouchableOpacity>

        <View style={{ flex: 1 }}>
          {step < 3 ? (
            <PressableScale style={st.footerPrimaryBtn} onPress={handleNext}>
              <Text style={st.footerPrimaryText}>Continue  ›</Text>
            </PressableScale>
          ) : (
            <PressableScale
              style={[st.footerPrimaryBtn, submitting && st.submitBtnDisabled]}
              onPress={handleSubmit}
              disabled={submitting}
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={st.footerPrimaryText}>Submit Application</Text>
              )}
            </PressableScale>
          )}
        </View>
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
          await applyReverseGeocode(lat, lng);
          showToast({
            type: 'success',
            title: 'Location Pinned',
            body: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
          });
        }}
      />
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.brandCanvasDark },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 48,
    paddingHorizontal: 16,
    paddingBottom: 14,
    backgroundColor: theme.colors.white,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineLight,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: theme.colors.lineLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: { fontSize: 17, fontWeight: '900', color: theme.colors.ink900 },
  headerStepSub: { fontSize: 11.5, fontWeight: '700', color: theme.colors.brandPrimary, marginTop: 1 },

  stepperWrap: {
    flexDirection: 'row',
    backgroundColor: theme.colors.white,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineLight,
    gap: 8,
  },
  stepItem: { flex: 1, alignItems: 'center', gap: 5 },
  stepCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: theme.colors.lineLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepCircleActive: { backgroundColor: theme.colors.brandPrimary },
  stepCircleDone: { backgroundColor: theme.colors.dark },
  stepNum: { fontSize: 12, fontWeight: '900', color: theme.colors.ink500 },
  stepLabel: { fontSize: 11, fontWeight: '700', color: theme.colors.ink400 },
  stepLabelActive: { color: theme.colors.ink900, fontWeight: '800' },

  content: { padding: 16, paddingBottom: 40 },
  formScrollContent: { padding: 16, paddingBottom: 110 },

  heroCard: {
    backgroundColor: theme.colors.dark,
    borderRadius: 20,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(225,29,72,0.28)',
    ...theme.shadow.card,
  },
  heroTag: {
    fontSize: 10,
    fontWeight: '900',
    color: theme.colors.brandRedLight,
    letterSpacing: 0.8,
    marginBottom: 4,
  },
  heroTitle: { fontSize: 20, fontWeight: '900', color: '#FFFFFF', marginBottom: 4 },
  heroSub: { fontSize: 13, color: '#D4D4D8', lineHeight: 19 },

  optionCard: {
    backgroundColor: theme.colors.white,
    borderRadius: 18,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    gap: 12,
    ...theme.shadow.card,
  },
  optionTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  optionIconBox: {
    width: 50,
    height: 50,
    borderRadius: 14,
    backgroundColor: theme.colors.brandPrimarySoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  optionEmoji: { fontSize: 25 },
  optionBody: { flex: 1 },
  optionTitle: { fontSize: 15.5, fontWeight: '900', color: theme.colors.ink900, marginBottom: 2 },
  optionDesc: { fontSize: 12.5, color: theme.colors.ink500, lineHeight: 17 },
  optionCtaPill: {
    backgroundColor: theme.colors.brandPrimarySoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  optionCtaText: { fontSize: 11.5, fontWeight: '800', color: theme.colors.brandPrimary },
  reqChipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  reqChip: {
    backgroundColor: theme.colors.brandCanvasDark,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  reqChipText: { fontSize: 11, fontWeight: '700', color: theme.colors.ink500 },

  existingSection: { marginTop: 18 },
  sectionTitle: { fontSize: 16, fontWeight: '900', color: theme.colors.ink900, marginBottom: 12 },
  appCard: {
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    ...theme.shadow.card,
  },
  appHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  appType: { fontSize: 15, fontWeight: '800', color: theme.colors.ink900 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  badgeText: { fontSize: 10, fontWeight: '900' },
  appDate: { fontSize: 12, color: theme.colors.ink500, fontWeight: '600' },
  noteBox: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    padding: 10,
    borderRadius: 10,
    marginTop: 8,
  },
  noteText: { fontSize: 12.5, color: theme.colors.brandPrimaryDark },
  successMsg: { color: '#16A34A', fontSize: 12.5, fontWeight: '700', marginTop: 8 },

  formCard: {
    backgroundColor: theme.colors.white,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    ...theme.shadow.card,
  },
  cardHeading: { fontSize: 16, fontWeight: '900', color: theme.colors.ink900, marginBottom: 4 },
  formGroup: { gap: 10 },
  sectionSub: { fontSize: 14, fontWeight: '900', color: theme.colors.ink900, marginTop: 8, marginBottom: 2 },
  label: { fontSize: 12.5, color: theme.colors.ink700, fontWeight: '700' },
  input: {
    backgroundColor: theme.colors.brandCanvasDark,
    borderWidth: 1,
    borderColor: theme.colors.line,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14.5,
    fontWeight: '600',
    color: theme.colors.ink900,
  },

  tagsPreviewRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tagChip: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  tagChipText: { fontSize: 11.5, fontWeight: '800', color: theme.colors.brandPrimary },

  row: { flexDirection: 'row', gap: 10 },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  radio: {
    flex: 1,
    paddingVertical: 11,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.line,
    borderRadius: 12,
    backgroundColor: theme.colors.brandCanvasDark,
  },
  radioChip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.line,
    borderRadius: 999,
    backgroundColor: theme.colors.brandCanvasDark,
  },
  radioActive: {
    borderColor: theme.colors.brandPrimary,
    backgroundColor: theme.colors.brandPrimarySoft,
  },
  radioText: { color: theme.colors.ink500, fontWeight: '700', fontSize: 13 },
  radioTextActive: { color: theme.colors.brandPrimary, fontWeight: '800' },

  infoBanner: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    borderRadius: 12,
    padding: 10,
  },
  infoBannerText: { fontSize: 12, fontWeight: '700', color: theme.colors.brandPrimaryDark },

  docGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  docTile: {
    width: '48%',
    backgroundColor: theme.colors.brandCanvasDark,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: theme.colors.line,
    borderRadius: 14,
    padding: 12,
    alignItems: 'center',
    gap: 6,
  },
  docTileDone: {
    backgroundColor: theme.colors.brandPrimarySoft,
    borderStyle: 'solid',
    borderColor: theme.colors.brandRedBorder,
  },
  docPlusCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.colors.white,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.line,
  },
  docPlusText: { fontSize: 22, fontWeight: '800', color: theme.colors.brandPrimary },
  docPreview: { width: 52, height: 52, borderRadius: 10 },
  docLabel: { fontSize: 12.5, fontWeight: '800', color: theme.colors.ink900, textAlign: 'center' },
  docLabelDone: { color: theme.colors.brandPrimary },
  docSub: { fontSize: 10.5, fontWeight: '600', color: theme.colors.ink400 },

  locationBtn: {
    backgroundColor: theme.colors.brandPrimary,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  locationBtnDark: { backgroundColor: theme.colors.dark },
  locationBtnText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '800' },

  coordsBanner: {
    backgroundColor: '#DCFCE7',
    borderWidth: 1,
    borderColor: '#86EFAC',
    borderRadius: 10,
    padding: 10,
    alignItems: 'center',
  },
  coordsBannerText: { color: '#166534', fontSize: 12.5, fontWeight: '700' },

  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    gap: 10,
    backgroundColor: theme.colors.white,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 24,
    borderTopWidth: 1,
    borderTopColor: theme.colors.lineLight,
  },
  footerBackBtn: {
    paddingHorizontal: 22,
    paddingVertical: 15,
    borderRadius: 14,
    backgroundColor: theme.colors.lineLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  footerBackText: { fontSize: 14.5, fontWeight: '800', color: theme.colors.ink900 },
  footerPrimaryBtn: {
    width: '100%',
    backgroundColor: theme.colors.brandPrimary,
    borderRadius: 14,
    paddingHorizontal: 20,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
    ...theme.shadow.heavy,
  },
  footerPrimaryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
  submitBtnDisabled: { backgroundColor: '#FDA4AF', shadowOpacity: 0, elevation: 0 },
});
