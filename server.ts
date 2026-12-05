import "dotenv/config";
import crypto from "node:crypto";
import path from "node:path";
import express from "express";
import { GoogleGenAI, Type, type Schema } from "@google/genai";
import {
  BUDGET_OPTIONS,
  INTEREST_OPTIONS,
  PACE_OPTIONS,
  TRAVELLER_OPTIONS,
  type ActivityItem,
  type BudgetOption,
  type InterestOption,
  type ItineraryDay,
  type PaceOption,
  type TravellerOption,
  type TripFormInput,
  type TripItinerary,
} from "./src/types/itinerary.ts";
import {
  resolveBatchWithConcurrency,
  resolveDestinationImage,
  resolvePlaceImage,
  type ResolvedPlaceImage,
} from "./server/placeImages.ts";
import { generateBrochurePdfBuffer } from "./server/brochurePdf.ts";

const SYSTEM_INSTRUCTION =
  "You are an expert local travel planner. Create realistic itineraries: group nearby places on the same day, avoid long travel between activities, include meal suggestions, and respect the budget, pace and interests. Never invent places that do not exist. Use the local currency for costs and say they are estimates.";

const ACTIVITY_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    time: {
      type: Type.STRING,
      description: "Realistic local start time in 24-hour or clear AM/PM format (e.g. '09:00' or '12:30').",
    },
    placeName: {
      type: Type.STRING,
      description: "Exact name of a real, existing place, restaurant, museum, park, or neighborhood landmark.",
    },
    description: {
      type: Type.STRING,
      description: "One or two concise, evocative sentences describing what to do or eat here.",
    },
    estimatedCostAmount: {
      type: Type.NUMBER,
      description: "Numeric estimated cost per person in the destination's local currency (0 if free).",
    },
    estimatedCostDisplay: {
      type: Type.STRING,
      description:
        "Formatted local currency cost estimate (e.g., '€18 est.' or '¥1,200 est.' or 'Free'). Must clearly indicate it is an estimate when > 0.",
    },
    travelTip: {
      type: Type.STRING,
      description: "One practical local travel tip (transit, booking advice, timing, or ordering tip).",
    },
    imageSearchQuery: {
      type: Type.STRING,
      description:
        "Concise Wikipedia/Wikimedia-friendly search query for a real photograph of this place or its immediate landmark/neighborhood (e.g., 'Fushimi Inari-taisha Kyoto' or 'Alfama Lisbon').",
    },
  },
  required: [
    "time",
    "placeName",
    "description",
    "estimatedCostAmount",
    "estimatedCostDisplay",
    "travelTip",
    "imageSearchQuery",
  ],
};

const ITINERARY_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    destination: {
      type: Type.STRING,
      description: "Normalized destination city and country (e.g. 'Kyoto, Japan' or 'Lisbon, Portugal').",
    },
    summary: {
      type: Type.STRING,
      description: "One or two sentences introducing the trip rhythm and neighborhood flow.",
    },
    currencyCode: {
      type: Type.STRING,
      description: "3-letter ISO 4217 local currency code (e.g. 'JPY', 'EUR', 'GBP', 'USD').",
    },
    currencySymbol: {
      type: Type.STRING,
      description: "Local currency symbol (e.g. '¥', '€', '£', '$').",
    },
    costDisclaimer: {
      type: Type.STRING,
      description:
        "Brief sentence confirming all prices are approximate local-currency per-person estimates.",
    },
    days: {
      type: Type.ARRAY,
      description: "Ordered list of daily itinerary cards matching the requested number of days.",
      items: {
        type: Type.OBJECT,
        properties: {
          dayNumber: {
            type: Type.INTEGER,
            description: "1-indexed day number.",
          },
          title: {
            type: Type.STRING,
            description: "Short editorial title capturing the day's theme and neighborhood.",
          },
          neighborhoodFocus: {
            type: Type.STRING,
            description: "The nearby districts or walkable area covered on this day.",
          },
          morning: {
            type: Type.ARRAY,
            items: ACTIVITY_SCHEMA,
            description: "Morning activities and breakfast/coffee suggestion.",
          },
          afternoon: {
            type: Type.ARRAY,
            items: ACTIVITY_SCHEMA,
            description: "Afternoon activities and lunch suggestion.",
          },
          evening: {
            type: Type.ARRAY,
            items: ACTIVITY_SCHEMA,
            description: "Evening activities and dinner/night suggestion.",
          },
        },
        required: [
          "dayNumber",
          "title",
          "neighborhoodFocus",
          "morning",
          "afternoon",
          "evening",
        ],
      },
    },
  },
  required: [
    "destination",
    "summary",
    "currencyCode",
    "currencySymbol",
    "costDisclaimer",
    "days",
  ],
};

function formatCurrencyServer(
  amount: number,
  currencyCode: string,
  currencySymbol: string
): string {
  const safe = Number.isFinite(amount) && amount >= 0 ? amount : 0;
  const zeroDecimal = new Set([
    "JPY",
    "KRW",
    "VND",
    "IDR",
    "CLP",
    "ISK",
    "HUF",
    "TWD",
  ]);
  const whole = zeroDecimal.has(currencyCode.toUpperCase()) || Number.isInteger(safe);

  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currencyCode.toUpperCase(),
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: whole ? 0 : 2,
    }).format(safe);
  } catch {
    const formatted = safe.toLocaleString("en-US", {
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: whole ? 0 : 2,
    });
    return `${currencySymbol}${formatted}`;
  }
}

function validateInput(body: unknown): { ok: true; data: TripFormInput } | { ok: false; error: string } {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Please provide trip details to generate an itinerary." };
  }

  const raw = body as Record<string, unknown>;
  const destination = typeof raw.destination === "string" ? raw.destination.trim() : "";
  if (!destination) {
    return { ok: false, error: "Please enter a destination city to sketch your trip." };
  }
  if (destination.length > 100) {
    return { ok: false, error: "Destination city name is too long. Please shorten it." };
  }

  const daysNum = Number(raw.days);
  if (!Number.isInteger(daysNum) || daysNum < 1 || daysNum > 7) {
    return { ok: false, error: "Number of days must be a whole number between 1 and 7." };
  }

  const budget = BUDGET_OPTIONS.includes(raw.budget as BudgetOption)
    ? (raw.budget as BudgetOption)
    : "Medium";

  const pace = PACE_OPTIONS.includes(raw.pace as PaceOption)
    ? (raw.pace as PaceOption)
    : "Balanced";

  const travellerType = TRAVELLER_OPTIONS.includes(raw.travellerType as TravellerOption)
    ? (raw.travellerType as TravellerOption)
    : "Couple";

  const interests: InterestOption[] = Array.isArray(raw.interests)
    ? raw.interests.filter((item): item is InterestOption =>
        INTEREST_OPTIONS.includes(item as InterestOption)
      )
    : [];

  return {
    ok: true,
    data: {
      destination,
      days: daysNum,
      interests,
      budget,
      pace,
      travellerType,
    },
  };
}

function normalizeActivity(
  item: Partial<ActivityItem>,
  currencyCode: string,
  currencySymbol: string
): ActivityItem {
  const rawAmount = Number(item.estimatedCostAmount);
  const amount = Number.isFinite(rawAmount) && rawAmount >= 0 ? Math.round(rawAmount * 100) / 100 : 0;
  const fallbackDisplay =
    amount === 0
      ? "Free"
      : `${formatCurrencyServer(amount, currencyCode, currencySymbol)} est.`;

  const displayStr =
    typeof item.estimatedCostDisplay === "string" && item.estimatedCostDisplay.trim()
      ? item.estimatedCostDisplay.trim()
      : fallbackDisplay;

  return {
    time: typeof item.time === "string" && item.time.trim() ? item.time.trim() : "09:00",
    placeName:
      typeof item.placeName === "string" && item.placeName.trim()
        ? item.placeName.trim()
        : "Local Highlight",
    description:
      typeof item.description === "string" ? item.description.trim() : "",
    estimatedCostAmount: amount,
    estimatedCostDisplay: displayStr,
    travelTip: typeof item.travelTip === "string" ? item.travelTip.trim() : "",
    imageSearchQuery:
      typeof item.imageSearchQuery === "string" ? item.imageSearchQuery.trim() : undefined,
  };
}

async function generateWithRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const status = (err as { status?: number })?.status;
      const isRetryable = status === 429 || status === 500 || status === 503 || status === undefined;
      if (!isRetryable || attempt === maxRetries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 600 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

function getFriendlyError(err: unknown): { status: number; message: string } {
  const errorObj = err as { status?: number; message?: string };
  const msg = errorObj?.message ?? "";

  if (errorObj?.status === 401 || errorObj?.status === 403 || msg.includes("API_KEY_INVALID")) {
    return {
      status: 503,
      message:
        "The itinerary service could not authenticate right now. Please verify the Gemini API key in Settings > Secrets and try again.",
    };
  }
  if (errorObj?.status === 429 || msg.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      message:
        "TripSketch is handling too many requests at the moment. Please wait a few seconds and try again.",
    };
  }
  return {
    status: 502,
    message:
      "We couldn't sketch that itinerary right now. Please check the destination spelling and try again in a moment.",
  };
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });

  app.post("/api/itinerary", async (req, res) => {
    const validated = validateInput(req.body);
    if (!validated.ok) {
      return res.status(400).json({ error: validated.error });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error:
          "The Gemini API key is not configured on the server. Please add GEMINI_API_KEY in Settings > Secrets.",
      });
    }

    const input = validated.data;
    const interestsText =
      input.interests.length > 0
        ? input.interests.join(", ")
        : "General local highlights, signature food, and neighborhoods";

    const paceGuide: Record<PaceOption, string> = {
      Relaxed: "1-2 unhurried activities per section (Morning, Afternoon, Evening) with leisurely meals.",
      Balanced: "2 well-paced activities per section (Morning, Afternoon, Evening) including meals.",
      Packed: "2-3 lively activities per section (Morning, Afternoon, Evening) maximizing the day while staying geographically compact.",
    };

    const prompt = [
      `Plan a ${input.days}-day travel itinerary for ${input.destination}.`,
      `Traveller type: ${input.travellerType}.`,
      `Budget level: ${input.budget}.`,
      `Pace: ${input.pace} (${paceGuide[input.pace]}).`,
      `Interests: ${interestsText}.`,
      `Requirements:`,
      `- Produce exactly ${input.days} day entries, each with non-empty morning, afternoon, and evening arrays.`,
      `- Group nearby real places on the same day to minimize transit time.`,
      `- Include authentic breakfast, lunch, and dinner or snack suggestions suited to the ${input.budget} budget and ${input.travellerType} traveller type.`,
      `- Never invent fictional restaurants, museums, or attractions.`,
      `- Use the destination's local currency for all estimatedCostAmount values (per person) and estimatedCostDisplay strings, explicitly indicating they are estimates.`,
      `- Keep each description to 1-2 crisp, informative sentences and each travelTip to one actionable local tip.`,
    ].join("\n");

    try {
      const response = await generateWithRetry(() =>
        ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: prompt,
          config: {
            systemInstruction: SYSTEM_INSTRUCTION,
            responseMimeType: "application/json",
            responseSchema: ITINERARY_RESPONSE_SCHEMA,
          },
        })
      );

      const rawText = (response.text ?? "").trim();
      if (!rawText) {
        throw new Error("Empty model response");
      }

      const parsed = JSON.parse(rawText) as {
        destination?: string;
        summary?: string;
        currencyCode?: string;
        currencySymbol?: string;
        costDisclaimer?: string;
        days?: Array<{
          dayNumber?: number;
          title?: string;
          neighborhoodFocus?: string;
          morning?: Partial<ActivityItem>[];
          afternoon?: Partial<ActivityItem>[];
          evening?: Partial<ActivityItem>[];
        }>;
      };

      if (!Array.isArray(parsed.days) || parsed.days.length === 0) {
        throw new Error("Model returned no itinerary days");
      }

      const currencyCode =
        typeof parsed.currencyCode === "string" && parsed.currencyCode.trim().length === 3
          ? parsed.currencyCode.trim().toUpperCase()
          : "USD";
      const currencySymbol =
        typeof parsed.currencySymbol === "string" && parsed.currencySymbol.trim()
          ? parsed.currencySymbol.trim()
          : "$";

      const days: ItineraryDay[] = parsed.days.slice(0, input.days).map((day, index) => {
        const morning = Array.isArray(day.morning)
          ? day.morning.map((a) => normalizeActivity(a, currencyCode, currencySymbol))
          : [];
        const afternoon = Array.isArray(day.afternoon)
          ? day.afternoon.map((a) => normalizeActivity(a, currencyCode, currencySymbol))
          : [];
        const evening = Array.isArray(day.evening)
          ? day.evening.map((a) => normalizeActivity(a, currencyCode, currencySymbol))
          : [];

        const dailySum =
          Math.round(
            [...morning, ...afternoon, ...evening].reduce(
              (sum, act) => sum + act.estimatedCostAmount,
              0
            ) * 100
          ) / 100;

        return {
          dayNumber: typeof day.dayNumber === "number" ? day.dayNumber : index + 1,
          title:
            typeof day.title === "string" && day.title.trim()
              ? day.title.trim()
              : `Day ${index + 1}`,
          neighborhoodFocus:
            typeof day.neighborhoodFocus === "string" ? day.neighborhoodFocus.trim() : "",
          morning,
          afternoon,
          evening,
          dailyTotalAmount: dailySum,
          dailyTotalDisplay: `${formatCurrencyServer(dailySum, currencyCode, currencySymbol)} est.`,
        };
      });

      const tripSum =
        Math.round(days.reduce((sum, d) => sum + d.dailyTotalAmount, 0) * 100) / 100;

      const itinerary: TripItinerary = {
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
        request: input,
        destination:
          typeof parsed.destination === "string" && parsed.destination.trim()
            ? parsed.destination.trim()
            : input.destination,
        summary: typeof parsed.summary === "string" ? parsed.summary.trim() : "",
        currencyCode,
        currencySymbol,
        costDisclaimer:
          typeof parsed.costDisclaimer === "string" && parsed.costDisclaimer.trim()
            ? parsed.costDisclaimer.trim()
            : `All prices are approximate per-person estimates in ${currencyCode}.`,
        days,
        tripTotalAmount: tripSum,
        tripTotalDisplay: `${formatCurrencyServer(tripSum, currencyCode, currencySymbol)} est.`,
      };

      return res.json({ itinerary });
    } catch (err) {
      console.error("[TripSketch] Failed to generate itinerary:", err);
      const friendly = getFriendlyError(err);
      return res.status(friendly.status).json({ error: friendly.message });
    }
  });

  app.post("/api/place-images", async (req, res) => {
    const body = req.body as {
      destination?: unknown;
      places?: unknown;
    } | null;

    const destination =
      typeof body?.destination === "string" ? body.destination.trim().slice(0, 120) : "";

    if (!destination) {
      return res.status(400).json({ error: "Destination is required." });
    }

    const rawPlaces = Array.isArray(body?.places) ? body.places.slice(0, 35) : [];
    const places = rawPlaces
      .filter(
        (item): item is { key: string; placeName: string; searchQuery?: string } =>
          Boolean(
            item &&
              typeof item === "object" &&
              typeof (item as { key?: unknown }).key === "string" &&
              typeof (item as { placeName?: unknown }).placeName === "string"
          )
      )
      .map((item) => ({
        key: item.key.slice(0, 120),
        placeName: item.placeName.trim().slice(0, 120),
        searchQuery:
          typeof item.searchQuery === "string"
            ? item.searchQuery.trim().slice(0, 140)
            : undefined,
      }));

    try {
      const [destinationImage, resolvedList] = await Promise.all([
        resolveDestinationImage(destination),
        resolveBatchWithConcurrency(places, 6, async (item) => ({
          key: item.key,
          image: await resolvePlaceImage(item.placeName, destination, item.searchQuery),
        })),
      ]);

      const placeImages: Record<string, ResolvedPlaceImage | null> = {};
      for (const entry of resolvedList) {
        placeImages[entry.key] = entry.image;
      }

      return res.json({
        destinationImage,
        placeImages,
      });
    } catch (err) {
      console.error("[TripSketch] Failed to resolve place images:", err);
      return res.json({ destinationImage: null, placeImages: {} });
    }
  });

  app.post("/api/export-pdf", async (req, res) => {
    const body = req.body as { itinerary?: unknown } | null;
    const raw = body?.itinerary as Partial<TripItinerary> | undefined;

    if (
      !raw ||
      typeof raw !== "object" ||
      typeof raw.destination !== "string" ||
      !raw.destination.trim() ||
      !Array.isArray(raw.days) ||
      raw.days.length === 0 ||
      raw.days.length > 7
    ) {
      return res.status(400).json({ error: "Invalid itinerary payload for PDF export." });
    }

    try {
      const pdfBuffer = await generateBrochurePdfBuffer(raw as TripItinerary);
      const slug = raw.destination
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      const filename = `TripSketch-${slug || "itinerary"}-brochure.pdf`;

      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.setHeader("Content-Length", String(pdfBuffer.length));
      return res.send(pdfBuffer);
    } catch (err) {
      console.error("[TripSketch] Failed to export brochure PDF:", err);
      return res.status(500).json({
        error: "Could not create the PDF brochure right now. Please try again.",
      });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`TripSketch server running at http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error("Failed to start TripSketch server:", err);
  process.exit(1);
});
