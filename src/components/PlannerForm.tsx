import { useRef, type FormEvent } from "react";
import { AlertCircle, Check, Loader2, Minus, Plus } from "lucide-react";
import {
  BUDGET_OPTIONS,
  INTEREST_OPTIONS,
  PACE_OPTIONS,
  TRAVELLER_OPTIONS,
  type BudgetOption,
  type InterestOption,
  type PaceOption,
  type TravellerOption,
  type TripFormInput,
} from "../types/itinerary";

interface PlannerFormProps {
  value: TripFormInput;
  onChange: (next: TripFormInput) => void;
  onSubmit: () => void;
  isLoading: boolean;
  validationError: string | null;
}

export function PlannerForm({
  value,
  onChange,
  onSubmit,
  isLoading,
  validationError,
}: PlannerFormProps) {
  const cityInputRef = useRef<HTMLInputElement>(null);

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!value.destination.trim()) {
      cityInputRef.current?.focus();
    }
    onSubmit();
  };

  const setDays = (nextDays: number) => {
    const clamped = Math.max(1, Math.min(7, Math.round(nextDays)));
    onChange({ ...value, days: clamped });
  };

  const toggleInterest = (interest: InterestOption) => {
    const exists = value.interests.includes(interest);
    const nextInterests = exists
      ? value.interests.filter((item) => item !== interest)
      : [...value.interests, interest];
    onChange({ ...value, interests: nextInterests });
  };

  return (
    <form
      onSubmit={handleFormSubmit}
      noValidate
      className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-7"
    >
      <div className="mb-6">
        <h2 className="font-display text-2xl font-semibold text-slate-900 tracking-tight">
          Sketch your trip
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Set your city, pace, and priorities for a grounded daily plan.
        </p>
      </div>

      <div className="space-y-5">
        {/* Destination city */}
        <div>
          <label
            htmlFor="destination-city"
            className="block text-sm font-semibold text-slate-800 mb-1.5"
          >
            Destination city <span className="text-blue-700" aria-hidden="true">*</span>
          </label>
          <input
            ref={cityInputRef}
            id="destination-city"
            name="destination"
            type="text"
            required
            autoComplete="off"
            placeholder="e.g., Kyoto, Lisbon, Oaxaca"
            value={value.destination}
            onChange={(e) => onChange({ ...value, destination: e.target.value })}
            aria-invalid={Boolean(validationError)}
            aria-describedby={validationError ? "destination-error" : undefined}
            className={`w-full px-3.5 py-2.5 text-[15px] text-slate-900 placeholder:text-slate-400 bg-white rounded-xl border transition-colors focus:outline-none focus:ring-2 focus:ring-blue-600/20 ${
              validationError
                ? "border-red-400 focus:border-red-500"
                : "border-slate-300 focus:border-blue-600"
            }`}
          />
          {validationError && (
            <p
              id="destination-error"
              role="alert"
              className="mt-2 flex items-start gap-1.5 text-sm text-red-700"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{validationError}</span>
            </p>
          )}
        </div>

        {/* Number of days */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label
              htmlFor="trip-days"
              className="block text-sm font-semibold text-slate-800"
            >
              Number of days
            </label>
            <span className="text-xs text-slate-500">1 to 7 days</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDays(value.days - 1)}
              disabled={value.days <= 1 || isLoading}
              aria-label="Decrease days"
              className="w-11 h-11 inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300 disabled:opacity-40 disabled:cursor-not-allowed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <Minus className="w-4 h-4" aria-hidden="true" />
            </button>
            <div className="relative flex-1">
              <input
                id="trip-days"
                name="days"
                type="number"
                min={1}
                max={7}
                value={value.days}
                onChange={(e) => {
                  const parsed = parseInt(e.target.value, 10);
                  if (!Number.isNaN(parsed)) {
                    setDays(parsed);
                  }
                }}
                className="w-full h-11 px-3 text-center font-mono-tabular text-base font-medium text-slate-900 bg-white rounded-xl border border-slate-300 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
              />
              <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-slate-500">
                {value.days === 1 ? "day" : "days"}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setDays(value.days + 1)}
              disabled={value.days >= 7 || isLoading}
              aria-label="Increase days"
              className="w-11 h-11 inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300 disabled:opacity-40 disabled:cursor-not-allowed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Interests multi-select chips */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-semibold text-slate-800">Interests</span>
            <span className="text-xs text-slate-500">
              {value.interests.length === 0
                ? "Select any"
                : `${value.interests.length} selected`}
            </span>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Trip interests">
            {INTEREST_OPTIONS.map((interest) => {
              const isSelected = value.interests.includes(interest);
              return (
                <button
                  key={interest}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => toggleInterest(interest)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-xl border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1 ${
                    isSelected
                      ? "bg-blue-50 border-blue-600 text-blue-900"
                      : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300"
                  }`}
                >
                  {isSelected && (
                    <Check className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />
                  )}
                  <span>{interest}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Budget */}
        <SegmentedField<BudgetOption>
          label="Budget"
          options={BUDGET_OPTIONS}
          selected={value.budget}
          onSelect={(budget) => onChange({ ...value, budget })}
        />

        {/* Pace */}
        <SegmentedField<PaceOption>
          label="Pace"
          options={PACE_OPTIONS}
          selected={value.pace}
          onSelect={(pace) => onChange({ ...value, pace })}
        />

        {/* Traveller type */}
        <SegmentedField<TravellerOption>
          label="Traveller type"
          options={TRAVELLER_OPTIONS}
          selected={value.travellerType}
          onSelect={(travellerType) => onChange({ ...value, travellerType })}
        />
      </div>

      <div className="mt-7 pt-5 border-t border-slate-100">
        <button
          type="submit"
          disabled={isLoading}
          className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-3 text-[15px] font-semibold text-white bg-blue-700 hover:bg-blue-800 active:bg-blue-900 disabled:bg-blue-400 disabled:cursor-not-allowed rounded-xl transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
        >
          {isLoading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>Sketching itinerary...</span>
            </>
          ) : (
            <span>Generate itinerary</span>
          )}
        </button>
        <p className="mt-2.5 text-xs text-slate-500 text-center">
          Estimated costs are shown in the destination&apos;s local currency.
        </p>
      </div>
    </form>
  );
}

interface SegmentedFieldProps<T extends string> {
  label: string;
  options: readonly T[];
  selected: T;
  onSelect: (option: T) => void;
}

function SegmentedField<T extends string>({
  label,
  options,
  selected,
  onSelect,
}: SegmentedFieldProps<T>) {
  return (
    <div>
      <span className="block text-sm font-semibold text-slate-800 mb-1.5">
        {label}
      </span>
      <div
        role="radiogroup"
        aria-label={label}
        className="grid gap-1 p-1 bg-slate-100 rounded-xl"
        style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      >
        {options.map((option) => {
          const active = selected === option;
          return (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onSelect(option)}
              className={`min-h-[38px] px-2 py-1.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                active
                  ? "bg-white text-blue-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {option}
            </button>
          );
        })}
      </div>
    </div>
  );
}
