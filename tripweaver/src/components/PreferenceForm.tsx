"use client";

import { Preference, Pace } from "@/lib/types";

const PREFERENCE_OPTIONS: { value: Preference; label: string; emoji: string }[] = [
  { value: "美食", label: "美食", emoji: "🍜" },
  { value: "历史", label: "历史", emoji: "🏯" },
  { value: "自然", label: "自然", emoji: "🌿" },
  { value: "购物", label: "购物", emoji: "🛍️" },
  { value: "亲子", label: "亲子", emoji: "👨‍👩‍👧" },
  { value: "夜生活", label: "夜生活", emoji: "🌃" },
];

const PACE_OPTIONS: { value: Pace; label: string; desc: string }[] = [
  { value: "relaxed", label: "🚶 轻松", desc: "每天2-3个地点" },
  { value: "moderate", label: "🚶‍♂️ 适中", desc: "每天3-4个地点" },
  { value: "intense", label: "🏃 紧凑", desc: "每天4-5个地点" },
];

interface Props {
  selectedPreferences: Preference[];
  onPreferencesChange: (prefs: Preference[]) => void;
  selectedPace: Pace | null;
  onPaceChange: (pace: Pace) => void;
  inline?: boolean;
}

export function PreferenceForm({
  selectedPreferences,
  onPreferencesChange,
  selectedPace,
  onPaceChange,
  inline = false,
}: Props) {
  const togglePreference = (p: Preference) => {
    if (selectedPreferences.includes(p)) {
      if (selectedPreferences.length > 1) {
        onPreferencesChange(selectedPreferences.filter((x) => x !== p));
      }
    } else {
      onPreferencesChange([...selectedPreferences, p]);
    }
  };

  return (
    <div className={inline ? "" : "bg-white rounded-2xl p-5 shadow-sm"}>
      {!inline && (
        <h3 className="text-sm font-medium text-gray-500 mb-3">
          选择你的兴趣偏好
        </h3>
      )}

      {/* Preference chips */}
      <div className="flex flex-wrap gap-2 mb-4">
        {PREFERENCE_OPTIONS.map((opt) => {
          const active = selectedPreferences.includes(opt.value);
          return (
            <button
              key={opt.value}
              onClick={() => togglePreference(opt.value)}
              className={`px-4 py-2 rounded-full text-sm font-medium transition border ${
                active
                  ? "bg-blue-50 border-blue-300 text-blue-700 shadow-sm"
                  : "bg-white border-gray-200 text-gray-600 hover:border-gray-300 hover:bg-gray-50"
              }`}
            >
              {opt.emoji} {opt.label}
            </button>
          );
        })}
      </div>

      {/* Pace selector */}
      <div className="space-y-1">
        {!inline && (
          <p className="text-xs text-gray-400 mb-2">选择体力强度</p>
        )}
        <div className="flex gap-2 flex-wrap">
          {PACE_OPTIONS.map((opt) => {
            const active = selectedPace === opt.value;
            return (
              <button
                key={opt.value}
                onClick={() => onPaceChange(opt.value)}
                className={`px-4 py-2 rounded-lg text-sm transition border ${
                  active
                    ? "bg-blue-50 border-blue-300 text-blue-700 shadow-sm"
                    : "bg-white border-gray-200 text-gray-600 hover:border-gray-300 hover:bg-gray-50"
                }`}
              >
                <span className="font-medium">{opt.label}</span>
                <span className="text-xs text-gray-400 ml-1">{opt.desc}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
