"use client";

import { useState, useCallback } from "react";
import dynamic from "next/dynamic";
import { Itinerary } from "@/lib/types";
import { ItineraryList } from "./ItineraryList";

const MapView = dynamic(
  () => import("./MapView").then((mod) => ({ default: mod.MapView })),
  {
    ssr: false,
    loading: () => (
      <div
        className="lg:col-span-3 bg-gradient-to-br from-blue-50 to-indigo-50 rounded-2xl flex items-center justify-center"
        style={{ minHeight: 420 }}
      >
        <div className="text-center">
          <div className="text-4xl mb-2">🗺️</div>
          <p className="text-sm text-gray-400">地图加载中...</p>
        </div>
      </div>
    ),
  }
);

interface Props {
  itinerary: Itinerary;
}

export function ResultView({ itinerary }: Props) {
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [focusedStop, setFocusedStop] = useState<{
    dayIndex: number;
    stopIndex: number;
  } | null>(null);

  const handleStopClick = useCallback(
    (dayIndex: number, stopIndex: number) => {
      // Toggle: clicking same stop again deselects it
      if (
        focusedStop &&
        focusedStop.dayIndex === dayIndex &&
        focusedStop.stopIndex === stopIndex
      ) {
        setFocusedStop(null);
      } else {
        setFocusedStop({ dayIndex, stopIndex });
        setSelectedDay(itinerary.days[dayIndex].dayIndex);
      }
    },
    [focusedStop, itinerary.days]
  );

  const handleDaySelect = useCallback(
    (di: number) => {
      const dayNum = itinerary.days[di].dayIndex;
      setSelectedDay(selectedDay === dayNum ? null : dayNum);
      setFocusedStop(null);
    },
    [selectedDay, itinerary.days]
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
      <div className="lg:col-span-3" style={{ minHeight: 420 }}>
        <MapView
          itinerary={itinerary}
          selectedDay={selectedDay}
          focusedStop={focusedStop}
          onStopClick={handleStopClick}
        />
      </div>

      <div className="lg:col-span-2 max-h-[420px] overflow-y-auto">
        <ItineraryList
          itinerary={itinerary}
          selectedDay={selectedDay}
          focusedStop={focusedStop}
          onDaySelect={handleDaySelect}
          onStopClick={handleStopClick}
        />
      </div>
    </div>
  );
}
