import { History } from "lucide-react";

interface HeaderProps {
  savedCount: number;
  onOpenHistory: () => void;
  onResetHome: () => void;
}

export function Header({ savedCount, onOpenHistory, onResetHome }: HeaderProps) {
  return (
    <header className="no-print sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-md border-b border-slate-200">
      <div className="max-w-[1360px] h-full mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
        <button
          type="button"
          onClick={onResetHome}
          className="font-display text-2xl font-semibold tracking-tight text-slate-900 hover:text-blue-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 rounded-md"
        >
          TripSketch
        </button>

        <div className="flex items-center gap-4 shrink-0">
          <button
            type="button"
            onClick={onOpenHistory}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 hover:border-slate-300 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
          >
            <History className="w-4 h-4 text-blue-700" aria-hidden="true" />
            <span>
              Recent trips{savedCount > 0 ? ` (${savedCount})` : ""}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
