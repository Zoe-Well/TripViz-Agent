/**
 * 地理编码服务（MVP 桩实现）
 * MVP 阶段 AI 直接提供坐标，此服务预留后续接入高德/Mapbox API 接口
 */
export async function resolveCoordinates(
  place: string
): Promise<[number, number] | null> {
  // MVP: return null, coordinates are provided by AI
  place; // suppress unused warning
  return null;
}
