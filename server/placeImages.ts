export interface ResolvedPlaceImage {
  url: string;
  attribution: string;
}

const USER_AGENT = "TripSketch/1.0 (https://tripsketch.app; travel-itinerary-planner)";
const CACHE_LIMIT = 400;
const imageCache = new Map<string, ResolvedPlaceImage | null>();

const EXCLUDED_IMAGE_PATTERNS =
  /(\.svg|flag_of|coat_of_arms|locator|location_map|relief_map|district_map|blank_map|logo|emblem|seal_of|insignia|wordmark|signature|icon_|pictogram|diagram|chart|graph|map_of|plan_of|blueprint|floorplan|route_map)/i;

const ALLOWED_IMAGE_HOSTS = new Set([
  "upload.wikimedia.org",
  "thumb.wikimedia.org",
]);

function isSafeWikimediaPhotoUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    if (!ALLOWED_IMAGE_HOSTS.has(parsed.hostname)) return false;
    const lowerPath = parsed.pathname.toLowerCase();
    if (EXCLUDED_IMAGE_PATTERNS.test(lowerPath)) return false;
    if (lowerPath.endsWith(".svg") || lowerPath.endsWith(".ogg") || lowerPath.endsWith(".webm")) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function setCached(key: string, value: ResolvedPlaceImage | null): void {
  if (imageCache.size >= CACHE_LIMIT) {
    const firstKey = imageCache.keys().next().value;
    if (firstKey !== undefined) {
      imageCache.delete(firstKey);
    }
  }
  imageCache.set(key, value);
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 3500): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length >= 3 && !STOP_WORDS.has(token));
}

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "near",
  "city",
  "tour",
  "visit",
  "lunch",
  "dinner",
  "breakfast",
  "coffee",
  "walk",
  "stroll",
  "explore",
  "local",
  "evening",
  "morning",
  "afternoon",
]);

function isRelevantTitle(pageTitle: string, placeName: string, city: string): boolean {
  const titleTokens = new Set(tokenize(pageTitle));
  if (titleTokens.size === 0) return false;

  const placeTokens = tokenize(placeName);
  const cityTokens = tokenize(city);

  let placeMatches = 0;
  for (const token of placeTokens) {
    if (
      titleTokens.has(token) ||
      Array.from(titleTokens).some((t) => t.includes(token) || token.includes(t))
    ) {
      placeMatches++;
    }
  }

  if (placeMatches >= 1) return true;

  // Allow strong city match only when querying the destination itself
  if (placeName.trim().toLowerCase() === city.trim().toLowerCase()) {
    return cityTokens.some((token) => titleTokens.has(token));
  }

  return false;
}

interface WikiPageEntry {
  pageid?: number;
  title?: string;
  index?: number;
  thumbnail?: {
    source?: string;
    width?: number;
    height?: number;
  };
}

interface WikiQueryResponse {
  query?: {
    pages?: Record<string, WikiPageEntry>;
  };
}

async function searchWikipediaImage(
  query: string,
  placeName: string,
  city: string,
  thumbSize: number
): Promise<ResolvedPlaceImage | null> {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    generator: "search",
    gsrsearch: query,
    gsrlimit: "4",
    prop: "pageimages",
    piprop: "thumbnail",
    pithumbsize: String(thumbSize),
    pilicense: "any",
  });

  const data = await fetchJsonWithTimeout<WikiQueryResponse>(
    `https://en.wikipedia.org/w/api.php?${params.toString()}`
  );
  const pages = Object.values(data?.query?.pages ?? {}).sort(
    (a, b) => (a.index ?? 99) - (b.index ?? 99)
  );

  for (const page of pages) {
    const src = page.thumbnail?.source;
    const width = page.thumbnail?.width ?? 0;
    const height = page.thumbnail?.height ?? 0;
    if (!src || !page.title) continue;
    if (width < 220 || height < 140) continue;
    if (!isSafeWikimediaPhotoUrl(src)) continue;
    if (!isRelevantTitle(page.title, placeName, city)) continue;

    return {
      url: src,
      attribution: `Wikipedia · ${page.title}`,
    };
  }

  return null;
}

interface CommonsPageEntry {
  title?: string;
  index?: number;
  imageinfo?: Array<{
    thumburl?: string;
    mime?: string;
    thumbwidth?: number;
    thumbheight?: number;
  }>;
}

interface CommonsQueryResponse {
  query?: {
    pages?: Record<string, CommonsPageEntry>;
  };
}

async function searchCommonsImage(
  query: string,
  thumbSize: number
): Promise<ResolvedPlaceImage | null> {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    generator: "search",
    gsrnamespace: "6",
    gsrsearch: `${query} filetype:bitmap`,
    gsrlimit: "4",
    prop: "imageinfo",
    iiprop: "url|mime|size",
    iiurlwidth: String(thumbSize),
  });

  const data = await fetchJsonWithTimeout<CommonsQueryResponse>(
    `https://commons.wikimedia.org/w/api.php?${params.toString()}`
  );
  const pages = Object.values(data?.query?.pages ?? {}).sort(
    (a, b) => (a.index ?? 99) - (b.index ?? 99)
  );

  for (const page of pages) {
    const info = page.imageinfo?.[0];
    if (!info?.thumburl) continue;
    if (info.mime !== "image/jpeg" && info.mime !== "image/webp" && info.mime !== "image/png") {
      continue;
    }
    const w = info.thumbwidth ?? 0;
    const h = info.thumbheight ?? 0;
    if (w < 240 || h < 150) continue;
    // Prefer landscape or near-square photos for cards
    if (h > w * 1.45) continue;
    if (!isSafeWikimediaPhotoUrl(info.thumburl)) continue;

    return {
      url: info.thumburl,
      attribution: "Wikimedia Commons",
    };
  }

  return null;
}

export async function resolveDestinationImage(
  destination: string
): Promise<ResolvedPlaceImage | null> {
  const trimmed = destination.trim();
  if (!trimmed) return null;
  const cacheKey = `dest::${trimmed.toLowerCase()}`;
  if (imageCache.has(cacheKey)) {
    return imageCache.get(cacheKey) ?? null;
  }

  const cityOnly = trimmed.split(",")[0]?.trim() || trimmed;
  let result = await searchWikipediaImage(trimmed, cityOnly, cityOnly, 1200);
  if (!result && cityOnly !== trimmed) {
    result = await searchWikipediaImage(cityOnly, cityOnly, cityOnly, 1200);
  }
  if (!result) {
    result = await searchCommonsImage(`${cityOnly} skyline cityscape`, 1200);
  }

  setCached(cacheKey, result);
  return result;
}

export async function resolvePlaceImage(
  placeName: string,
  destination: string,
  searchQuery?: string
): Promise<ResolvedPlaceImage | null> {
  const cleanPlace = placeName.trim();
  const cityOnly = destination.split(",")[0]?.trim() || destination.trim();
  const cleanHint = searchQuery?.trim() || "";
  if (!cleanPlace) return null;

  const cacheKey = `place::${(cleanHint || cleanPlace).toLowerCase()}::${cityOnly.toLowerCase()}`;
  if (imageCache.has(cacheKey)) {
    return imageCache.get(cacheKey) ?? null;
  }

  const primaryQuery = cleanHint || `${cleanPlace} ${cityOnly}`;
  let result = await searchWikipediaImage(primaryQuery, cleanPlace, cityOnly, 640);

  if (!result && cleanHint && cleanHint.toLowerCase() !== cleanPlace.toLowerCase()) {
    result = await searchWikipediaImage(`${cleanPlace} ${cityOnly}`, cleanPlace, cityOnly, 640);
  }

  if (!result) {
    result = await searchCommonsImage(`${cleanPlace} ${cityOnly}`, 640);
  }

  setCached(cacheKey, result);
  return result;
}

export async function resolveBatchWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function runWorker() {
    while (nextIndex < items.length) {
      const current = nextIndex++;
      results[current] = await worker(items[current]);
    }
  }

  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    () => runWorker()
  );
  await Promise.all(workers);
  return results;
}
