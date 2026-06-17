"use client";

const STEPS = [
  { step: 1, label: "分析偏好" },
  { step: 2, label: "规划路线" },
  { step: 3, label: "生成详情" },
] as const;

interface Props {
  step: 1 | 2 | 3;
}

export function LoadingSkeleton({ step }: Props) {
  return (
    <div className="bg-white rounded-2xl shadow-sm p-5">
      <h3 className="text-sm font-medium text-gray-500 mb-3">
        🔄 生成进度
      </h3>

      {/* Step progress */}
      <div className="space-y-3 mb-4">
        {STEPS.map((s) => {
          const isDone = step > s.step;
          const isActive = step === s.step;
          const isPending = step < s.step;

          return (
            <div
              key={s.step}
              className={`flex items-center gap-3 transition-all duration-500 ${
                isActive ? "opacity-100" : isDone ? "opacity-80" : "opacity-50"
              }`}
            >
              {/* Circle */}
              <div
                className={`w-8 h-8 rounded-full border-2 flex items-center justify-center text-xs font-bold shrink-0 transition-colors duration-500 ${
                  isDone
                    ? "bg-green-50 border-green-500 text-green-600"
                    : isActive
                    ? "bg-blue-50 border-blue-500 text-blue-600 animate-pulse"
                    : "bg-white border-gray-200 text-gray-400"
                }`}
              >
                {isDone ? "✓" : s.step}
              </div>
              <span
                className={`text-sm font-medium transition-colors duration-500 ${
                  isDone
                    ? "text-green-600"
                    : isActive
                    ? "text-blue-600"
                    : "text-gray-400"
                }`}
              >
                {s.label}
              </span>
            </div>
          );
        })}
      </div>

      {/* Skeleton cards */}
      <div className="space-y-3">
        <div className="skeleton rounded-xl h-20" />
        <div className="skeleton rounded-xl h-20" />
      </div>
    </div>
  );
}
