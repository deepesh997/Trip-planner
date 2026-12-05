import { useCallback, useEffect, useRef, useState } from "react";
import { Header } from "./components/Header";
import { ItineraryView } from "./components/ItineraryView";
import {
  PlacePhotoLightbox,
  type LightboxPhoto,
} from "./components/PlacePhotoLightbox";
import { PlannerForm } from "./components/PlannerForm";
import { RecentTripsDrawer } from "./components/RecentTripsDrawer";
import {
  DEFAULT_TRIP_INPUT,
  type ActivityItem,
  type TripFormInput,
  type TripItinerary,
} from "./types/itinerary";
import {
  loadSavedTrips,
  removeTripFromHistory,
  saveTripToHistory,
} from "./utils/storage";

interface PlaceImageResponse {
  destinationImage?: { url: string; attribution: string } | null;
  placeImages?: Record<string, { url: string; attribution: string } | null>;
}

function makePlaceKey(dayNumber: number, section: string, index: number): string {
  return `${dayNumber}:${section}:${index}`;
}

function itineraryNeedsImages(itinerary: TripItinerary): boolean {
  if (itinerary.destinationImageUrl === undefined) return true;
  for (const day of itinerary.days) {
    for (const act of [...day.morning, ...day.afternoon, ...day.evening]) {
      if (act.imageUrl === undefined) return true;
    }
  }
  return false;
}

export default function App() {
  const [formInput, setFormInput] = useState<TripFormInput>(DEFAULT_TRIP_INPUT);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeItinerary, setActiveItinerary] = useState<TripItinerary | null>(null);
  const [imagesLoading, setImagesLoading] = useState(false);
  const [lightboxPhoto, setLightboxPhoto] = useState<LightboxPhoto | null>(null);
  const [savedTrips, setSavedTrips] = useState<TripItinerary[]>(() => loadSavedTrips());
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const imageAbortRef = useRef<AbortController | null>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      imageAbortRef.current?.abort();
    };
  }, []);

  const enrichWithPlaceImages = useCallback(async (itinerary: TripItinerary) => {
    imageAbortRef.current?.abort();
    const controller = new AbortController();
    imageAbortRef.current = controller;
    setImagesLoading(true);

    const places: Array<{ key: string; placeName: string; searchQuery?: string }> = [];
    for (const day of itinerary.days) {
      const sectionEntries: Array<[string, ActivityItem[]]> = [
        ["morning", day.morning],
        ["afternoon", day.afternoon],
        ["evening", day.evening],
      ];
      for (const [sectionKey, items] of sectionEntries) {
        items.forEach((act, idx) => {
          places.push({
            key: makePlaceKey(day.dayNumber, sectionKey, idx),
            placeName: act.placeName,
            searchQuery: act.imageSearchQuery,
          });
        });
      }
    }

    try {
      const res = await fetch("/api/place-images", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          destination: itinerary.destination,
          places,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        throw new Error("Image lookup failed");
      }

      const data = (await res.json()) as PlaceImageResponse;
      const placeMap = data.placeImages ?? {};

      const applySection = (
        dayNumber: number,
        sectionKey: string,
        items: ActivityItem[]
      ): ActivityItem[] =>
        items.map((act, idx) => {
          const hit = placeMap[makePlaceKey(dayNumber, sectionKey, idx)];
          return {
            ...act,
            imageUrl: hit?.url ?? null,
            imageAttribution: hit?.attribution ?? null,
          };
        });

      const enriched: TripItinerary = {
        ...itinerary,
        destinationImageUrl: data.destinationImage?.url ?? null,
        destinationImageAttribution: data.destinationImage?.attribution ?? null,
        days: itinerary.days.map((day) => ({
          ...day,
          morning: applySection(day.dayNumber, "morning", day.morning),
          afternoon: applySection(day.dayNumber, "afternoon", day.afternoon),
          evening: applySection(day.dayNumber, "evening", day.evening),
        })),
      };

      setActiveItinerary((current) =>
        current?.id === enriched.id ? enriched : current
      );
      setSavedTrips((prev) => saveTripToHistory(enriched, prev));
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === "AbortError") {
        return;
      }
      // Mark unresolved images as null so shimmer stops cleanly
      const cleared: TripItinerary = {
        ...itinerary,
        destinationImageUrl: itinerary.destinationImageUrl ?? null,
        days: itinerary.days.map((day) => ({
          ...day,
          morning: day.morning.map((a) => ({ ...a, imageUrl: a.imageUrl ?? null })),
          afternoon: day.afternoon.map((a) => ({ ...a, imageUrl: a.imageUrl ?? null })),
          evening: day.evening.map((a) => ({ ...a, imageUrl: a.imageUrl ?? null })),
        })),
      };
      setActiveItinerary((current) =>
        current?.id === cleared.id ? cleared : current
      );
    } finally {
      if (imageAbortRef.current === controller) {
        setImagesLoading(false);
      }
    }
  }, []);

  const handleFormChange = (next: TripFormInput) => {
    setFormInput(next);
    if (validationError && next.destination.trim()) {
      setValidationError(null);
    }
  };

  const generateItinerary = async () => {
    const trimmedCity = formInput.destination.trim();
    if (!trimmedCity) {
      setValidationError("Please enter a destination city before generating an itinerary.");
      return;
    }

    setValidationError(null);
    setErrorMessage(null);
    setStatus("loading");

    abortControllerRef.current?.abort();
    imageAbortRef.current?.abort();
    setImagesLoading(false);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    if (window.innerWidth < 1024) {
      resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    try {
      const response = await fetch("/api/itinerary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...formInput,
          destination: trimmedCity,
        }),
        signal: controller.signal,
      });

      const payload = (await response.json().catch(() => null)) as {
        itinerary?: TripItinerary;
        error?: string;
      } | null;

      if (!response.ok || !payload?.itinerary) {
        throw new Error(
          payload?.error ||
            "We couldn't generate that itinerary right now. Please try again."
        );
      }

      const generated = payload.itinerary;
      setActiveItinerary(generated);
      setStatus("success");
      setSavedTrips((prev) => saveTripToHistory(generated, prev));
      void enrichWithPlaceImages(generated);
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === "AbortError") {
        return;
      }
      const message =
        err instanceof Error && err.message
          ? err.message
          : "Something went wrong while contacting the travel planner. Please try again.";
      setErrorMessage(message);
      setStatus("error");
    }
  };

  const handleSelectSavedTrip = (trip: TripItinerary) => {
    abortControllerRef.current?.abort();
    imageAbortRef.current?.abort();
    setImagesLoading(false);
    setActiveItinerary(trip);
    setFormInput(trip.request);
    setValidationError(null);
    setErrorMessage(null);
    setStatus("success");
    setIsHistoryOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (itineraryNeedsImages(trip)) {
      void enrichWithPlaceImages(trip);
    }
  };

  const handleDeleteSavedTrip = (tripId: string) => {
    setSavedTrips((prev) => removeTripFromHistory(tripId, prev));
  };

  const handleResetHome = () => {
    abortControllerRef.current?.abort();
    imageAbortRef.current?.abort();
    setImagesLoading(false);
    setActiveItinerary(null);
    setErrorMessage(null);
    setStatus("idle");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      <Header
        savedCount={savedTrips.length}
        onOpenHistory={() => setIsHistoryOpen(true)}
        onResetHome={handleResetHome}
      />

      <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 lg:py-10 print-full">
        <div className="flex flex-col lg:flex-row items-start gap-7 lg:gap-9">
          {/* Left Planner Sidebar */}
          <aside className="no-print w-full lg:w-[400px] xl:w-[420px] shrink-0 lg:sticky lg:top-24">
            <PlannerForm
              value={formInput}
              onChange={handleFormChange}
              onSubmit={generateItinerary}
              isLoading={status === "loading"}
              validationError={validationError}
            />
          </aside>

          {/* Right Itinerary Reading Canvas */}
          <section
            ref={resultsRef}
            aria-label="Generated itinerary"
            className="flex-1 min-w-0 w-full scroll-mt-20 print-full"
          >
            <ItineraryView
              status={status}
              itinerary={activeItinerary}
              imagesLoading={imagesLoading}
              errorMessage={errorMessage}
              pendingRequest={formInput}
              savedTrips={savedTrips}
              onRetry={generateItinerary}
              onSelectSavedTrip={handleSelectSavedTrip}
              onSelectPhoto={setLightboxPhoto}
            />
          </section>
        </div>
      </main>

      <RecentTripsDrawer
        isOpen={isHistoryOpen}
        trips={savedTrips}
        activeTripId={activeItinerary?.id ?? null}
        onClose={() => setIsHistoryOpen(false)}
        onSelectTrip={handleSelectSavedTrip}
        onDeleteTrip={handleDeleteSavedTrip}
      />

      <PlacePhotoLightbox
        photo={lightboxPhoto}
        onClose={() => setLightboxPhoto(null)}
      />
    </div>
  );
}
