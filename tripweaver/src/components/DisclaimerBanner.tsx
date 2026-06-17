"use client";

export function DisclaimerBanner() {
  return (
    <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex items-start gap-3">
      <span className="text-amber-500 text-lg shrink-0">⚠️</span>
      <p className="text-sm text-amber-700">
        行程由AI生成，出行前请核实景点开放信息
      </p>
    </div>
  );
}
