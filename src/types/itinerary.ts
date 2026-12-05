export const INTEREST_OPTIONS = [
  "Food",
  "History",
  "Nature",
  "Shopping",
  "Nightlife",
  "Art",
  "Adventure",
  "Family",
] as const;

export type InterestOption = (typeof INTEREST_OPTIONS)[number];

export const BUDGET_OPTIONS = ["Low", "Medium", "High"] as const;
export type BudgetOption = (typeof BUDGET_OPTIONS)[number];

export const PACE_OPTIONS = ["Relaxed", "Balanced", "Packed"] as const;
export type PaceOption = (typeof PACE_OPTIONS)[number];

export const TRAVELLER_OPTIONS = ["Solo", "Couple", "Family", "Friends"] as const;
export type TravellerOption = (typeof TRAVELLER_OPTIONS)[number];

export interface TripFormInput {
  destination: string;
  days: number;
  interests: InterestOption[];
  budget: BudgetOption;
  pace: PaceOption;
  travellerType: TravellerOption;
}

export interface ActivityItem {
  time: string;
  placeName: string;
  description: string;
  estimatedCostAmount: number;
  estimatedCostDisplay: string;
  travelTip: string;
  imageSearchQuery?: string;
  imageUrl?: string | null;
  imageAttribution?: string | null;
}

export interface ItineraryDay {
  dayNumber: number;
  title: string;
  neighborhoodFocus: string;
  morning: ActivityItem[];
  afternoon: ActivityItem[];
  evening: ActivityItem[];
  dailyTotalAmount: number;
  dailyTotalDisplay: string;
}

export interface TripItinerary {
  id: string;
  createdAt: string;
  request: TripFormInput;
  destination: string;
  summary: string;
  currencyCode: string;
  currencySymbol: string;
  costDisclaimer: string;
  destinationImageUrl?: string | null;
  destinationImageAttribution?: string | null;
  days: ItineraryDay[];
  tripTotalAmount: number;
  tripTotalDisplay: string;
}

export const DEFAULT_TRIP_INPUT: TripFormInput = {
  destination: "",
  days: 3,
  interests: ["Food", "History"],
  budget: "Medium",
  pace: "Balanced",
  travellerType: "Couple",
};
