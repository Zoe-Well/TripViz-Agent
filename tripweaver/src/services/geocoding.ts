/**
 * 地理编码服务 —— 按地点名查真实坐标，替换 AI"背"出来的估算坐标。
 *
 * 为什么需要它：语言模型给出的坐标是记忆里的近似值，通常偏差几百米到几公里，
 * 而且它算不出 GCJ-02 偏移。所以流程是：
 *   AI 只负责给地点名 → 数据源按名字查真实坐标 → 统一成 GCJ-02 交给地图。
 *
 * 数据源本身在 ./geo-providers 里：配了 AMAP_KEY 走高德，没配退回 Nominatim。
 * 本文件只负责数据源之上的判断 —— 查询变体、漂移校验、缓存、熔断、统计。
 */
import { Itinerary } from "@/lib/types";
import { distanceMeters } from "@/lib/coord-transform";
import { GeoProvider, ProviderDisabledError } from "./geo-providers/types";
import { AMAP_PROVIDER_NAME, createAmapProvider } from "./geo-providers/amap";
import { nominatimProvider } from "./geo-providers/nominatim";

export interface GeocodeResult {
  /** [经度, 纬度]，GCJ-02。坐标系转换已在 provider 内部完成。 */
  coordinates: [number, number];
  displayName: string;
  /**
   * 高可信 = 用地点全名查到 **且** 括号里的分店/展区限定在返回名里得到确认。
   * 低可信的结果走更严的漂移阈值，见 MAX_DRIFT_FALLBACK_M。
   */
  trusted: boolean;
  /** 判为低可信的原因，只用于日志 —— 否则"为什么这个点被拒了"无从追查 */
  distrustReason?: string;
  /** 命中的数据源名，只用于日志 —— 让"这个坐标是谁给的"可追溯 */
  provider: string;
}

const MAX_CONSECUTIVE_FAILURES = 3; // 连续失败就熔断，不再拖慢整个请求

/**
 * 地理编码结果与 AI 原坐标的最大容许距离。
 *
 * 分工是这样的：AI 大致知道地点在城市的哪个方位（实测偏差 0.3~1.5km），但算不出
 * 精确坐标；数据源知道精确坐标，但模糊匹配可能命中同名的别处 —— 实测 Nominatim
 * 查"广州 市中心"命中 35km 外的增城区中新镇，查"广州 北京路步行街"命中一家
 * 叫"华悦公寓(广州北京路步行街店)"的公寓。
 *
 * 所以：AI 坐标做粗定位，地理编码做精定位。两者相距超过阈值就说明至少有一个错得
 * 很远，而我们无法判断是哪一个 —— 这时保守保留 AI 坐标。
 *
 * 注意这两个阈值是拿 Nominatim 的实测数据校准的。高德用 citylimit=true 在请求层
 * 就挡掉了跨城误匹配，对它来说这更像安全网而不是主要防线。真出现高德结果被拒的
 * 日志，说明要么 AI 那个坐标错得离谱、要么阈值该调 —— 别默默改数，先看日志。
 */
const MAX_DRIFT_FROM_AI_M = 5_000;

/**
 * 低可信命中的收紧阈值。两种情况会走到这里：
 *
 *  - **退化查了主名**：去掉括号等于主动丢掉区分信息，命中别处的概率明显上升。
 *    实测"四季民福烤鸭店（故宫店）"退成"四季民福烤鸭店"后跳到 3.9km 外的另一家
 *    分店，在 5km 门槛下会被当成有效校正采纳 —— 比不校正更糟。
 *  - **命中的是另一家分店**：AI 编出不存在的分店名时，数据源会返回同城别的分店。
 *    实测"点都德（越秀店）"在高德命中"点都德(星寰店)"，3km 外。
 *
 * 两种都是"名字已经对不上了"，所以门槛跟着收紧，宁可保留 AI 的粗坐标。
 */
const MAX_DRIFT_FALLBACK_M = 1_500;

/** 一次校正的统计。存在的意义是让"静默降级"变得可见 —— 见文件底部的日志。 */
export interface RefineStats {
  total: number;
  corrected: number; // 采纳了地理编码结果
  notFound: number; // 服务正常，但库里没有这个地点
  rejected: number; // 查到了，但离 AI 坐标太远，无法判断谁对
  failed: number; // 网络/服务失败
  unreachable: boolean; // 熔断 = 所有数据源都不可用，坐标基本没被校正
}

/**
 * 数据源优先级。高德在前，因为它同时解掉了 Nominatim 的四个硬伤：国内直连、
 * 中文 POI 完整、连锁分店是独立条目、原生 GCJ-02。Nominatim 留作兜底 ——
 * 没有 AMAP_KEY 也要能跑，否则别人克隆这个仓库就直接用不了。
 *
 * 每次调用都重新读 env，不在模块加载时固化：否则"刚加上 key"和"模块已加载"
 * 撞在一起时会得出没配 key 的错误结论。
 */
function providerChain(): GeoProvider[] {
  const key = process.env.AMAP_KEY?.trim();
  return key
    ? [createAmapProvider(key), nominatimProvider]
    : [nominatimProvider];
}

/**
 * 本进程内已判定永久不可用的数据源（key 无效、配额耗尽）。
 * 这类问题重试没有意义，标记后整个进程都不再尝试它，重启即清空。
 */
const disabled = new Set<string>();

/** 查询结果缓存。key = `${city}|${name}`，null 表示"查过但没搜到"，不重复查。 */
const cache = new Map<string, GeocodeResult | null>();

/**
 * 查询变体，按可信度从高到低。
 *
 * AI 给的名字常带括号限定，但括号里的东西有两种性质完全相反的情况：
 *
 *  - **连锁分店标识**（"四季民福烤鸭店（故宫店）"、"护国寺小吃店（护国寺总店）"）：
 *    括号是唯一的区分信息，去掉就会命中同品牌的其他分店。实测去掉后分别跳到
 *    3.9km 和 8.1km 外，比不校正更糟。所以这类**不做退化**。
 *  - **展区/馆区限定**（"南越王博物院（王墓展区）"）：括号是噪声，全名查不到、
 *    主名却可能查到，这类才值得退一步再查一次。
 *
 * 判据用括号内是否含"店"字 —— 粗糙但覆盖了实测遇到的两类。全角（）半角()都处理。
 *
 * 这个阶梯主要是给 Nominatim 用的。高德库里分店名本身就是独立 POI，通常第一个
 * 变体就命中，走不到退化那一步。
 */
function queryVariants(name: string): string[] {
  const variants = [name];
  const inner = name.match(/[（(]([^）)]*)[）)]/)?.[1] ?? "";
  if (inner && !inner.includes("店")) {
    const base = name.replace(/[（(][^）)]*[）)]/g, "").trim();
    if (base && base !== name) variants.push(base);
  }
  return variants;
}

/**
 * 返回的名字和我们查的是不是同一家分店。
 *
 * 连锁店最容易在这里出问题：AI 会编出不存在的分店名（实测"点都德（越秀店）"），
 * 数据源就退而返回同城另一家分店（高德实测返回"点都德(星寰店)"）——
 * status 正常、区县也对、citylimit 也拦不住，从响应上看毫无异常，
 * 只有拿名字对一下才看得出换了地方。
 *
 * 判据：查询名括号里的内容必须出现在返回名里。这里对的是拼好的 displayName
 * （含区县和地址），理论上地址串里恰好出现分店名会漏判，但那只是退回现有行为，
 * 不会造成更坏的结果。
 */
function sameBranch(queried: string, returned: string): boolean {
  const inner = queried.match(/[（(]([^）)]*)[）)]/)?.[1]?.trim();
  if (!inner) return true; // 查询名没有括号限定，无从判断，按可信处理
  return returned.includes(inner);
}

/**
 * 单点地理编码：按优先级逐个问数据源，第一个能给出结果的说话。
 *
 * 搜到返回结果，服务正常但库里没有返回 null，所有数据源都故障才抛异常。
 * 区分后两种很重要 —— 没搜到是正常的（小众地点），故障才该触发熔断。
 */
async function resolveOrThrow(
  name: string,
  city: string
): Promise<GeocodeResult | null> {
  const cacheKey = `${city}|${name}`;
  if (cache.has(cacheKey)) return cache.get(cacheKey) ?? null;

  const variants = queryVariants(name);
  let lastError: Error | null = null;
  let tried = 0;

  for (const provider of providerChain()) {
    if (disabled.has(provider.name)) continue;
    tried++;

    try {
      for (const [i, variant] of variants.entries()) {
        const hit = await provider.search(variant, city);
        if (!hit) continue;

        // 两种降级各自独立：退化查了主名，或者命中的是另一家分店。
        // 任意一种成立就走更严的漂移阈值。
        const usedFallbackName = i > 0;
        const branchMatches = sameBranch(variant, hit.displayName);
        const result: GeocodeResult = {
          coordinates: hit.coordinates,
          displayName: hit.displayName,
          trusted: !usedFallbackName && branchMatches,
          distrustReason: usedFallbackName
            ? "主名退化查询"
            : branchMatches
            ? undefined
            : "分店名与查询不一致",
          provider: provider.name,
        };
        cache.set(cacheKey, result);
        return result;
      }

      // 这个数据源工作正常，只是库里没有这个地点 —— 故意**不**再问下一个。
      // 高德的中文 POI 比 OSM 完整，它都没有的名字，换 Nominatim 基本只会触发
      // 模糊匹配命中别处：那是拿"错坐标"换"有坐标"，比老实承认查不到更糟。
      cache.set(cacheKey, null);
      return null;
    } catch (err) {
      if (err instanceof ProviderDisabledError) {
        disabled.add(provider.name);
        console.warn(`[geocode] ${provider.name} 已停用：${err.message}`);
        continue;
      }
      lastError = err as Error;
      console.log(`[geocode] ${provider.name} 请求失败：${lastError.message}`);
    }
  }

  // 所有数据源都不可用才算失败，交给上层的熔断计数
  if (lastError) throw lastError;
  throw new Error(
    tried === 0 ? "没有可用的地理编码数据源" : "所有地理编码数据源均不可用"
  );
}

/** 对外的安全版本：任何失败都返回 null，不抛异常。 */
export async function geocodePlace(
  name: string,
  city: string
): Promise<GeocodeResult | null> {
  try {
    return await resolveOrThrow(name, city);
  } catch {
    return null;
  }
}

/** 查城市中心坐标（GCJ-02），用作合理性锚点。 */
export async function geocodeCityCenter(
  city: string
): Promise<[number, number] | null> {
  for (const provider of providerChain()) {
    if (disabled.has(provider.name)) continue;
    try {
      const hit = await provider.searchCity(city);
      if (hit) return hit.coordinates;
    } catch (err) {
      if (err instanceof ProviderDisabledError) {
        disabled.add(provider.name);
        console.warn(`[geocode] ${provider.name} 已停用：${err.message}`);
      }
    }
  }
  return null;
}

/**
 * 用地理编码结果替换一批地点的坐标。
 *
 * 串行执行 —— 并发会让各数据源的限流形同虚设（限流器在 provider 内部，但语义上
 * 这里也没有并发的理由：进度回调需要顺序）。
 *
 * 泛型保留调用方的完整对象类型；写成 Array<{name, coordinates}> 会把 Stop 上的
 * reason / tips / suggestedTime 等字段全丢掉。
 */
export async function refineCoordinates<
  T extends { name: string; coordinates: [number, number] }
>(
  stops: T[],
  city: string,
  onProgress?: (done: number, total: number) => void
): Promise<{ stops: T[]; stats: RefineStats }> {
  const out: T[] = [];
  const stats: RefineStats = {
    total: stops.length,
    corrected: 0,
    notFound: 0,
    rejected: 0,
    failed: 0,
    unreachable: false,
  };
  let consecutiveFailures = 0;

  for (const [i, stop] of stops.entries()) {
    if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
      // 熔断：地理编码整体不可用，剩下的原样保留 AI 坐标，别再让每个点都干等一轮超时
      stats.unreachable = true;
      out.push(stop);
    } else {
      try {
        const found = await resolveOrThrow(stop.name, city);
        consecutiveFailures = 0;

        if (!found) {
          stats.notFound++;
          console.log(`[geocode] ${stop.name}: 库里没有，保留 AI 坐标`);
          out.push(stop);
        } else {
          const drift = distanceMeters(found.coordinates, stop.coordinates);
          const limit = found.trusted
            ? MAX_DRIFT_FROM_AI_M
            : MAX_DRIFT_FALLBACK_M;

          if (drift > limit) {
            stats.rejected++;
            console.log(
              `[geocode] ${stop.name}: ${found.provider}命中点离 AI 坐标 ` +
                `${(drift / 1000).toFixed(1)}km（阈值 ${limit / 1000}km${
                  found.distrustReason ? `，${found.distrustReason}` : ""
                }），无法判断谁对，保守保留 AI 坐标` +
                `（命中的是 ${found.displayName.slice(0, 40)}）`
            );
            out.push(stop);
          } else {
            stats.corrected++;
            const [lng, lat] = found.coordinates;
            console.log(
              `[geocode] ${stop.name}: ${found.provider} 校正 ${drift.toFixed(
                0
              )}m → [${lng.toFixed(4)}, ${lat.toFixed(4)}]`
            );
            out.push({ ...stop, coordinates: found.coordinates });
          }
        }
      } catch (err) {
        consecutiveFailures++;
        stats.failed++;
        console.log(
          `[geocode] ${stop.name}: 请求失败 ${(err as Error).message}`
        );
        out.push(stop);
      }
    }

    onProgress?.(i + 1, stops.length);
  }

  return { stops: out, stats };
}

/**
 * 校正整份行程的坐标：所有 stop + 住宿点。
 *
 * 任何一步失败都只是"保留 AI 坐标"，绝不让行程生成失败 —— 坐标不准是瑕疵，
 * 生成失败是故障，二者不能等价。但降级必须留下明确日志，不能悄无声息。
 */
export async function refineItineraryCoordinates(
  itinerary: Itinerary,
  accommodation: string,
  onProgress?: (done: number, total: number) => void
): Promise<{ itinerary: Itinerary; stats: RefineStats }> {
  const { city } = itinerary;

  // 第一行就把"这次用的是谁"说清楚 —— 坐标准不准，很大程度取决于这一行
  const active = providerChain().filter((p) => !disabled.has(p.name));
  console.log(
    `[geocode] 数据源：${active.map((p) => p.name).join(" → ") || "（无）"}`
  );

  const flat = itinerary.days.flatMap((d) => d.stops);
  const total = flat.length + 1; // +1 是住宿点

  const { stops: refined, stats } = await refineCoordinates(flat, city, (done) =>
    onProgress?.(done, total)
  );

  // 按原始每天的数量把扁平结果切回去
  let cursor = 0;
  const days = itinerary.days.map((d) => {
    const stops = refined.slice(cursor, cursor + d.stops.length);
    cursor += d.stops.length;
    return { ...d, stops };
  });

  // 住宿点。"市中心"、"老城区"这类区域名不是 POI，模糊匹配很容易命中郊区某个村
  // （实测"广州 市中心"命中增城区中新镇），所以同样用漂移阈值把关；
  // 都不可信时退回城市中心 —— 对"市中心"来说这恰好就是正确答案。
  let accommodationCoords = itinerary.accommodationCoords;
  if (!stats.unreachable && accommodation) {
    const hit = await geocodePlace(accommodation, city);
    const anchor = itinerary.accommodationCoords;
    if (
      hit &&
      (!anchor ||
        distanceMeters(hit.coordinates, anchor) <= MAX_DRIFT_FROM_AI_M)
    ) {
      accommodationCoords = hit.coordinates;
    } else {
      const center = await geocodeCityCenter(city);
      if (center) accommodationCoords = center;
      console.log(
        `[geocode] 住宿"${accommodation}"无法可靠定位，${
          center ? "退回城市中心" : "保留 AI 坐标"
        }`
      );
    }
  }
  onProgress?.(total, total);

  if (stats.unreachable) {
    // 排查建议必须跟着"配了什么"变。没配 key 时甩一句代理问题是对的，
    // 但高德已配置还失败时，代理提示只会把人带偏 —— 那时该查的是 key 类型和配额。
    const amapConfigured = providerChain().some(
      (p) => p.name === AMAP_PROVIDER_NAME
    );
    console.warn(
      `[geocode] 所有数据源都不可用（${stats.failed} 次请求失败），本次坐标未校正。\n` +
        (amapConfigured
          ? `  高德已配置但请求失败：确认 AMAP_KEY 是「Web服务」类型的 key ——\n` +
            `  Web端(JS API) 的 key 调不了 restapi.amap.com；顺手看一眼日配额。`
          : `  当前只有 Nominatim 一个数据源，它的域名在国内被污染，必须走代理：\n` +
            `  Node 的 fetch 默认不读 HTTP_PROXY，光设 NODE_USE_ENV_PROXY=1 也不够，\n` +
            `  代理变量和这个开关必须同时存在。配上 AMAP_KEY 可彻底绕开这一整类问题。`)
    );
  } else {
    console.log(
      `[geocode] 完成：校正 ${stats.corrected}/${stats.total}，` +
        `未收录 ${stats.notFound}，未采纳 ${stats.rejected}，失败 ${stats.failed}`
    );
  }

  return { itinerary: { ...itinerary, days, accommodationCoords }, stats };
}
