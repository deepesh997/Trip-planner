import { useState } from "react";
import { Compass } from "lucide-react";
import { motion } from "motion/react";
import type { ActivityItem, ItineraryDay } from "../types/itinerary";
import type { LightboxPhoto } from "./PlacePhotoLightbox";

interface DayCardProps {
  day: ItineraryDay;
  index: number;
  destination: string;
  imagesLoading: boolean;
  onSelectPhoto: (photo: LightboxPhoto) => void;
}

export function DayCard({
  day,
  index,
  destination,
  imagesLoading,
  onSelectPhoto,
}: DayCardProps) {
  const sections: Array<{
    key: "morning" | "afternoon" | "evening";
    label: string;
    items: ActivityItem[];
  }> = [
    { key: "morning", label: "Morning", items: day.morning },
    { key: "afternoon", label: "Afternoon", items: day.afternoon },
    { key: "evening", label: "Evening", items: day.evening },
  ];

  return (
    <motion.article
      id={`day-${day.dayNumber}`}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.28,
        delay: Math.min(index * 0.06, 0.3),
        ease: [0.16, 1, 0.3, 1],
      }}
      className="print-card scroll-mt-24 bg-white rounded-2xl border border-slate-200 p-6 sm:p-8"
    >
      {/* Day card header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
            <span className="font-mono-tabular font-medium text-blue-700">
              Day {String(day.dayNumber).padStart(2, "0")}
            </span>
            {day.neighborhoodFocus && (
              <>
                <span aria-hidden="true">·</span>
                <span>{day.neighborhoodFocus}</span>
              </>
            )}
          </div>
          <h3 className="mt-1.5 font-display text-2xl sm:text-[26px] font-semibold text-slate-900 leading-snug">
            {day.title}
          </h3>
        </div>

        <div className="sm:text-right shrink-0">
          <div className="text-xs font-medium text-slate-500">Daily total</div>
          <div className="mt-0.5 font-mono-tabular text-lg font-semibold text-blue-900 whitespace-nowrap">
            {day.dailyTotalDisplay}
          </div>
        </div>
      </div>

      {/* Morning, Afternoon, Evening sections */}
      <div className="divide-y divide-slate-100">
        {sections.map((section) => {
          if (section.items.length === 0) return null;
          return (
            <section
              key={section.key}
              aria-label={`Day ${day.dayNumber} ${section.label}`}
              className="py-6 first:pt-6 last:pb-0"
            >
              <h4 className="text-sm font-semibold tracking-wide text-blue-800 mb-5">
                {section.label}
              </h4>

              <div className="space-y-6">
                {section.items.map((activity, actIdx) => (
                  <ActivityRow
                    key={`${section.key}-${actIdx}-${activity.placeName}`}
                    activity={activity}
                    destination={destination}
                    imagesLoading={imagesLoading}
                    onSelectPhoto={onSelectPhoto}
                  />
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </motion.article>
  );
}

interface ActivityRowProps {
  activity: ActivityItem;
  destination: string;
  imagesLoading: boolean;
  onSelectPhoto: (photo: LightboxPhoto) => void;
}

function ActivityRow({
  activity,
  destination,
  imagesLoading,
  onSelectPhoto,
}: ActivityRowProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);

  const hasValidPhoto = Boolean(activity.imageUrl && !imgFailed);
  const showSkeleton = imagesLoading && activity.imageUrl === undefined;

  return (
    <div className="print-avoid-break flex flex-col sm:flex-row gap-3 sm:gap-5">
      <div className="sm:w-[70px] shrink-0 pt-0.5">
        <span className="font-mono-tabular text-sm font-medium text-slate-500">
          {activity.time}
        </span>
      </div>

      <div className="flex-1 min-w-0 flex flex-col md:flex-row gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline justify-between gap-4">
            <h5 className="text-base sm:text-[17px] font-semibold text-slate-900 leading-snug">
              {activity.placeName}
            </h5>
            <span className="font-mono-tabular text-sm font-medium text-slate-700 whitespace-nowrap shrink-0">
              {activity.estimatedCostDisplay}
            </span>
          </div>

          {activity.description && (
            <p className="mt-1.5 text-[15px] leading-relaxed text-slate-600 max-w-prose">
              {activity.description}
            </p>
          )}

          {activity.travelTip && (
            <div className="mt-3 flex items-start gap-2.5 rounded-xl bg-blue-50/70 px-3.5 py-2.5 text-sm text-slate-700">
              <Compass
                className="w-4 h-4 text-blue-700 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <p className="leading-relaxed">
                <span className="font-semibold text-slate-900">Travel tip: </span>
                {activity.travelTip}
              </p>
            </div>
          )}
        </div>

        {(hasValidPhoto || showSkeleton) && (
          <div className="w-full md:w-40 lg:w-44 shrink-0">
            {showSkeleton ? (
              <div
                aria-hidden="true"
                className="w-full aspect-[4/3] rounded-xl bg-slate-100 animate-pulse"
              />
            ) : hasValidPhoto && activity.imageUrl ? (
              <button
                type="button"
                onClick={() =>
                  onSelectPhoto({
                    url: activity.imageUrl!,
                    title: activity.placeName,
                    subtitle: destination,
                    attribution: activity.imageAttribution,
                  })
                }
                aria-label={`View larger photo of ${activity.placeName}`}
                className="group block w-full aspect-[4/3] rounded-xl overflow-hidden bg-slate-100 border border-slate-200/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
              >
                <img
                  src={activity.imageUrl}
                  alt={`${activity.placeName} in ${destination}`}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  onLoad={() => setImgLoaded(true)}
                  onError={() => setImgFailed(true)}
                  className={`w-full h-full object-cover transition-[opacity,transform] duration-300 group-hover:scale-[1.03] ${
                    imgLoaded ? "opacity-100" : "opacity-0"
                  }`}
                />
              </button>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
