/**
 * 坐标系转换：WGS-84 → GCJ-02
 *
 * WGS-84：GPS、OpenStreetMap、Nominatim 使用的国际标准坐标系。
 * GCJ-02：中国国测局规定的加密坐标系（俗称"火星坐标"），高德/腾讯地图瓦片使用。
 *
 * 两者在中国境内存在 300~700 米的系统性偏移，且偏移量随经纬度非线性变化。
 * 这个偏移只能用下面这套公式算出来 —— 语言模型无法凭"记忆"给出正确的 GCJ-02
 * 坐标，逼它去算只会让它在小数点后第三位上反复纠结。
 *
 * 所以本项目的坐标策略是：用 Nominatim 查 WGS-84 真实坐标，再用这里的函数
 * 转成 GCJ-02，与 MapView 的高德瓦片对齐。
 *
 * 算法为公开的 GCJ-02 偏移实现（eviltransform / coordtransform 同源），
 * 纯数学、零依赖、无网络请求。
 */

const PI = Math.PI;
const A = 6378245.0; // 克拉索夫斯基椭球长半轴（米）
const EE = 0.00669342162296594323; // 椭球第一偏心率的平方

/**
 * 是否在中国大陆范围外。境外 GCJ-02 与 WGS-84 不做偏移，原样返回。
 * 这里用的是偏移算法的适用边界，比业务上的"中国大陆"范围略宽。
 */
function outOfChina(lng: number, lat: number): boolean {
  return !(lng > 73.66 && lng < 135.05 && lat > 3.86 && lat < 53.55);
}

function transformLat(x: number, y: number): number {
  let ret =
    -100.0 +
    2.0 * x +
    3.0 * y +
    0.2 * y * y +
    0.1 * x * y +
    0.2 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(y * PI) + 40.0 * Math.sin(y / 3.0 * PI)) * 2.0) / 3.0;
  ret += ((160.0 * Math.sin(y / 12.0 * PI) + 320 * Math.sin((y * PI) / 30.0)) * 2.0) / 3.0;
  return ret;
}

function transformLng(x: number, y: number): number {
  let ret =
    300.0 +
    x +
    2.0 * y +
    0.1 * x * x +
    0.1 * x * y +
    0.1 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(x * PI) + 40.0 * Math.sin(x / 3.0 * PI)) * 2.0) / 3.0;
  ret += ((150.0 * Math.sin(x / 12.0 * PI) + 300.0 * Math.sin(x / 30.0 * PI)) * 2.0) / 3.0;
  return ret;
}

/**
 * WGS-84 → GCJ-02。入参出参都是 [经度, 纬度]，与项目内部约定一致。
 */
export function wgs84ToGcj02(lng: number, lat: number): [number, number] {
  if (outOfChina(lng, lat)) return [lng, lat];

  const dLatRaw = transformLat(lng - 105.0, lat - 35.0);
  const dLngRaw = transformLng(lng - 105.0, lat - 35.0);

  const radLat = (lat / 180.0) * PI;
  let magic = Math.sin(radLat);
  magic = 1 - EE * magic * magic;
  const sqrtMagic = Math.sqrt(magic);

  const dLat = (dLatRaw * 180.0) / (((A * (1 - EE)) / (magic * sqrtMagic)) * PI);
  const dLng = (dLngRaw * 180.0) / ((A / sqrtMagic) * Math.cos(radLat) * PI);

  return [lng + dLng, lat + dLat];
}

/**
 * 两点球面距离（米）。用于判断地理编码结果是否落在城市附近。
 */
export function distanceMeters(
  [lng1, lat1]: [number, number],
  [lng2, lat2]: [number, number]
): number {
  const R = 6371008.8; // 地球平均半径（米）
  const toRad = (d: number) => (d * PI) / 180;

  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;

  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
