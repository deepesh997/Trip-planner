import type { TripItinerary } from "../types/itinerary";

export function formatLocalCurrency(
  amount: number,
  currencyCode: string,
  currencySymbol: string
): string {
  const safeAmount = Number.isFinite(amount) && amount >= 0 ? amount : 0;
  const zeroDecimalCurrencies = new Set([
    "JPY",
    "KRW",
    "VND",
    "IDR",
    "CLP",
    "ISK",
    "HUF",
    "TWD",
  ]);
  const isWhole = zeroDecimalCurrencies.has(currencyCode.toUpperCase()) || Number.isInteger(safeAmount);

  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: currencyCode.toUpperCase(),
      minimumFractionDigits: isWhole ? 0 : 2,
      maximumFractionDigits: isWhole ? 0 : 2,
    }).format(safeAmount);
  } catch {
    const formattedNumber = safeAmount.toLocaleString(undefined, {
      minimumFractionDigits: isWhole ? 0 : 2,
      maximumFractionDigits: isWhole ? 0 : 2,
    });
    return `${currencySymbol}${formattedNumber}`;
  }
}

export function formatSavedDate(isoString: string): string {
  try {
    const date = new Date(isoString);
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
    }).format(date);
  } catch {
    return "";
  }
}

export function formatItineraryAsText(itinerary: TripItinerary): string {
  const lines: string[] = [];
  const { request } = itinerary;
  const interestsLabel =
    request.interests.length > 0 ? request.interests.join(", ") : "General highlights";

  lines.push(`TRIPSKETCH — ${itinerary.destination.toUpperCase()}`);
  lines.push(
    `${request.days} ${request.days === 1 ? "day" : "days"} · ${request.budget} budget · ${request.pace} pace · ${request.travellerType}`
  );
  lines.push(`Interests: ${interestsLabel}`);
  lines.push(`Estimated Trip Total: ${itinerary.tripTotalDisplay} (${itinerary.costDisclaimer})`);
  lines.push("");
  if (itinerary.summary) {
    lines.push(itinerary.summary);
    lines.push("");
  }

  for (const day of itinerary.days) {
    lines.push(`========================================`);
    lines.push(`DAY ${day.dayNumber}: ${day.title}`);
    if (day.neighborhoodFocus) {
      lines.push(`Area: ${day.neighborhoodFocus}`);
    }
    lines.push(`Daily Estimated Total: ${day.dailyTotalDisplay}`);
    lines.push("");

    const sections: Array<{ label: string; items: typeof day.morning }> = [
      { label: "MORNING", items: day.morning },
      { label: "AFTERNOON", items: day.afternoon },
      { label: "EVENING", items: day.evening },
    ];

    for (const section of sections) {
      if (section.items.length === 0) continue;
      lines.push(`-- ${section.label} --`);
      for (const item of section.items) {
        lines.push(`${item.time}  ${item.placeName}  [${item.estimatedCostDisplay}]`);
        lines.push(`   ${item.description}`);
        if (item.travelTip) {
          lines.push(`   Tip: ${item.travelTip}`);
        }
        lines.push("");
      }
    }
  }

  return lines.join("\n").trim();
}
