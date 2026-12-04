import { useEffect } from "react";
import { MapPin, Trash2, X } from "lucide-react";
import type { TripItinerary } from "../types/itinerary";
import { formatSavedDate } from "../utils/formatters";

interface RecentTripsDrawerProps {
  isOpen: boolean;
  trips: TripItinerary[];
  activeTripId: string | null;
  onClose: () => void;
  onSelectTrip: (trip: TripItinerary) => void;
  onDeleteTrip: (tripId: string) => void;
}

export function RecentTripsDrawer({
  isOpen,
  trips,
  activeTripId,
  onClose,
  onSelectTrip,
  onDeleteTrip,
}: RecentTripsDrawerProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Recent trips"
    >
      <div
        className="fixed inset-0 bg-slate-900/30 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside className="relative z-10 w-full max-w-md bg-white h-full border-l border-slate-200 flex flex-col">
        <div className="px-6 py-5 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-slate-900">
              Recent trips
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Stored locally in your browser (up to 10 trips)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close recent trips"
            className="w-9 h-9 inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {trips.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm font-medium text-slate-800">
                No saved itineraries yet
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Generate your first itinerary and it will appear here automatically.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {trips.map((trip) => {
                const isActive = trip.id === activeTripId;
                return (
                  <li key={trip.id} className="py-3 first:pt-1">
                    <div
                      className={`group flex items-start justify-between gap-3 p-3 rounded-xl border transition-colors ${
                        isActive
                          ? "bg-blue-50/60 border-blue-200"
                          : "bg-white border-transparent hover:bg-slate-50"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectTrip(trip)}
                        className="flex-1 min-w-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-lg"
                      >
                        <div className="flex items-center gap-1.5 text-base font-semibold text-slate-900">
                          <MapPin
                            className="w-4 h-4 text-blue-700 shrink-0"
                            aria-hidden="true"
                          />
                          <span className="truncate">{trip.destination}</span>
                        </div>
                        <div className="mt-1 text-xs text-slate-500">
                          {trip.request.days}{" "}
                          {trip.request.days === 1 ? "day" : "days"} ·{" "}
                          {trip.request.budget} · {trip.request.pace} ·{" "}
                          {trip.request.travellerType}
                        </div>
                        <div className="mt-1.5 flex items-center gap-2 text-xs">
                          <span className="font-mono-tabular font-semibold text-blue-900">
                            {trip.tripTotalDisplay}
                          </span>
                          <span className="text-slate-400" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-slate-500">
                            {formatSavedDate(trip.createdAt)}
                          </span>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteTrip(trip.id)}
                        aria-label={`Remove ${trip.destination} itinerary`}
                        className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>
    </div>
  );
}
