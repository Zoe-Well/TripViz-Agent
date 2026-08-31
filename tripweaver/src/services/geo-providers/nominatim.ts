/**
 * Nominatim（OpenStreetMap）数据源 —— 兜底用。
 *
 * 没有 AMAP_KEY 时唯一可用的数据源。免费、无需注册，但在这个项目的场景下有
 * 几个已实测的短板，取舍见 ./types.ts 的说明：
 *  - 国内域名被污染，Node 必须挂代理才访问得到
 *  - 中文 POI 收录稀疏（南越王博物院现名旧名都查不到）
 *  - 大范围地点返回多边形几何中心，不是入口（颐和园偏 944m、什刹海偏 1147m）
 *  - 连锁分店不是独立条目，容易命中同品牌别处
 */
import { wgs84ToGcj02 } from "@/lib/coord-transform";
import { GeoHit, GeoProvider } from "./types";
import { createLimiter } from "./rate-limit";

export const NOMINATIM_PROVIDER_NAME = "Nominatim";

const BASE_URL = "https://nominatim.openstreetmap.org";
const MIN_INTERVAL_MS = 1100; // 使用政策：≤1 请求/秒，留 100ms 余量
const REQUEST_TIMEOUT_MS = 8000;

const enqueue = createLimiter(MIN_INTERVAL_MS);

interface NominatimItem {
  lat: string;
  lon: string;
  display_name: string;
}

/** 网络层。成功返回结果数组（可能为空），网络/HTTP 失败抛异常。 */
async function request(query: string): Promise<NominatimItem[]> {
  const url = `${BASE_URL}/search?q=${encodeURIComponent(
    query
  )}&format=json&limit=1&countrycodes=cn`;

  const res = await enqueue(() =>
    fetch(url, {
      headers: {
        // 使用政策要求带可识别的 User-Agent，缺了会被 403
        "User-Agent": "TripWeaver/1.0 (tripweaver.zoewell.cn)",
        "Accept-Language": "zh-CN",
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
  );

  if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
  return res.json();
}

async function lookup(query: string): Promise<GeoHit | null> {
  const data = await request(query);
  if (!data.length) return null;

  const lng = parseFloat(data[0].lon);
  const lat = parseFloat(data[0].lat);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;

  // Nominatim 返回 WGS-84，地图瓦片是 GCJ-02，必须在这里转换。
  // 漏掉这一步就是"位置整体偏几百米"的经典成因。
  return {
    coordinates: wgs84ToGcj02(lng, lat),
    displayName: data[0].display_name,
  };
}

export const nominatimProvider: GeoProvider = {
  name: NOMINATIM_PROVIDER_NAME,

  /**
   * Nominatim 没有独立的城市参数，只能把城市名拼进查询串。
   * 这也是它挡不住跨城误匹配的原因 —— 城市只是提高权重的关键词，不是硬约束，
   * 实测"广州 市中心"照样命中了 35km 外的增城区中新镇。跨城结果只能靠上层的
   * 漂移阈值事后剔除。
   */
  search(name, city) {
    return lookup(`${city} ${name}`.trim());
  },

  searchCity(city) {
    return lookup(city);
  },
};
