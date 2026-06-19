"use client";

import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import {
  MapContainer,
  TileLayer,
  Marker,
  Polyline,
  useMap,
  useMapEvents,
} from "react-leaflet";
import L from "leaflet";
import { Itinerary, Stop } from "@/lib/types";

// GCJ-02 tiles only — no WGS-84 fallback to avoid coordinate mismatch
const TILE_URL = "https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}";

const DAY_COLORS = [
  "#2563eb", "#dc2626", "#16a34a", "#d97706",
  "#8b5cf6", "#0891b2", "#be185d",
];

const TYPE_ICONS: Record<string, string> = {
  "景点": "🏛️", "餐饮": "🍽️", "购物": "🛍️", "其他": "📍",
};

interface Props {
  itinerary: Itinerary;
  selectedDay: number | null;
  focusedStop: { dayIndex: number; stopIndex: number } | null;
  onStopClick?: (dayIndex: number, stopIndex: number) => void;
}

export function MapView({ itinerary, selectedDay, focusedStop, onStopClick }: Props) {
  const [mapFailed, setMapFailed] = useState(false);
  // Active stop data for the floating info card
  const [activeStop, setActiveStop] = useState<{
    stop: Stop;
    color: string;
    dayIndex: number;
    stopIndex: number;
  } | null>(null);

  const allCoords: [number, number][] = useMemo(
    () =>
      itinerary.days.flatMap((d) =>
        d.stops.map((s) => [s.coordinates[1], s.coordinates[0]] as [number, number])
      ),
    [itinerary]
  );

  const bounds = useMemo(
    () =>
      allCoords.length > 0
        ? L.latLngBounds(allCoords)
        : L.latLngBounds([[30.0, 120.0], [30.5, 120.5]]),
    [allCoords]
  );

  // Sync focusedStop → activeStop card
  useEffect(() => {
    if (focusedStop) {
      const day = itinerary.days[focusedStop.dayIndex];
      if (day) {
        const stop = day.stops[focusedStop.stopIndex];
        if (stop) {
          setActiveStop({
            stop,
            color: DAY_COLORS[focusedStop.dayIndex % DAY_COLORS.length],
            dayIndex: focusedStop.dayIndex,
            stopIndex: focusedStop.stopIndex,
          });
        }
      }
    } else {
      setActiveStop(null);
    }
  }, [focusedStop, itinerary.days]);

  const handleMarkerClick = useCallback(
    (di: number, si: number) => {
      onStopClick?.(di, si);
    },
    [onStopClick]
  );

  const dismissCard = useCallback(() => {
    setActiveStop(null);
  }, []);

  // When card dismisses, also clear focusedStop upstream
  useEffect(() => {
    if (!activeStop && focusedStop) {
      // Card was dismissed externally (e.g., map click)
    }
  }, [activeStop, focusedStop]);

  if (mapFailed) {
    return <TextFallback itinerary={itinerary} />;
  }

  return (
    <div className="w-full h-full rounded-2xl overflow-hidden shadow-sm relative">
      <MapContainer
        center={bounds.getCenter()}
        zoom={12}
        scrollWheelZoom={true}
        style={{ width: "100%", height: "100%", minHeight: 420 }}
        zoomControl={true}
      >
        <TileLayer
          attribution="&copy; 高德地图"
          url={TILE_URL}
          maxZoom={18}
          subdomains={["1", "2", "3", "4"]}
          eventHandlers={{
            tileerror: () => setMapFailed(true),
          }}
        />

        <FitBounds bounds={bounds} />
        <MapClickHandler onClick={dismissCard} />
        <DayLayers
          itinerary={itinerary}
          selectedDay={selectedDay}
          focusedStop={focusedStop}
          onMarkerClick={handleMarkerClick}
        />

        {/* Day legend — top-right */}
        <div className="absolute top-3 right-3 z-[1000] bg-white/90 backdrop-blur rounded-lg px-3 py-2 text-xs shadow-sm space-y-1 pointer-events-none">
          {itinerary.days.map((day, di) => (
            <div key={di} className="flex items-center gap-2">
              <span
                className="w-3 h-3 rounded-full block"
                style={{ background: DAY_COLORS[di % DAY_COLORS.length] }}
              />
              第{day.dayIndex}天
            </div>
          ))}
        </div>
      </MapContainer>

      {/* Floating info card — bottom of map, outside MapContainer */}
      {activeStop && (
        <StopInfoCard
          stop={activeStop.stop}
          color={activeStop.color}
          index={activeStop.stopIndex + 1}
          onClose={dismissCard}
        />
      )}
    </div>
  );
}

// ===== Fit bounds on load =====
function FitBounds({ bounds }: { bounds: L.LatLngBounds }) {
  const map = useMap();
  useEffect(() => {
    if (bounds.isValid()) {
      map.fitBounds(bounds.pad(0.15), { animate: true, maxZoom: 14 });
    }
  }, [map, bounds]);
  return null;
}

// ===== Map click → dismiss card =====
function MapClickHandler({ onClick }: { onClick: () => void }) {
  useMapEvents({
    click: () => onClick(),
  });
  return null;
}

// ===== Day markers & routes (NO Popups) =====
function DayLayers({
  itinerary,
  selectedDay,
  focusedStop,
  onMarkerClick,
}: {
  itinerary: Itinerary;
  selectedDay: number | null;
  focusedStop: { dayIndex: number; stopIndex: number } | null;
  onMarkerClick: (di: number, si: number) => void;
}) {
  const map = useMap();
  const prevFocusedRef = useRef<string | null>(null);

  // Fly to focused stop
  useEffect(() => {
    const key = focusedStop
      ? `${focusedStop.dayIndex}-${focusedStop.stopIndex}`
      : null;

    if (key && key !== prevFocusedRef.current) {
      const day = itinerary.days[focusedStop!.dayIndex];
      if (day) {
        const stop = day.stops[focusedStop!.stopIndex];
        if (stop) {
          map.setView(
            [stop.coordinates[1], stop.coordinates[0]],
            15,
            { animate: true, duration: 0.5 }
          );
        }
      }
    }
    prevFocusedRef.current = key;
  }, [focusedStop, map, itinerary.days]);

  return (
    <>
      {/* Hotel marker + route to first stop */}
      {itinerary.accommodationCoords && itinerary.days[0]?.stops[0] && (() => {
        const hotelPos: [number, number] = [
          itinerary.accommodationCoords![1],
          itinerary.accommodationCoords![0],
        ];
        const firstStopPos: [number, number] = [
          itinerary.days[0].stops[0].coordinates[1],
          itinerary.days[0].stops[0].coordinates[0],
        ];
        const hotelIcon = L.divIcon({
          html: `<div style="
            background:#f59e0b;color:#fff;
            width:30px;height:30px;border-radius:8px;
            display:flex;align-items:center;justify-content:center;
            font-size:16px;border:2px solid white;
            box-shadow:0 2px 8px rgba(0,0,0,0.4);
          ">🏨</div>`,
          className: "",
          iconSize: [30, 30],
          iconAnchor: [15, 15],
        });
        return (
          <>
            <Marker position={hotelPos} icon={hotelIcon} />
            <Polyline
              positions={[hotelPos, firstStopPos]}
              pathOptions={{
                color: "#f59e0b",
                weight: 2,
                opacity: 0.6,
                dashArray: "6 6",
              }}
            />
          </>
        );
      })()}

      {itinerary.days.map((day, di) => {
        const coords: [number, number][] = day.stops.map(
          (s) => [s.coordinates[1], s.coordinates[0]] as [number, number]
        );
        const color = DAY_COLORS[di % DAY_COLORS.length];
        const visible = selectedDay === null || selectedDay === day.dayIndex;
        const opacity = visible ? 0.85 : 0.25;

        return (
          <div key={di}>
            {coords.length > 1 && (
              <Polyline
                positions={coords}
                pathOptions={{
                  color,
                  weight: visible ? 4 : 2,
                  opacity,
                  dashArray: di % 2 === 1 ? "8 4" : "",
                }}
              />
            )}

            {day.stops.map((stop, si) => {
              const pos: [number, number] = [
                stop.coordinates[1],
                stop.coordinates[0],
              ];
              const isFocused =
                focusedStop?.dayIndex === di && focusedStop?.stopIndex === si;
              const icon = divIcon(color, si + 1, visible ? 1 : 0.4, isFocused);

              return (
                <Marker
                  key={`${di}-${si}`}
                  position={pos}
                  icon={icon}
                  eventHandlers={{
                    click: () => onMarkerClick(di, si),
                  }}
                />
              );
            })}
          </div>
        );
      })}
    </>
  );
}

// ===== Floating info card (CSS-positioned, not a Leaflet popup) =====
function StopInfoCard({
  stop,
  color,
  index,
  onClose,
}: {
  stop: Stop;
  color: string;
  index: number;
  onClose: () => void;
}) {
  return (
    <div
      className="absolute bottom-3 left-3 right-3 z-[1000] animate-[slideUp_0.25s_ease-out]"
      style={{ maxWidth: 380 }}
    >
      <div className="bg-white rounded-xl shadow-lg border border-gray-100 overflow-hidden">
        {/* Color bar + close */}
        <div className="flex items-center gap-3 px-4 py-3">
          <span
            className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
            style={{ background: color }}
          >
            {index}
          </span>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-sm text-gray-800">
                {stop.name}
              </span>
              <span className="text-xs text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded">
                {stop.type}
              </span>
            </div>
            <p className="text-xs text-gray-500 mt-0.5">{stop.reason}</p>
          </div>
          <button
            onClick={onClose}
            className="w-6 h-6 rounded-full hover:bg-gray-100 flex items-center justify-center text-gray-400 shrink-0 transition"
          >
            ✕
          </button>
        </div>

        {/* Detail rows */}
        <div className="border-t border-gray-50 px-4 py-2.5 space-y-1.5">
          <div className="flex items-center gap-2 text-xs text-gray-500">
            <span className="text-gray-400 w-4 text-center">⏰</span>
            <span>建议时间：{stop.suggestedTime || "灵活安排"}</span>
          </div>
          <div className="flex items-center gap-2 text-xs text-gray-500">
            <span className="text-gray-400 w-4 text-center">🕐</span>
            <span>游览时长：{stop.visitDuration}</span>
          </div>
          <div className="flex items-center gap-2 text-xs text-gray-500">
            <span className="text-gray-400 w-4 text-center">🚗</span>
            <span>交通：{stop.transportFromPrevious}</span>
          </div>
          <div className="flex items-center gap-2 text-xs text-gray-500">
            <span className="text-gray-400 w-4 text-center">💡</span>
            <span>{stop.tips}</span>
          </div>
          <div className="flex items-center gap-2 text-xs text-gray-300">
            <span className="text-gray-300 w-4 text-center">⊕</span>
            <span>[{stop.coordinates[0].toFixed(4)}, {stop.coordinates[1].toFixed(4)}]</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ===== Text fallback =====
function TextFallback({ itinerary }: { itinerary: Itinerary }) {
  return (
    <div
      className="w-full h-full bg-white rounded-2xl shadow-sm p-5 overflow-y-auto"
      style={{ minHeight: 420 }}
    >
      <div className="flex items-center gap-2 mb-4">
        <span className="text-xl">📍</span>
        <div>
          <h3 className="font-semibold text-gray-800">
            {itinerary.city} · {itinerary.days.length}天行程
          </h3>
          <p className="text-xs text-gray-400">地点列表（地图暂时无法加载）</p>
        </div>
      </div>
      {itinerary.days.map((day, di) => (
        <div key={di} className="mb-4">
          <div className="flex items-center gap-2 mb-2">
            <span
              className="w-6 h-6 rounded-full flex items-center justify-center text-white text-xs font-bold"
              style={{ background: DAY_COLORS[di % DAY_COLORS.length] }}
            >
              {day.dayIndex}
            </span>
            <span className="font-medium text-sm">{day.theme}</span>
          </div>
          <div className="space-y-2 pl-8">
            {day.stops.map((stop, si) => (
              <div key={si} className="text-sm border-b border-gray-100 pb-2">
                <span className="font-medium">
                  {si + 1}. {stop.name}
                </span>
                <span className="text-gray-400 ml-1">({stop.type})</span>
                <p className="text-gray-500 text-xs mt-0.5">{stop.reason}</p>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

// ===== divIcon with focus highlight =====
function divIcon(
  color: string,
  num: number,
  opacity: number,
  focused: boolean
): L.DivIcon {
  const size = focused ? 36 : 26;
  const fontSize = focused ? 14 : 12;
  const ring = focused
    ? `box-shadow: 0 0 0 6px ${color}44, 0 2px 8px rgba(0,0,0,0.4);`
    : "box-shadow: 0 2px 8px rgba(0,0,0,0.4);";

  return L.divIcon({
    html: `<div style="
      background:${color};
      color:#fff;
      width:${size}px;height:${size}px;
      border-radius:50%;
      display:flex;align-items:center;justify-content:center;
      font-size:${fontSize}px;font-weight:bold;
      border:2px solid white;
      ${ring}
      opacity:${opacity};
      transition:all 0.3s ease;
    ">${num}</div>`,
    className: "",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}
