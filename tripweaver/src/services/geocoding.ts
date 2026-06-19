/**
 * 地理编码服务 — 使用免费的 Nominatim API
 * 用于校正 AI 生成的坐标
 */
interface GeocodeResult {
  coordinates: [number, number]; // [lng, lat]
  displayName: string;
}

const NOMINATIM_URL = "https://nominatim.openstreetmap.org";

// Rate limit: Nominatim allows 1 req/s
let lastRequestTime = 0;

async function rateLimitedFetch(url: string): Promise<Response> {
  const now = Date.now();
  const wait = Math.max(0, 1100 - (now - lastRequestTime));
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastRequestTime = Date.now();
  return fetch(url, {
    headers: {
      "User-Agent": "TripWeaver/1.0 (tripweaver.zoewell.cn)",
      "Accept-Language": "zh-CN",
    },
  });
}

/**
 * 根据地名和城市反查坐标
 * 优先用于校正 AI 生成的坐标
 */
export async function geocodePlace(
  name: string,
  city: string
): Promise<GeocodeResult | null> {
  try {
    const query = encodeURIComponent(`${city} ${name}`);
    const url = `${NOMINATIM_URL}/search?q=${query}&format=json&limit=1&countrycodes=cn`;

    const res = await rateLimitedFetch(url);
    if (!res.ok) return null;

    const data = (await res.json()) as Array<{
      lat: string;
      lon: string;
      display_name: string;
    }>;

    if (!data.length) return null;

    return {
      coordinates: [parseFloat(data[0].lon), parseFloat(data[0].lat)],
      displayName: data[0].display_name,
    };
  } catch {
    return null;
  }
}

/**
 * 校正行程中所有地点的坐标
 * 对每个 Stop 尝试用 Nominatim 反查真实坐标
 * 如果 Nominatim 结果与 AI 坐标距离 < 2km，采用 Nominatim
 * 否则保留 AI 坐标（可能是小众地点 Nominatim 不认识）
 */
export async function refineCoordinates(
  stops: Array<{ name: string; coordinates: [number, number] }>,
  city: string
): Promise<Array<{ name: string; coordinates: [number, number] }>> {
  const results = await Promise.all(
    stops.map(async (stop) => {
      const geocoded = await geocodePlace(stop.name, city);
      if (!geocoded) return stop;

      // Calculate rough distance (degrees)
      const dLng = Math.abs(geocoded.coordinates[0] - stop.coordinates[0]);
      const dLat = Math.abs(geocoded.coordinates[1] - stop.coordinates[1]);

      // If less than ~0.02 degrees (~2km), use Nominatim (more accurate)
      if (dLng < 0.02 && dLat < 0.02) {
        return { ...stop, coordinates: geocoded.coordinates };
      }

      // Otherwise keep AI coordinates (maybe a specific spot Nominatim missed)
      return stop;
    })
  );

  return results;
}
