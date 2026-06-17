import { Stop } from "@/lib/types";

/**
 * 地图降级——生成静态地图 URL
 * 使用 OpenStreetMap Static Map API
 */
export function getStaticMapUrl(
  city: string,
  stops: Stop[]
): string | null {
  if (stops.length === 0) return null;

  const center = stops[0].coordinates;
  const markers = stops
    .map((s) => `${s.coordinates[1]},${s.coordinates[0]}`)
    .join("|");

  return (
    `https://staticmap.openstreetmap.de/staticmap.php` +
    `?center=${center[1]},${center[0]}` +
    `&zoom=12&size=800x400&markers=${markers}` +
    `&maptype=mapnik`
  );
}

/**
 * Fallback: render stops as a text list when map is unavailable
 */
export function fallbackToTextList(stops: Stop[]): string {
  return stops
    .map(
      (s, i) =>
        `${i + 1}. ${s.name} — ${s.reason} (${s.transportFromPrevious})`
    )
    .join("\n");
}
