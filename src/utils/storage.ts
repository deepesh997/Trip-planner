import type { TripItinerary } from "../types/itinerary";

const STORAGE_KEY = "tripsketch_recent_itineraries_v1";
const MAX_SAVED_TRIPS = 10;

export function loadSavedTrips(): TripItinerary[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is TripItinerary =>
        Boolean(
          item &&
            typeof item === "object" &&
            typeof item.id === "string" &&
            typeof item.destination === "string" &&
            Array.isArray(item.days)
        )
    );
  } catch {
    return [];
  }
}

export function saveTripToHistory(
  trip: TripItinerary,
  existing: TripItinerary[]
): TripItinerary[] {
  const deduped = existing.filter((item) => item.id !== trip.id);
  const next = [trip, ...deduped].slice(0, MAX_SAVED_TRIPS);
  persistTrips(next);
  return next;
}

export function removeTripFromHistory(
  tripId: string,
  existing: TripItinerary[]
): TripItinerary[] {
  const next = existing.filter((item) => item.id !== tripId);
  persistTrips(next);
  return next;
}

function persistTrips(trips: TripItinerary[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trips));
  } catch {
    // Ignore storage quota errors gracefully
  }
}
