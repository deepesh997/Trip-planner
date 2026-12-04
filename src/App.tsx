import { useEffect, useRef, useState } from "react";
import { Header } from "./components/Header";
import { ItineraryView } from "./components/ItineraryView";
import { PlannerForm } from "./components/PlannerForm";
import { RecentTripsDrawer } from "./components/RecentTripsDrawer";
import {
  DEFAULT_TRIP_INPUT,
  type TripFormInput,
  type TripItinerary,
} from "./types/itinerary";
import {
  loadSavedTrips,
  removeTripFromHistory,
  saveTripToHistory,
} from "./utils/storage";

export default function App() {
  const [formInput, setFormInput] = useState<TripFormInput>(DEFAULT_TRIP_INPUT);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeItinerary, setActiveItinerary] = useState<TripItinerary | null>(null);
  const [savedTrips, setSavedTrips] = useState<TripItinerary[]>(() => loadSavedTrips());
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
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
    setActiveItinerary(trip);
    setFormInput(trip.request);
    setValidationError(null);
    setErrorMessage(null);
    setStatus("success");
    setIsHistoryOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleDeleteSavedTrip = (tripId: string) => {
    setSavedTrips((prev) => removeTripFromHistory(tripId, prev));
  };

  const handleResetHome = () => {
    abortControllerRef.current?.abort();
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
              errorMessage={errorMessage}
              pendingRequest={formInput}
              savedTrips={savedTrips}
              onRetry={generateItinerary}
              onSelectSavedTrip={handleSelectSavedTrip}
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
    </div>
  );
}
