import * as Location from 'expo-location';
import type { NearLocation } from '@gatherup/api-client';

export interface UserLocation extends NearLocation {
  /** The city and state saved in the user's profile, or device GPS */
  source: 'profile' | 'device';
}

/** "Seattle, WA", or just the city when no state was saved */
export function profilePlace(city?: string | null, state?: string | null) {
  return [city?.trim(), state?.trim()].filter(Boolean).join(', ');
}

/**
 * Coordinates for an address or city, or null when it can't be found (or, on
 * Android, when the user hasn't allowed location access).
 */
export async function geocodePlace(
  place: string
): Promise<NearLocation | null> {
  try {
    const [match] = await Location.geocodeAsync(place);
    return match ? { lat: match.latitude, lng: match.longitude } : null;
  } catch (e) {
    console.warn('Could not geocode', e);
    return null;
  }
}

/**
 * Where to sort results from: the user's profile city and state geocoded on
 * the device, otherwise the device location if the user allows it. Null when
 * neither is available, in which case results stay sorted by date.
 */
export async function getUserLocation(
  city?: string | null,
  state?: string | null
): Promise<UserLocation | null> {
  if (city?.trim()) {
    const match = await geocodePlace(profilePlace(city, state));
    if (match) return { ...match, source: 'profile' };
  }

  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return null;
    const position =
      (await Location.getLastKnownPositionAsync()) ??
      (await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      }));
    return {
      lat: position.coords.latitude,
      lng: position.coords.longitude,
      source: 'device',
    };
  } catch (e) {
    console.warn('Device location unavailable', e);
    return null;
  }
}
