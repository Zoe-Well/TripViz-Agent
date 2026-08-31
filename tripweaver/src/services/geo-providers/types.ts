/**
 * 地理编码数据源的公共契约。
 *
 * 为什么要抽这一层：项目原来只有 Nominatim（OpenStreetMap）一个数据源，
 * 而它在中国有四个绕不过去的硬伤 —— 国内需要代理才能访问、中文 POI 收录稀疏、
 * 连锁分店不是独立条目、返回 WGS-84 要我们自己转 GCJ-02。高德全都没有这些问题，
 * 但它需要 key。
 *
 * 所以做成"有 AMAP_KEY 走高德、没有就退回 Nominatim"：既能修好坐标，
 * 又不会让别人克隆这个仓库后因为缺 key 而完全跑不起来。
 */

/** 一次成功的地理编码结果。 */
export interface GeoHit {
  /**
   * [经度, 纬度]，**GCJ-02**。
   *
   * 各数据源原生坐标系不同（高德本来就是 GCJ-02，Nominatim 是 WGS-84），
   * 转换责任落在各自的 provider 内部。出了这一层就只有 GCJ-02 一种，
   * 免得调用方还要记着"手上这个数是哪个坐标系的" —— 那正是坐标错位的经典成因。
   */
  coordinates: [number, number];
  /** 数据源返回的地点全名，用于日志里核对是不是搜错了地方。 */
  displayName: string;
}

export interface GeoProvider {
  /** 日志和停用标记用的名字。 */
  readonly name: string;

  /**
   * 查一个 POI。
   *
   * 三种结果必须严格区分，上层的降级逻辑完全依赖这个区分：
   *  - 命中          → GeoHit
   *  - 服务正常但没有 → null（正常情况，小众地点查不到不是故障）
   *  - 网络/服务故障  → 抛异常（触发换源，连续失败则熔断）
   */
  search(name: string, city: string): Promise<GeoHit | null>;

  /** 查城市（行政区）中心点，用作住宿定位失败时的兜底锚点。 */
  searchCity(city: string): Promise<GeoHit | null>;
}

/**
 * 数据源永久不可用：key 无效、配额耗尽这类问题，重试一万次也是同样的结果。
 *
 * 和普通网络故障分开是有必要的 —— 普通故障值得重试，这类只该立刻换源并且不再回头。
 * 混在一起的话，一个写错的 key 会让每个地点都白等一轮超时。
 */
export class ProviderDisabledError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderDisabledError";
  }
}
