"use client";

import { useEffect, useRef } from "react";
import { Itinerary } from "@/lib/types";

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
  onDaySelect: (dayIndex: number) => void;
  onStopClick: (dayIndex: number, stopIndex: number) => void;
}

export function ItineraryList({
  itinerary,
  selectedDay,
  focusedStop,
  onDaySelect,
  onStopClick,
}: Props) {
  const stopRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  // Scroll focused stop into view
  useEffect(() => {
    if (focusedStop) {
      const key = `${focusedStop.dayIndex}-${focusedStop.stopIndex}`;
      const el = stopRefs.current.get(key);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }
  }, [focusedStop]);

  return (
    <div className="space-y-3">
      {itinerary.days.map((day, di) => (
        <div
          key={day.dayIndex}
          className={`bg-white rounded-2xl shadow-sm overflow-hidden fade-in transition ${
            selectedDay === day.dayIndex ? "ring-2 ring-blue-300" : ""
          }`}
          style={{ animationDelay: `${di * 0.15}s` }}
        >
          {/* Day header */}
          <button
            onClick={() => onDaySelect(di)}
            className="w-full px-4 py-3 border-b border-gray-50 flex items-center gap-3 hover:bg-gray-50 transition"
          >
            <span
              className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
              style={{ background: DAY_COLORS[di % DAY_COLORS.length] }}
            >
              {day.dayIndex}
            </span>
            <span className="font-medium text-sm text-gray-800">
              {day.theme}
            </span>
            <span className="ml-auto text-xs text-gray-400">
              {day.stops.length}个地点
            </span>
          </button>

          {/* Stops */}
          <div className="divide-y divide-gray-50">
            {day.stops.map((stop, si) => {
              const isFocused =
                focusedStop?.dayIndex === di && focusedStop?.stopIndex === si;
              const refKey = `${di}-${si}`;

              return (
                <button
                  key={si}
                  ref={(el) => {
                    if (el) stopRefs.current.set(refKey, el);
                    else stopRefs.current.delete(refKey);
                  }}
                  onClick={() => onStopClick(di, si)}
                  className={`w-full px-4 py-3 flex gap-3 text-left transition ${
                    isFocused
                      ? "bg-blue-50 border-l-2 border-l-blue-500"
                      : "hover:bg-gray-50"
                  }`}
                >
                  <div className="text-lg shrink-0 pt-0.5">
                    {TYPE_ICONS[stop.type] || "📍"}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-sm font-medium ${
                          isFocused ? "text-blue-700" : "text-gray-800"
                        }`}
                      >
                        {stop.name}
                      </span>
                      <span className="text-xs text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded">
                        {stop.visitDuration}
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 mt-0.5 line-clamp-1">
                      {stop.reason}
                    </p>
                    <div className="flex gap-3 mt-1.5 text-xs text-gray-400">
                      <span>🕐 {stop.suggestedTime || stop.visitDuration}</span>
                      <span>🚗 {stop.transportFromPrevious}</span>
                    </div>
                    <div className="text-xs text-gray-400 mt-1">
                      <span>💡 {stop.tips}</span>
                    </div>
                  </div>
                  <span
                    className={`text-xs shrink-0 pt-0.5 ${
                      isFocused ? "text-blue-500 font-bold" : "text-gray-300"
                    }`}
                  >
                    {si + 1}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ))}

      {/* General advice */}
      <div className="bg-white rounded-2xl shadow-sm p-4">
        <h4 className="text-sm font-medium text-gray-500 mb-2">
          💡 出行建议
        </h4>
        <p className="text-sm text-gray-600">{itinerary.generalAdvice}</p>
      </div>
    </div>
  );
}
