import { useEffect } from "react";
import { X } from "lucide-react";

export interface LightboxPhoto {
  url: string;
  title: string;
  subtitle?: string;
  attribution?: string | null;
}

interface PlacePhotoLightboxProps {
  photo: LightboxPhoto | null;
  onClose: () => void;
}

export function PlacePhotoLightbox({ photo, onClose }: PlacePhotoLightboxProps) {
  useEffect(() => {
    if (!photo) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [photo, onClose]);

  if (!photo) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Photo of ${photo.title}`}
    >
      <div
        className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-3xl bg-white rounded-2xl overflow-hidden border border-slate-200 shadow-2xl">
        <div className="relative bg-slate-100">
          <img
            src={photo.url}
            alt={photo.title}
            referrerPolicy="no-referrer"
            className="w-full max-h-[70vh] object-contain bg-slate-950"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close photo"
            className="absolute top-3 right-3 w-10 h-10 inline-flex items-center justify-center rounded-xl bg-white/90 text-slate-800 hover:bg-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="px-6 py-4 flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
          <div>
            <h3 className="font-display text-lg font-semibold text-slate-900">
              {photo.title}
            </h3>
            {photo.subtitle && (
              <p className="text-sm text-slate-600 mt-0.5">{photo.subtitle}</p>
            )}
          </div>
          {photo.attribution && (
            <span className="text-xs text-slate-500 shrink-0">
              {photo.attribution}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
