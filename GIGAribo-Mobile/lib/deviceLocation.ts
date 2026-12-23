import * as Location from 'expo-location';
import { Platform } from 'react-native';
import { matchBarangay, nearest } from './addresses';

export async function locate() {
  const web = Platform.OS === 'web';
  if (!web && !(await Location.requestForegroundPermissionsAsync()).granted) throw new Error('Permission denied');
  const { coords } = web
    ? await new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 12000 }),
      )
    : await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  if (coords.accuracy && coords.accuracy > 5000) throw new Error('Position uncertain');
  const { latitude, longitude } = coords;
  const [native] = web ? [] : await Location.reverseGeocodeAsync({ latitude, longitude }).catch(() => []);
  if (native?.isoCountryCode && native.isoCountryCode !== 'PH') throw new Error('Outside PH');
  const place = nearest(latitude, longitude, native?.city || undefined) ?? nearest(latitude, longitude);
  if (!place) throw new Error('No nearby city');
  return {
    place,
    barangay: matchBarangay(place, native?.district || ''),
    house: [native?.streetNumber, native?.street].filter(Boolean).join(' '),
  };
}
