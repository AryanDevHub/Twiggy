export interface Coordinates {
  lat: number;
  lng: number;
}

export const CITY_COORDS: Record<string, Coordinates> = {
  bengaluru: { lat: 12.9716, lng: 77.5946 },
  bangalore: { lat: 12.9716, lng: 77.5946 },
  mumbai: { lat: 19.076, lng: 72.8777 },
  delhi: { lat: 28.6139, lng: 77.209 },
  "new delhi": { lat: 28.6139, lng: 77.209 },
  hyderabad: { lat: 17.385, lng: 78.4867 },
  pune: { lat: 18.5204, lng: 73.8567 },
  chennai: { lat: 13.0827, lng: 80.2707 },
};

const CANONICAL_CITY_NAMES: Record<string, string> = {
  bengaluru: "Bengaluru",
  bangalore: "Bengaluru",
  mumbai: "Mumbai",
  delhi: "Delhi",
  "new delhi": "Delhi",
  hyderabad: "Hyderabad",
  pune: "Pune",
  chennai: "Chennai",
};

export function normalizeCityName(city: string): string {
  const key = city.trim().toLowerCase();
  return CANONICAL_CITY_NAMES[key] ?? city.trim();
}

export function getCityCenter(city: string): Coordinates {
  const key = city.trim().toLowerCase();
  return CITY_COORDS[key] ?? CITY_COORDS.bengaluru;
}

/**
 * Haversine great-circle distance in kilometers.
 */
export function haversineKm(a: Coordinates, b: Coordinates): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Estimated travel time in minutes from restaurant coords to user coords.
 * Assumes ~22 km/h average urban delivery speed + 4 min pickup/handoff buffer.
 */
export function estimateTravelMinutes(from: Coordinates, to: Coordinates): number {
  const km = haversineKm(from, to);
  return Math.max(5, Math.ceil((km / 22) * 60) + 4);
}
