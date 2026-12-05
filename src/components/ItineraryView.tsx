import { useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  FileDown,
  Loader2,
  MapPin,
  RotateCcw,
} from "lucide-react";
import type { TripFormInput, TripItinerary } from "../types/itinerary";
import { formatItineraryAsText, formatSavedDate } from "../utils/formatters";
import { DayCard } from "./DayCard";
import type { LightboxPhoto } from "./PlacePhotoLightbox";

interface ItineraryViewProps {
  status: "idle" | "loading" | "success" | "error";
  itinerary: TripItinerary | null;
  imagesLoading: boolean;
  errorMessage: string | null;
  pendingRequest: TripFormInput;
  savedTrips: TripItinerary[];
  onRetry: () => void;
  onSelectSavedTrip: (trip: TripItinerary) => void;
  onSelectPhoto: (photo: LightboxPhoto) => void;
}

export function ItineraryView({
  status,
  itinerary,
  imagesLoading,
  errorMessage,
  pendingRequest,
  savedTrips,
  onRetry,
  onSelectSavedTrip,
  onSelectPhoto,
}: ItineraryViewProps) {
  const [copied, setCopied] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);
  const [coverLoaded, setCoverLoaded] = useState(false);
  const [pdfDownloading, setPdfDownloading] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  useEffect(() => {
    setCoverFailed(false);
    setCoverLoaded(false);
    setPdfError(null);
  }, [itinerary?.id, itinerary?.destinationImageUrl]);

  const handleCopy = async () => {
    if (!itinerary) return;
    const text = formatItineraryAsText(itinerary);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  const handleDownloadPdf = async () => {
    if (!itinerary || pdfDownloading) return;
    setPdfDownloading(true);
    setPdfError(null);

    try {
      const response = await fetch("/api/export-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itinerary }),
      });

      if (!response.ok) {
        const errPayload = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(
          errPayload?.error || "Could not create the PDF brochure right now."
        );
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const slug = itinerary.destination
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");

      const link = document.createElement("a");
      link.href = url;
      link.download = `TripSketch-${slug || "itinerary"}-brochure.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (err) {
      setPdfError(
        err instanceof Error
          ? err.message
          : "Could not create the PDF brochure right now."
      );
    } finally {
      setPdfDownloading(false);
    }
  };

  if (status === "loading") {
    return (
      <LoadingItinerary
        destination={pendingRequest.destination}
        days={pendingRequest.days}
      />
    );
  }

  if (status === "error" && errorMessage) {
    return (
      <div
        role="alert"
        className="bg-white rounded-2xl border border-red-200 p-6 sm:p-8"
      >
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center shrink-0">
            <AlertCircle className="w-5 h-5 text-red-700" aria-hidden="true" />
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="font-display text-xl font-semibold text-slate-900">
              Unable to generate itinerary
            </h2>
            <p className="mt-1.5 text-[15px] leading-relaxed text-slate-600 max-w-prose">
              {errorMessage}
            </p>
            <div className="mt-5">
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-xl transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Try again</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!itinerary) {
    return (
      <EmptyEditorialCanvas
        savedTrips={savedTrips}
        onSelectSavedTrip={onSelectSavedTrip}
      />
    );
  }

  const { request } = itinerary;
  const hasCoverPhoto = Boolean(itinerary.destinationImageUrl && !coverFailed);
  const showCoverSkeleton = imagesLoading && itinerary.destinationImageUrl === undefined;

  return (
    <div className="space-y-6">
      {/* Editorial destination header & trip summary */}
      <section className="print-card bg-white rounded-2xl border border-slate-200 overflow-hidden">
        {(hasCoverPhoto || showCoverSkeleton) && (
          <div className="p-3 sm:p-4 pb-0">
            {showCoverSkeleton ? (
              <div
                aria-hidden="true"
                className="w-full aspect-[21/9] max-h-64 rounded-xl bg-slate-100 animate-pulse"
              />
            ) : hasCoverPhoto && itinerary.destinationImageUrl ? (
              <figure>
                <button
                  type="button"
                  onClick={() =>
                    onSelectPhoto({
                      url: itinerary.destinationImageUrl!,
                      title: itinerary.destination,
                      subtitle: `${request.days}-day itinerary cover`,
                      attribution: itinerary.destinationImageAttribution,
                    })
                  }
                  aria-label={`View larger photo of ${itinerary.destination}`}
                  className="group block w-full aspect-[21/9] max-h-64 rounded-xl overflow-hidden bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
                >
                  <img
                    src={itinerary.destinationImageUrl}
                    alt={itinerary.destination}
                    referrerPolicy="no-referrer"
                    onLoad={() => setCoverLoaded(true)}
                    onError={() => setCoverFailed(true)}
                    className={`w-full h-full object-cover transition-[opacity,transform] duration-300 group-hover:scale-[1.02] ${
                      coverLoaded ? "opacity-100" : "opacity-0"
                    }`}
                  />
                </button>
                {itinerary.destinationImageAttribution && (
                  <figcaption className="mt-1.5 px-1 text-right text-[11px] text-slate-400">
                    Photo: {itinerary.destinationImageAttribution}
                  </figcaption>
                )}
              </figure>
            ) : null}
          </div>
        )}

        <div className="p-6 sm:p-8">
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
              <span>
                {request.days} {request.days === 1 ? "day" : "days"}
              </span>
              <span aria-hidden="true">·</span>
              <span>{request.budget} budget</span>
              <span aria-hidden="true">·</span>
              <span>{request.pace} pace</span>
              <span aria-hidden="true">·</span>
              <span>{request.travellerType}</span>
              {request.interests.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{request.interests.join(", ")}</span>
                </>
              )}
            </div>

            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-slate-900 tracking-tight leading-tight">
              {itinerary.destination}
            </h1>

            {itinerary.summary && (
              <p className="text-[15px] sm:text-base leading-relaxed text-slate-600 max-w-prose">
                {itinerary.summary}
              </p>
            )}
          </div>

          {/* Trip Total + Print/Copy bar */}
          <div className="mt-6 pt-5 border-t border-slate-200 flex flex-col sm:flex-row sm:items-end justify-between gap-5">
            <div>
              <div className="text-xs font-medium text-slate-500">
                Estimated trip total ({itinerary.currencyCode})
              </div>
              <div className="mt-1 font-mono-tabular text-2xl sm:text-[28px] font-semibold text-blue-900 leading-none">
                {itinerary.tripTotalDisplay}
              </div>
              <p className="mt-2 text-xs text-slate-500 max-w-md">
                {itinerary.costDisclaimer}
              </p>
            </div>

            <div className="no-print flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 hover:border-slate-300 rounded-xl transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 text-blue-700" aria-hidden="true" />
                    <span className="text-blue-800">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 text-slate-500" aria-hidden="true" />
                    <span>Copy summary</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={pdfDownloading}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 disabled:cursor-not-allowed rounded-xl transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1"
              >
                {pdfDownloading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Creating PDF...</span>
                  </>
                ) : (
                  <>
                    <FileDown className="w-4 h-4" aria-hidden="true" />
                    <span>Download PDF</span>
                  </>
                )}
              </button>
            </div>
          </div>
          {pdfError && (
            <p role="alert" className="no-print mt-3 flex items-center gap-1.5 text-sm text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{pdfError}</span>
            </p>
          )}
        </div>
      </section>

      {/* Quick day jump links */}
      {itinerary.days.length > 1 && (
        <nav
          aria-label="Jump to day"
          className="no-print flex items-center gap-2 overflow-x-auto pb-1"
        >
          {itinerary.days.map((day) => (
            <a
              key={day.dayNumber}
              href={`#day-${day.dayNumber}`}
              className="px-3.5 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-xl hover:border-blue-300 hover:text-blue-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              Day {day.dayNumber}
            </a>
          ))}
        </nav>
      )}

      {/* One card per day */}
      <div className="space-y-6">
        {itinerary.days.map((day, idx) => (
          <DayCard
            key={day.dayNumber}
            day={day}
            index={idx}
            destination={itinerary.destination}
            imagesLoading={imagesLoading}
            onSelectPhoto={onSelectPhoto}
          />
        ))}
      </div>

      {/* Bottom trip cost summary */}
      <section className="print-card print-avoid-break bg-white rounded-2xl border border-slate-200 p-6 sm:p-7">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-xl font-semibold text-slate-900">
              Trip budget overview
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              {itinerary.costDisclaimer}
            </p>
          </div>
          <div className="sm:text-right shrink-0">
            <div className="text-xs font-medium text-slate-500">
              {itinerary.days.length}-day total
            </div>
            <div className="mt-0.5 font-mono-tabular text-2xl font-semibold text-blue-900 whitespace-nowrap">
              {itinerary.tripTotalDisplay}
            </div>
          </div>
        </div>

        <div className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2.5">
          {itinerary.days.map((day) => (
            <div
              key={day.dayNumber}
              className="flex items-baseline justify-between gap-3 text-sm"
            >
              <span className="text-slate-600 truncate">
                Day {day.dayNumber}: {day.title}
              </span>
              <span className="font-mono-tabular font-medium text-slate-900 whitespace-nowrap shrink-0">
                {day.dailyTotalDisplay}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function LoadingItinerary({
  destination,
  days,
}: {
  destination: string;
  days: number;
}) {
  const safeCount = Math.max(1, Math.min(7, days));
  return (
    <div className="space-y-6" aria-busy="true" aria-live="polite">
      <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8">
        <p className="text-sm font-medium text-blue-700">
          Sketching your {safeCount}-day itinerary for {destination || "your destination"}...
        </p>
        <p className="mt-1 text-sm text-slate-500">
          Grouping nearby neighborhoods, balancing meal stops, and estimating local costs.
        </p>
        <div className="mt-6 space-y-3 animate-pulse">
          <div className="h-8 w-2/5 rounded-lg bg-slate-200/80" />
          <div className="h-4 w-4/5 rounded-md bg-slate-100" />
          <div className="h-4 w-3/5 rounded-md bg-slate-100" />
        </div>
      </div>

      {Array.from({ length: Math.min(safeCount, 3) }).map((_, idx) => (
        <div
          key={idx}
          className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 animate-pulse"
        >
          <div className="flex items-start justify-between gap-4 pb-5 border-b border-slate-100">
            <div className="space-y-2.5 flex-1">
              <div className="h-3.5 w-28 rounded bg-blue-100/80" />
              <div className="h-7 w-2/3 rounded-lg bg-slate-200/80" />
            </div>
            <div className="h-7 w-24 rounded-lg bg-slate-100" />
          </div>

          <div className="pt-6 space-y-6">
            {["Morning", "Afternoon", "Evening"].map((part) => (
              <div key={part} className="space-y-3">
                <div className="h-3.5 w-20 rounded bg-blue-100/70" />
                <div className="flex gap-5">
                  <div className="h-4 w-14 rounded bg-slate-100 shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-5 w-1/2 rounded bg-slate-200/70" />
                    <div className="h-4 w-full rounded bg-slate-100" />
                    <div className="h-4 w-5/6 rounded bg-slate-100" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function EmptyEditorialCanvas({
  savedTrips,
  onSelectSavedTrip,
}: {
  savedTrips: TripItinerary[];
  onSelectSavedTrip: (trip: TripItinerary) => void;
}) {
  return (
    <div className="space-y-6">
      <section className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-10">
        <div className="max-w-xl">
          <div className="text-sm font-medium text-blue-700">
            Editorial city planner
          </div>
          <h1 className="mt-2 font-display text-3xl sm:text-4xl font-semibold text-slate-900 tracking-tight leading-tight">
            Thoughtful itineraries built around real neighborhoods.
          </h1>
          <p className="mt-3 text-[15px] sm:text-base leading-relaxed text-slate-600">
            Enter a destination city on the left to sketch a realistic day-by-day
            plan. Every day clusters nearby sights and meal stops so you spend
            less time in transit and more time experiencing the city.
          </p>
        </div>

        <div className="mt-8 pt-7 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-6">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              01. Walkable clusters
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Morning, afternoon, and evening stops stay grouped by district to
              avoid cross-city detours.
            </p>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              02. Local-currency math
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Every activity includes an estimated local cost, rolled up into
              daily and full-trip totals.
            </p>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              03. Grounded tips
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Practical advice on timing, bookings, and local meals tailored to
              your pace and group.
            </p>
          </div>
        </div>
      </section>

      {savedTrips.length > 0 && (
        <section className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8">
          <h2 className="font-display text-xl font-semibold text-slate-900">
            Pick up a recent trip
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Saved automatically in this browser.
          </p>

          <div className="mt-4 divide-y divide-slate-100">
            {savedTrips.slice(0, 4).map((trip) => (
              <button
                key={trip.id}
                type="button"
                onClick={() => onSelectSavedTrip(trip)}
                className="w-full py-3.5 flex items-center justify-between gap-4 text-left hover:bg-slate-50/80 -mx-3 px-3 rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-base font-semibold text-slate-900 truncate">
                    <MapPin className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
                    <span className="truncate">{trip.destination}</span>
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500">
                    {trip.request.days} {trip.request.days === 1 ? "day" : "days"} ·{" "}
                    {trip.request.budget} budget · {trip.request.travellerType} ·{" "}
                    {formatSavedDate(trip.createdAt)}
                  </div>
                </div>
                <span className="font-mono-tabular text-sm font-semibold text-blue-900 whitespace-nowrap shrink-0">
                  {trip.tripTotalDisplay}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
