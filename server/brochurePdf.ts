import fs from "node:fs";
import PDFDocument from "pdfkit";
import type { ActivityItem, ItineraryDay, TripItinerary } from "../src/types/itinerary.ts";
import { resolveBatchWithConcurrency } from "./placeImages.ts";

const PAGE_W = 595.28; // A4 width in pt
const PAGE_H = 841.89; // A4 height in pt
const MARGIN_X = 44;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const FOOTER_LIMIT_Y = PAGE_H - 58;

const COLORS = {
  navy: "#1E3A8A",
  blue: "#1D4ED8",
  blueSoft: "#EFF6FF",
  blueBorder: "#DBEAFE",
  canvas: "#F8FAFC",
  white: "#FFFFFF",
  ink: "#0F172A",
  inkMuted: "#475569",
  inkSubtle: "#64748B",
  hairline: "#E2E8F0",
};

const FONT_PATHS = {
  serif: "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf",
  serifBold: "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf",
  sans: "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
  sansBold: "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
  mono: "/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Regular.ttf",
  monoBold: "/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Bold.ttf",
};

interface FontSet {
  serif: string;
  serifBold: string;
  sans: string;
  sansBold: string;
  mono: string;
  monoBold: string;
}

const ALLOWED_IMAGE_HOSTS = new Set([
  "upload.wikimedia.org",
  "thumb.wikimedia.org",
]);

const USER_AGENT = "TripSketch/1.0 (https://tripsketch.app; pdf-brochure)";

function registerFonts(doc: PDFKit.PDFDocument): FontSet {
  const fonts: FontSet = {
    serif: "Times-Roman",
    serifBold: "Times-Bold",
    sans: "Helvetica",
    sansBold: "Helvetica-Bold",
    mono: "Courier",
    monoBold: "Courier-Bold",
  };

  if (fs.existsSync(FONT_PATHS.serif)) {
    doc.registerFont("BrochureSerif", FONT_PATHS.serif);
    fonts.serif = "BrochureSerif";
  }
  if (fs.existsSync(FONT_PATHS.serifBold)) {
    doc.registerFont("BrochureSerifBold", FONT_PATHS.serifBold);
    fonts.serifBold = "BrochureSerifBold";
  }
  if (fs.existsSync(FONT_PATHS.sans)) {
    doc.registerFont("BrochureSans", FONT_PATHS.sans);
    fonts.sans = "BrochureSans";
  }
  if (fs.existsSync(FONT_PATHS.sansBold)) {
    doc.registerFont("BrochureSansBold", FONT_PATHS.sansBold);
    fonts.sansBold = "BrochureSansBold";
  }
  if (fs.existsSync(FONT_PATHS.mono)) {
    doc.registerFont("BrochureMono", FONT_PATHS.mono);
    fonts.mono = "BrochureMono";
  }
  if (fs.existsSync(FONT_PATHS.monoBold)) {
    doc.registerFont("BrochureMonoBold", FONT_PATHS.monoBold);
    fonts.monoBold = "BrochureMonoBold";
  }

  return fonts;
}

function isSupportedPdfImageBuffer(buf: Buffer): boolean {
  if (buf.length < 12) return false;
  // JPEG magic: FF D8 FF
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  // PNG magic: 89 50 4E 47 0D 0A 1A 0A
  const isPng =
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a;
  return isJpeg || isPng;
}

async function fetchSafeImageBuffer(url?: string | null): Promise<Buffer | null> {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return null;
    if (!ALLOWED_IMAGE_HOSTS.has(parsed.hostname)) return null;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": USER_AGENT },
        signal: controller.signal,
      });
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      const buf = Buffer.from(arr);
      if (buf.length > 4 * 1024 * 1024) return null; // Cap at 4MB per image
      return isSupportedPdfImageBuffer(buf) ? buf : null;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

function drawRoundedImage(
  doc: PDFKit.PDFDocument,
  buf: Buffer,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
): boolean {
  try {
    doc.save();
    doc.roundedRect(x, y, w, h, radius).clip();
    doc.image(buf, x, y, { cover: [w, h], align: "center", valign: "center" });
    doc.restore();
    doc
      .save()
      .roundedRect(x, y, w, h, radius)
      .lineWidth(0.5)
      .strokeColor(COLORS.hairline)
      .stroke()
      .restore();
    return true;
  } catch {
    try {
      doc.restore();
    } catch {
      // ignore restore mismatch
    }
    return false;
  }
}

function drawRunningHeader(
  doc: PDFKit.PDFDocument,
  fonts: FontSet,
  destination: string,
  subtitle?: string
): number {
  // Subtle top coastal accent bar
  doc.rect(0, 0, PAGE_W, 4).fill(COLORS.blue);

  const headerY = 22;
  doc
    .font(fonts.serifBold)
    .fontSize(10.5)
    .fillColor(COLORS.ink)
    .text("TripSketch", MARGIN_X, headerY, { lineBreak: false });

  const rightText = subtitle ? `${destination}  ·  ${subtitle}` : destination;
  doc
    .font(fonts.sans)
    .fontSize(8.5)
    .fillColor(COLORS.inkSubtle)
    .text(rightText, MARGIN_X + 90, headerY + 1.5, {
      width: CONTENT_W - 90,
      align: "right",
      lineBreak: false,
      ellipsis: true,
    });

  doc
    .moveTo(MARGIN_X, 42)
    .lineTo(PAGE_W - MARGIN_X, 42)
    .lineWidth(0.75)
    .strokeColor(COLORS.hairline)
    .stroke();

  return 56;
}

function drawCoverPage(
  doc: PDFKit.PDFDocument,
  fonts: FontSet,
  itinerary: TripItinerary,
  coverBuffer: Buffer | null
): void {
  const { request } = itinerary;
  const heroH = 278;

  // Full-bleed brochure cover hero
  if (coverBuffer) {
    try {
      doc.save();
      doc.rect(0, 0, PAGE_W, heroH).clip();
      doc.image(coverBuffer, 0, 0, {
        cover: [PAGE_W, heroH],
        align: "center",
        valign: "center",
      });
      doc.restore();

      // Top dark scrim for masthead legibility
      const topGrad = doc.linearGradient(0, 0, 0, 72);
      topGrad.stop(0, "#0F172A", 0.62).stop(1, "#0F172A", 0);
      doc.rect(0, 0, PAGE_W, 72).fill(topGrad);

      // Bottom deep coastal scrim for editorial destination headline
      const bottomGrad = doc.linearGradient(0, heroH - 155, 0, heroH);
      bottomGrad
        .stop(0, "#0F172A", 0)
        .stop(0.45, "#0F172A", 0.58)
        .stop(1, "#0F172A", 0.86);
      doc.rect(0, heroH - 155, PAGE_W, 155).fill(bottomGrad);
    } catch {
      doc.rect(0, 0, PAGE_W, heroH).fill(COLORS.navy);
    }
  } else {
    doc.rect(0, 0, PAGE_W, heroH).fill(COLORS.navy);
    // Subtle decorative architectural rings on solid navy cover
    doc
      .save()
      .circle(PAGE_W - 60, 70, 120)
      .lineWidth(0.75)
      .strokeColor("#FFFFFF")
      .strokeOpacity(0.12)
      .stroke()
      .circle(PAGE_W - 60, 70, 175)
      .strokeOpacity(0.08)
      .stroke()
      .restore();
  }

  // Masthead inside cover
  doc
    .font(fonts.serifBold)
    .fontSize(13)
    .fillColor(COLORS.white)
    .text("TripSketch", MARGIN_X, 26, { lineBreak: false });

  doc
    .font(fonts.sans)
    .fontSize(8)
    .fillColor("#E2E8F0")
    .text("PERSONAL TRAVEL BROCHURE", MARGIN_X, 29, {
      width: CONTENT_W,
      align: "right",
      characterSpacing: 1.4,
      lineBreak: false,
    });

  // Destination title & metadata at bottom of cover hero
  const metaLine = `${request.days} ${request.days === 1 ? "DAY" : "DAYS"}   ·   ${request.budget.toUpperCase()} BUDGET   ·   ${request.pace.toUpperCase()} PACE   ·   ${request.travellerType.toUpperCase()}`;
  const titleFontSize = itinerary.destination.length > 26 ? 26 : 32;

  doc
    .font(fonts.sansBold)
    .fontSize(8)
    .fillColor("#BFDBFE")
    .text(metaLine, MARGIN_X, heroH - 96, {
      width: CONTENT_W,
      characterSpacing: 0.9,
    });

  doc
    .font(fonts.serifBold)
    .fontSize(titleFontSize)
    .fillColor(COLORS.white)
    .text(itinerary.destination, MARGIN_X, heroH - 76, {
      width: CONTENT_W,
      lineGap: 2,
    });

  let y = heroH + 24;

  // 4-column At-a-Glance brochure strip
  const stripH = 62;
  doc
    .roundedRect(MARGIN_X, y, CONTENT_W, stripH, 10)
    .fillAndStroke(COLORS.canvas, COLORS.hairline);

  const cols = [
    {
      label: "Duration",
      value: `${request.days} ${request.days === 1 ? "Day" : "Days"}`,
      mono: false,
    },
    {
      label: "Travellers",
      value: `${request.travellerType} · ${request.pace}`,
      mono: false,
    },
    {
      label: "Budget Tier",
      value: `${request.budget} (${itinerary.currencyCode})`,
      mono: false,
    },
    {
      label: "Estimated Total",
      value: itinerary.tripTotalDisplay,
      mono: true,
    },
  ];

  const colW = CONTENT_W / 4;
  cols.forEach((col, i) => {
    const cx = MARGIN_X + i * colW;
    if (i > 0) {
      doc
        .moveTo(cx, y + 13)
        .lineTo(cx, y + stripH - 13)
        .lineWidth(0.75)
        .strokeColor(COLORS.hairline)
        .stroke();
    }
    doc
      .font(fonts.sans)
      .fontSize(7.5)
      .fillColor(COLORS.inkSubtle)
      .text(col.label.toUpperCase(), cx + 12, y + 14, {
        width: colW - 20,
        characterSpacing: 0.6,
        lineBreak: false,
      });

    doc
      .font(col.mono ? fonts.monoBold : fonts.sansBold)
      .fontSize(col.mono ? 11.5 : 10.5)
      .fillColor(col.mono ? COLORS.navy : COLORS.ink)
      .text(col.value, cx + 12, y + 30, {
        width: colW - 20,
        ellipsis: true,
        lineBreak: false,
      });
  });

  y += stripH + 24;

  // Editorial overview
  if (itinerary.summary) {
    doc
      .font(fonts.sansBold)
      .fontSize(8.5)
      .fillColor(COLORS.blue)
      .text("TRIP OVERVIEW", MARGIN_X, y, { characterSpacing: 1.1 });
    y += 15;

    doc
      .font(fonts.sans)
      .fontSize(10.5)
      .fillColor(COLORS.inkMuted)
      .text(itinerary.summary, MARGIN_X, y, {
        width: CONTENT_W,
        lineGap: 4,
      });
    y = doc.y + 12;
  }

  if (request.interests.length > 0) {
    doc
      .font(fonts.sansBold)
      .fontSize(8.5)
      .fillColor(COLORS.ink)
      .text("Focus areas: ", MARGIN_X, y, { continued: true })
      .font(fonts.sans)
      .fillColor(COLORS.inkMuted)
      .text(request.interests.join("  ·  "), { width: CONTENT_W });
    y = doc.y + 20;
  } else {
    y += 8;
  }

  // Day-by-Day At a Glance brochure index
  doc
    .moveTo(MARGIN_X, y)
    .lineTo(PAGE_W - MARGIN_X, y)
    .lineWidth(0.75)
    .strokeColor(COLORS.hairline)
    .stroke();
  y += 16;

  doc
    .font(fonts.sansBold)
    .fontSize(8.5)
    .fillColor(COLORS.blue)
    .text("ITINERARY AT A GLANCE", MARGIN_X, y, { characterSpacing: 1.1 });
  y += 18;

  for (const day of itinerary.days) {
    if (y > FOOTER_LIMIT_Y - 68) break;

    const rowStartY = y;
    doc
      .font(fonts.monoBold)
      .fontSize(9)
      .fillColor(COLORS.blue)
      .text(`DAY ${String(day.dayNumber).padStart(2, "0")}`, MARGIN_X, rowStartY + 1, {
        width: 48,
        lineBreak: false,
      });

    const titleW = CONTENT_W - 154;
    doc
      .font(fonts.serifBold)
      .fontSize(11)
      .fillColor(COLORS.ink)
      .text(day.title, MARGIN_X + 54, rowStartY, {
        width: titleW,
        ellipsis: true,
        lineBreak: false,
      });

    if (day.neighborhoodFocus) {
      doc
        .font(fonts.sans)
        .fontSize(8.5)
        .fillColor(COLORS.inkSubtle)
        .text(day.neighborhoodFocus, MARGIN_X + 54, rowStartY + 15, {
          width: titleW,
          ellipsis: true,
          lineBreak: false,
        });
    }

    doc
      .font(fonts.monoBold)
      .fontSize(9.5)
      .fillColor(COLORS.navy)
      .text(day.dailyTotalDisplay, PAGE_W - MARGIN_X - 96, rowStartY + 1, {
        width: 96,
        align: "right",
        lineBreak: false,
      });

    y = rowStartY + (day.neighborhoodFocus ? 32 : 22);
    doc
      .moveTo(MARGIN_X, y)
      .lineTo(PAGE_W - MARGIN_X, y)
      .lineWidth(0.5)
      .strokeColor("#F1F5F9")
      .stroke();
    y += 8;
  }

  // Disclaimer note box at bottom of cover overview
  const noteY = Math.min(y + 8, FOOTER_LIMIT_Y - 46);
  doc
    .roundedRect(MARGIN_X, noteY, CONTENT_W, 34, 8)
    .fillAndStroke(COLORS.blueSoft, COLORS.blueBorder);

  doc
    .font(fonts.sans)
    .fontSize(8.5)
    .fillColor(COLORS.navy)
    .text(itinerary.costDisclaimer, MARGIN_X + 12, noteY + 11, {
      width: CONTENT_W - 24,
      ellipsis: true,
    });
}

function measureActivityHeight(
  doc: PDFKit.PDFDocument,
  fonts: FontSet,
  activity: ActivityItem,
  hasPhoto: boolean
): number {
  const timeColW = 46;
  const photoColW = hasPhoto ? 114 : 0;
  const bodyW = CONTENT_W - timeColW - photoColW;
  const costW = 86;
  const titleW = Math.max(120, bodyW - costW - 8);

  doc.font(fonts.sansBold).fontSize(11);
  const titleH = doc.heightOfString(activity.placeName, { width: titleW });

  let descH = 0;
  if (activity.description) {
    doc.font(fonts.sans).fontSize(9.2);
    descH =
      doc.heightOfString(activity.description, { width: bodyW, lineGap: 2.5 }) + 6;
  }

  let tipH = 0;
  if (activity.travelTip) {
    doc.font(fonts.sans).fontSize(8.5);
    const innerTipH = doc.heightOfString(`Travel tip: ${activity.travelTip}`, {
      width: bodyW - 18,
      lineGap: 2,
    });
    tipH = innerTipH + 14 + 8;
  }

  const textTotalH = titleH + descH + tipH;
  const photoH = hasPhoto ? 78 : 0;
  return Math.max(textTotalH, photoH) + 14;
}

function drawDayPages(
  doc: PDFKit.PDFDocument,
  fonts: FontSet,
  itinerary: TripItinerary,
  day: ItineraryDay,
  imageMap: Map<string, Buffer>
): void {
  doc.addPage();
  let y = drawRunningHeader(
    doc,
    fonts,
    itinerary.destination,
    `Day ${day.dayNumber} of ${itinerary.days.length}`
  );

  // Day brochure header block
  const kicker = day.neighborhoodFocus
    ? `DAY ${String(day.dayNumber).padStart(2, "0")}   ·   ${day.neighborhoodFocus}`
    : `DAY ${String(day.dayNumber).padStart(2, "0")}`;

  doc
    .font(fonts.monoBold)
    .fontSize(8.5)
    .fillColor(COLORS.blue)
    .text(kicker, MARGIN_X, y, { width: CONTENT_W - 115 });

  doc
    .font(fonts.sans)
    .fontSize(7.5)
    .fillColor(COLORS.inkSubtle)
    .text("DAILY TOTAL", PAGE_W - MARGIN_X - 110, y, {
      width: 110,
      align: "right",
      characterSpacing: 0.6,
      lineBreak: false,
    });

  doc
    .font(fonts.monoBold)
    .fontSize(13)
    .fillColor(COLORS.navy)
    .text(day.dailyTotalDisplay, PAGE_W - MARGIN_X - 110, y + 12, {
      width: 110,
      align: "right",
      lineBreak: false,
    });

  doc
    .font(fonts.serifBold)
    .fontSize(20)
    .fillColor(COLORS.ink)
    .text(day.title, MARGIN_X, y + 15, {
      width: CONTENT_W - 120,
      lineGap: 2,
    });

  y = Math.max(doc.y, y + 36) + 12;

  doc
    .moveTo(MARGIN_X, y)
    .lineTo(PAGE_W - MARGIN_X, y)
    .lineWidth(1)
    .strokeColor(COLORS.hairline)
    .stroke();
  y += 16;

  const sections: Array<{ label: string; items: ActivityItem[] }> = [
    { label: "Morning", items: day.morning },
    { label: "Afternoon", items: day.afternoon },
    { label: "Evening", items: day.evening },
  ];

  for (const section of sections) {
    if (section.items.length === 0) continue;

    // Ensure section heading + first item stay together on the same page
    const firstImg = section.items[0]?.imageUrl
      ? imageMap.get(section.items[0].imageUrl) ?? null
      : null;
    const firstItemH = measureActivityHeight(
      doc,
      fonts,
      section.items[0],
      Boolean(firstImg)
    );

    if (y + 24 + firstItemH > FOOTER_LIMIT_Y) {
      doc.addPage();
      y = drawRunningHeader(
        doc,
        fonts,
        itinerary.destination,
        `Day ${day.dayNumber} (continued)`
      );
    }

    // Editorial section header with hairline rule
    doc
      .font(fonts.sansBold)
      .fontSize(9.5)
      .fillColor(COLORS.blue)
      .text(section.label.toUpperCase(), MARGIN_X, y, {
        characterSpacing: 1.1,
        lineBreak: false,
      });

    const labelW = doc.widthOfString(section.label.toUpperCase(), {
      characterSpacing: 1.1,
    });
    doc
      .moveTo(MARGIN_X + labelW + 10, y + 4.5)
      .lineTo(PAGE_W - MARGIN_X, y + 4.5)
      .lineWidth(0.5)
      .strokeColor(COLORS.hairline)
      .stroke();

    y += 19;

    for (const activity of section.items) {
      const photoBuf = activity.imageUrl ? imageMap.get(activity.imageUrl) ?? null : null;
      const neededH = measureActivityHeight(doc, fonts, activity, Boolean(photoBuf));

      if (y + neededH > FOOTER_LIMIT_Y) {
        doc.addPage();
        y = drawRunningHeader(
          doc,
          fonts,
          itinerary.destination,
          `Day ${day.dayNumber} · ${section.label}`
        );
      }

      const startY = y;
      const timeColW = 46;
      const photoW = 102;
      const photoH = 76;
      const photoGap = 12;
      const bodyX = MARGIN_X + timeColW;
      const bodyW = CONTENT_W - timeColW - (photoBuf ? photoW + photoGap : 0);
      const costW = 86;
      const titleW = Math.max(120, bodyW - costW - 8);

      // Left tabular time
      doc
        .font(fonts.mono)
        .fontSize(9)
        .fillColor(COLORS.inkSubtle)
        .text(activity.time, MARGIN_X, startY + 1.5, {
          width: timeColW - 6,
          lineBreak: false,
        });

      // Right-aligned activity cost
      doc
        .font(fonts.monoBold)
        .fontSize(9)
        .fillColor(COLORS.navy)
        .text(activity.estimatedCostDisplay, bodyX + bodyW - costW, startY + 1.5, {
          width: costW,
          align: "right",
          lineBreak: false,
        });

      // Place title
      doc
        .font(fonts.sansBold)
        .fontSize(11)
        .fillColor(COLORS.ink)
        .text(activity.placeName, bodyX, startY, {
          width: titleW,
        });

      let textY = doc.y + 4;

      // Description
      if (activity.description) {
        doc
          .font(fonts.sans)
          .fontSize(9.2)
          .fillColor(COLORS.inkMuted)
          .text(activity.description, bodyX, textY, {
            width: bodyW,
            lineGap: 2.5,
          });
        textY = doc.y + 7;
      }

      // Soft whisper-blue travel tip callout
      if (activity.travelTip) {
        doc.font(fonts.sans).fontSize(8.5);
        const tipText = `Travel tip: ${activity.travelTip}`;
        const innerTipH = doc.heightOfString(tipText, {
          width: bodyW - 18,
          lineGap: 2,
        });
        const boxH = innerTipH + 12;

        doc
          .roundedRect(bodyX, textY, bodyW, boxH, 6)
          .fillAndStroke(COLORS.blueSoft, COLORS.blueBorder);

        doc
          .font(fonts.sansBold)
          .fontSize(8.5)
          .fillColor(COLORS.navy)
          .text("Travel tip: ", bodyX + 9, textY + 6, {
            width: bodyW - 18,
            lineGap: 2,
            continued: true,
          })
          .font(fonts.sans)
          .fillColor("#334155")
          .text(activity.travelTip, {
            width: bodyW - 18,
            lineGap: 2,
          });

        textY += boxH + 4;
      }

      // Optional right-aligned place photo
      let photoBottom = startY;
      if (photoBuf) {
        const photoX = PAGE_W - MARGIN_X - photoW;
        const drawn = drawRoundedImage(doc, photoBuf, photoX, startY, photoW, photoH, 7);
        if (drawn) {
          photoBottom = startY + photoH;
        }
      }

      y = Math.max(textY, photoBottom) + 14;
    }

    y += 4;
  }
}

export async function generateBrochurePdfBuffer(
  itinerary: TripItinerary
): Promise<Buffer> {
  // Collect all unique safe Wikimedia URLs to fetch in parallel on the server
  const urlsToFetch = new Set<string>();
  if (itinerary.destinationImageUrl) {
    urlsToFetch.add(itinerary.destinationImageUrl);
  }
  for (const day of itinerary.days) {
    for (const act of [...day.morning, ...day.afternoon, ...day.evening]) {
      if (act.imageUrl) {
        urlsToFetch.add(act.imageUrl);
      }
    }
  }

  const fetchedEntries = await resolveBatchWithConcurrency(
    Array.from(urlsToFetch),
    6,
    async (url) => ({
      url,
      buffer: await fetchSafeImageBuffer(url),
    })
  );

  const imageMap = new Map<string, Buffer>();
  for (const entry of fetchedEntries) {
    if (entry.buffer) {
      imageMap.set(entry.url, entry.buffer);
    }
  }

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
      bufferPages: true,
      info: {
        Title: `TripSketch — ${itinerary.destination}`,
        Author: "TripSketch",
        Subject: `${itinerary.days.length}-day travel itinerary brochure for ${itinerary.destination}`,
      },
    });

    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const fonts = registerFonts(doc);
    const coverBuffer = itinerary.destinationImageUrl
      ? imageMap.get(itinerary.destinationImageUrl) ?? null
      : null;

    // Page 1: Editorial brochure cover & trip overview
    drawCoverPage(doc, fonts, itinerary, coverBuffer);

    // Pages 2..N: One crafted brochure page per day
    for (const day of itinerary.days) {
      drawDayPages(doc, fonts, itinerary, day, imageMap);
    }

    // Add consistent subtle page footers across all pages
    const pageRange = doc.bufferedPageRange();
    const totalPages = pageRange.count;
    for (let i = 0; i < totalPages; i++) {
      doc.switchToPage(pageRange.start + i);
      const lineY = PAGE_H - 38;
      doc
        .moveTo(MARGIN_X, lineY)
        .lineTo(PAGE_W - MARGIN_X, lineY)
        .lineWidth(0.5)
        .strokeColor(COLORS.hairline)
        .stroke();

      doc
        .font(fonts.sans)
        .fontSize(7.5)
        .fillColor(COLORS.inkSubtle)
        .text(
          `TripSketch  ·  ${itinerary.destination}  ·  Estimates in ${itinerary.currencyCode}`,
          MARGIN_X,
          lineY + 10,
          { width: CONTENT_W - 80, ellipsis: true, lineBreak: false }
        );

      doc
        .font(fonts.mono)
        .fontSize(7.5)
        .fillColor(COLORS.inkSubtle)
        .text(`Page ${i + 1} of ${totalPages}`, PAGE_W - MARGIN_X - 75, lineY + 10, {
          width: 75,
          align: "right",
          lineBreak: false,
        });
    }

    doc.end();
  });
}
