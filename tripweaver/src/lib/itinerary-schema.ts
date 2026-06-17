import { z } from "zod";

// ===== Core schemas =====
const stopSchema = z.object({
  name: z.string().min(1),
  type: z.enum(["景点", "餐饮", "购物", "其他"]),
  coordinates: z
    .tuple([z.number(), z.number()])
    .refine(
      ([lng, lat]) => lng >= 73 && lng <= 135 && lat >= 18 && lat <= 54,
      { message: "坐标超出中国大陆范围" }
    ),
  visitDuration: z.string().min(1),
  reason: z.string().min(1),
  transportFromPrevious: z.string().min(1),
  tips: z.string().min(1),
});

const daySchema = z.object({
  dayIndex: z.number().int().min(1),
  theme: z.string().min(1),
  stops: z.array(stopSchema).min(1),
});

const itinerarySchema = z.object({
  city: z.string().min(1),
  days: z.array(daySchema).min(1),
  generalAdvice: z.string().min(1),
});

export const generateRequestSchema = z.object({
  city: z.string().min(1).max(50),
  days: z.number().int().min(1).max(14),
  preferences: z
    .array(z.enum(["美食", "历史", "自然", "购物", "亲子", "夜生活"]))
    .min(1),
  pace: z.enum(["relaxed", "moderate", "intense"]),
});

// ===== Normalize AI output before validation =====
/**
 * Fix common AI output issues:
 *  - day ↔ dayIndex, attractions ↔ stops
 *  - coordinate strings → numbers
 *  - lat/lng swapped (lat outside 73-135 range → swap)
 *  - missing generalAdvice
 */
function normalizeStop(s: Record<string, unknown>): Record<string, unknown> {
  const out = { ...s };

  // Fix type value — AI might use English categories
  const typeMap: Record<string, string> = {
    "scenic": "景点", "restaurant": "餐饮", "shopping": "购物", "other": "其他",
    "自然景观": "景点", "文化古迹": "景点", "历史建筑": "景点", "宗教寺庙": "景点",
    "茶文化体验": "景点", "美食": "餐饮",
  };
  if (typeof out.type === "string" && typeMap[out.type]) {
    out.type = typeMap[out.type];
  }
  if (typeof out.type === "string" && !["景点", "餐饮", "购物", "其他"].includes(out.type)) {
    out.type = "其他";
  }

  // Fix coordinates: strings → numbers, detect lat/lng swap
  let coords = out.coordinates;
  if (Array.isArray(coords) && coords.length >= 2) {
    let lng = Number(coords[0]);
    let lat = Number(coords[1]);
    if (isNaN(lng) || isNaN(lat)) {
      lng = 120; lat = 30; // fallback
    }
    // If first value looks like latitude (> 54 or < 18), swap
    if ((lng > 54 || lng < 18) && lat >= 73 && lat <= 135) {
      [lng, lat] = [lat, lng];
    }
    out.coordinates = [lng, lat];
  }

  // Fix visitDuration: number → string
  if (typeof out.visitDuration === "number") {
    out.visitDuration = `${out.visitDuration}小时`;
  }

  // Ensure string fields
  for (const f of ["reason", "transportFromPrevious", "tips"]) {
    if (!out[f] || typeof out[f] !== "string") {
      out[f] = out[f] ? String(out[f]) : "详情请参考行程建议";
    }
  }

  return out;
}

function normalizeDay(
  d: Record<string, unknown>,
  index: number
): Record<string, unknown> {
  const out = { ...d };

  // Fix dayIndex
  if (out.dayIndex === undefined && out.day !== undefined) {
    out.dayIndex = Number(out.day);
    delete out.day;
  }
  if (out.dayIndex === undefined) {
    out.dayIndex = index + 1;
  }
  if (typeof out.dayIndex === "string") {
    out.dayIndex = Number(out.dayIndex);
  }

  // Fix stops/attractions
  const stopsRaw = (out.stops || out.attractions || out.places || []) as unknown;
  const stopsArr: unknown[] = Array.isArray(stopsRaw) ? stopsRaw : [];
  out.stops = stopsArr.map((s: unknown) =>
    normalizeStop((s as Record<string, unknown>) || {})
  );

  // Fix theme
  if (!out.theme || typeof out.theme !== "string") {
    out.theme = `第${out.dayIndex}天`;
  }

  // Remove old field names
  delete (out as Record<string, unknown>).attractions;
  delete (out as Record<string, unknown>).places;
  delete (out as Record<string, unknown>).day;

  return out;
}

export function normalizeItinerary(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const data = raw as Record<string, unknown>;

  const out: Record<string, unknown> = {};

  // city
  out.city = (data.city as string) || "未知城市";

  // days
  const daysRaw = (data.days || data.itinerary || data.plan || []) as unknown;
  const daysArr: unknown[] = Array.isArray(daysRaw) ? daysRaw : [];
  out.days = daysArr.map((d, i) =>
    normalizeDay((d as Record<string, unknown>) || {}, i)
  );

  // generalAdvice
  out.generalAdvice =
    (data.generalAdvice as string) ||
    (data.advice as string) ||
    "祝旅途愉快！建议提前查看天气和交通信息。";

  return out;
}

// ===== Public validation functions =====
export function validateItinerary(data: unknown) {
  const normalized = normalizeItinerary(data);
  return itinerarySchema.safeParse(normalized);
}

export function validateGenerateRequest(data: unknown) {
  return generateRequestSchema.safeParse(data);
}
