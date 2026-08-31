/**
 * 高德（AutoNavi）数据源 —— 首选。
 *
 * 用的是 **POI 搜索**（/v3/place/text），不是地理编码（/v3/geocode/geo）。
 * 后者是"结构化地址 → 坐标"，拿"颐和园"这种 POI 名去喂效果很差；前者才是按名字找地点。
 * 只有查城市中心时才用地理编码接口 —— 那确实是个行政区名，不是 POI。
 *
 * 相比 Nominatim 的三个结构性优势：
 *  1. 原生返回 GCJ-02，和 MapView 已经在用的高德瓦片天生对齐，不需要坐标转换
 *  2. 国内直连，不需要代理（Node 的 fetch 不读 HTTP_PROXY 那一整类问题就此消失）
 *  3. 中文 POI 完整，连锁分店"四季民福烤鸭店(故宫店)"本身就是一条独立 POI
 *
 * 需要 AMAP_KEY，且必须是「Web服务」类型的 key —— Web端(JS API) 的 key
 * 调不了 restapi.amap.com。key 只能留在服务端，绝不可进客户端 bundle。
 */
import { GeoProvider, ProviderDisabledError } from "./types";
import { createLimiter } from "./rate-limit";

export const AMAP_PROVIDER_NAME = "高德";

const POI_URL = "https://restapi.amap.com/v3/place/text";
const GEOCODE_URL = "https://restapi.amap.com/v3/geocode/geo";
const REQUEST_TIMEOUT_MS = 8000;

/**
 * 请求间隔。高德的 QPS 上限比 Nominatim 的 1 req/s 高得多，但具体额度随实名状态
 * 和套餐变化，写死一个乐观值会撞 CUQPS 限制。350ms（≈2.9 req/s）是个保守起点，
 * 真撞上了下面的退避重试会兜住。相比 1100ms，13 个地点能省下约 10 秒。
 */
const MIN_INTERVAL_MS = 350;

/** QPS 超限是瞬时故障，退避重试即可；重试用完才算真失败。 */
const QPS_RETRIES = 2;
const QPS_BACKOFF_MS = 1200;

const enqueue = createLimiter(MIN_INTERVAL_MS);

/**
 * 高德 v3 的 JSON 有个坑：**空字段返回的是空数组 []，不是空字符串**。
 * 所以每个字段都得先收窄成 string 才能安全使用，否则 poi.address 可能是个数组，
 * 拼进日志会变成看不懂的东西。
 */
function amapStr(v: unknown): string {
  return typeof v === "string" ? v : "";
}

/** 解析 "116.397029,39.917839" → [116.397029, 39.917839]，非法返回 null。 */
function parseLocation(v: unknown): [number, number] | null {
  const s = amapStr(v);
  if (!s) return null;
  const [lngStr, latStr] = s.split(",");
  const lng = parseFloat(lngStr);
  const lat = parseFloat(latStr);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
  return [lng, lat];
}

/**
 * 错误分类按 info 字符串**子串**匹配，不按 infocode 数字枚举。
 * 高德的错误码会增补，硬编码一份枚举迟早漏掉新的；子串匹配对同类新增天然兼容。
 */
function isQuotaOrKeyFatal(info: string): boolean {
  return (
    info.includes("INVALID_USER") || // key 无效、类型不对
    info.includes("OVER_LIMIT") || // 日/时配额耗尽
    info.includes("NOT_ENOUGH_QUOTA") ||
    info.includes("INSUFFICIENT_PRIVILEGES") // key 没开这个接口的权限
  );
}

function isTransientQps(info: string): boolean {
  return info.includes("CUQPS") || info.includes("TOO_FREQUENT");
}

/** 把高德的错误码翻译成能直接照着排查的话，别让人拿着 INVALID_USER_KEY 去搜。 */
function explainFatal(info: string): string {
  if (info.includes("INVALID_USER") || info.includes("INSUFFICIENT_PRIVILEGES")) {
    return `${info} —— AMAP_KEY 无效或类型不对。restapi.amap.com 只认「Web服务」类型的 key，Web端(JS API) 的 key 在这里会被拒`;
  }
  if (info.includes("OVER_LIMIT") || info.includes("NOT_ENOUGH_QUOTA")) {
    return `${info} —— 高德配额已用完，等配额重置或去控制台查用量`;
  }
  return info;
}

async function amapGet(
  url: string,
  params: Record<string, string>,
  key: string
): Promise<Record<string, unknown>> {
  const qs = new URLSearchParams({ ...params, key, output: "json" });

  for (let attempt = 0; ; attempt++) {
    const res = await enqueue(() =>
      fetch(`${url}?${qs}`, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
    );
    if (!res.ok) throw new Error(`高德 HTTP ${res.status}`);

    const body = (await res.json()) as Record<string, unknown>;
    // 高德失败时**也是 HTTP 200**，只体现在 status 字段上。
    // 只看 res.ok 会把"key 无效"当成成功，然后在下面解析出空结果，
    // 表现成"这个地点查不到"—— 排查方向会完全被带偏。
    if (body.status === "1") return body;

    const info = amapStr(body.info) || "UNKNOWN_ERROR";
    if (isTransientQps(info) && attempt < QPS_RETRIES) {
      await new Promise((r) => setTimeout(r, QPS_BACKOFF_MS * (attempt + 1)));
      continue;
    }
    if (isQuotaOrKeyFatal(info)) {
      throw new ProviderDisabledError(explainFatal(info));
    }
    throw new Error(`高德返回 ${info}`);
  }
}

export function createAmapProvider(key: string): GeoProvider {
  return {
    name: AMAP_PROVIDER_NAME,

    async search(name, city) {
      const body = await amapGet(
        POI_URL,
        {
          keywords: name,
          city,
          // 把结果锁死在指定城市内，从请求层就掐掉"广州 市中心 → 增城区中新镇"
          // 那一类跨城误匹配。Nominatim 没有这个参数，只能靠事后的漂移阈值剔除。
          citylimit: "true",
          offset: "1",
          page: "1",
          // entr_location（入口坐标）只有 extensions=all 才返回
          extensions: "all",
        },
        key
      );

      const pois = Array.isArray(body.pois) ? body.pois : [];
      const poi = pois[0] as Record<string, unknown> | undefined;
      if (!poi) return null;

      // 大型景区的 location 是园区代表点，entr_location 才是游客真正要去的入口。
      // Nominatim 在这里只能给多边形几何中心（实测颐和园偏 944m、北大偏 787m、
      // 什刹海偏 1147m），这个字段正是那个问题的解 —— 有就优先用，没有退回 location。
      const coordinates =
        parseLocation(poi.entr_location) ?? parseLocation(poi.location);
      if (!coordinates) return null;

      const label = [amapStr(poi.name), amapStr(poi.adname), amapStr(poi.address)]
        .filter(Boolean)
        .join(" ");
      return { coordinates, displayName: label || name };
    },

    async searchCity(city) {
      // 城市是行政区名而不是 POI，这里才该用地理编码接口
      const body = await amapGet(GEOCODE_URL, { address: city }, key);
      const list = Array.isArray(body.geocodes) ? body.geocodes : [];
      const first = list[0] as Record<string, unknown> | undefined;
      if (!first) return null;

      const coordinates = parseLocation(first.location);
      if (!coordinates) return null;
      return {
        coordinates,
        displayName: amapStr(first.formatted_address) || city,
      };
    },
  };
}
