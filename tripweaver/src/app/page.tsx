"use client";

import { useState, useCallback, useEffect } from "react";
import {
  AppState,
  UserPreferences,
  Itinerary,
  ChatMessage,
} from "@/lib/types";
import { ChatPanel } from "@/components/ChatPanel";
import { ResultView } from "@/components/ResultView";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { DisclaimerBanner } from "@/components/DisclaimerBanner";

type Phase = AppState["phase"];

export default function Home() {
  const [phase, setPhase] = useState<Phase>("collecting");
  const [generationStep, setGenerationStep] = useState<1 | 2 | 3>(1);
  const [preferences, setPreferences] = useState<UserPreferences | null>(null);
  const [itinerary, setItinerary] = useState<Itinerary | null>(null);
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [error, setError] = useState<string | null>(null);

  const handlePreferencesConfirmed = useCallback(
    (prefs: UserPreferences) => {
      setPreferences(prefs);
      setError(null);
      setPhase("generating");
      setGenerationStep(1);
    },
    []
  );

  const handleGenerationComplete = useCallback((itin: Itinerary) => {
    setItinerary(itin);
    setPhase("result");
  }, []);

  const handleGenerationError = useCallback((errMsg: string) => {
    setError(errMsg);
    setPhase("error");
  }, []);

  const handleModifyPreferences = useCallback(() => {
    setPhase("collecting");
    setError(null);
  }, []);

  const handleRegenerate = useCallback(() => {
    if (!preferences) return;
    setError(null);
    setPhase("generating");
    setGenerationStep(1);
  }, [preferences]);

  const handleRetry = useCallback(() => {
    if (!preferences) {
      setPhase("collecting");
      return;
    }
    setError(null);
    setPhase("generating");
    setGenerationStep(1);
  }, [preferences]);

  // Functional updater: always appends to latest state, avoids stale closure
  const handleAddMessage = useCallback((role: "user" | "bot", text: string) => {
    setChatHistory((prev) => [...prev, { role, text }]);
  }, []);

  return (
    <div className="flex flex-col min-h-screen">
      {/* Header */}
      <header className="bg-white shadow-sm sticky top-0 z-50">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-lg flex items-center justify-center text-white text-lg">
              🗺️
            </div>
            <div>
              <h1 className="text-lg font-bold text-gray-800">TripWeaver</h1>
              <p className="text-xs text-gray-400">旅游攻略Agent</p>
            </div>
          </div>
          <PhaseBadge phase={phase} />
        </div>
      </header>

      {/* Main */}
      <main className="flex-1 max-w-6xl mx-auto w-full p-4">
        {phase === "collecting" && (
          <ChatPanel
            chatHistory={chatHistory}
            onAddMessage={handleAddMessage}
            onPreferencesConfirmed={handlePreferencesConfirmed}
            initialPreferences={preferences}
          />
        )}

        {phase === "generating" && preferences && (
          <GeneratingView
            step={generationStep}
            onStepChange={setGenerationStep}
            preferences={preferences}
            onComplete={handleGenerationComplete}
            onError={handleGenerationError}
          />
        )}

        {phase === "result" && itinerary && (
          <>
            <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
              <h2 className="text-lg font-bold text-gray-800">
                📍 {itinerary.city} · {itinerary.days.length}天行程
              </h2>
              <div className="flex gap-2">
                <button
                  onClick={handleModifyPreferences}
                  className="px-4 py-2 bg-white border border-gray-200 rounded-lg text-sm hover:bg-gray-50 transition shadow-sm"
                >
                  ✏️ 修改偏好
                </button>
                <button
                  onClick={handleRegenerate}
                  className="px-4 py-2 bg-blue-500 hover:bg-blue-600 text-white rounded-lg text-sm font-medium transition shadow-sm"
                >
                  🔄 重新生成
                </button>
              </div>
            </div>
            <ResultView itinerary={itinerary} />
            <div className="mt-4">
              <DisclaimerBanner />
            </div>
          </>
        )}

        {phase === "error" && (
          <ErrorView
            message={error || "未知错误"}
            onRetry={handleRetry}
            onModify={handleModifyPreferences}
          />
        )}
      </main>
    </div>
  );
}

// ===== Phase Badge =====
function PhaseBadge({ phase }: { phase: Phase }) {
  const config: Record<Phase, { text: string; cls: string }> = {
    collecting: {
      text: "偏好采集",
      cls: "bg-blue-50 text-blue-600",
    },
    generating: {
      text: "生成中...",
      cls: "bg-yellow-50 text-yellow-600 animate-pulse",
    },
    result: {
      text: "行程结果",
      cls: "bg-green-50 text-green-600",
    },
    error: {
      text: "出错了",
      cls: "bg-red-50 text-red-600",
    },
  };
  const c = config[phase];
  return (
    <span className={`px-3 py-1 text-xs font-medium rounded-full ${c.cls}`}>
      {c.text}
    </span>
  );
}

// ===== Generating View =====
function GeneratingView({
  step,
  onStepChange,
  preferences,
  onComplete,
  onError,
}: {
  step: 1 | 2 | 3;
  onStepChange: (s: 1 | 2 | 3) => void;
  preferences: UserPreferences;
  onComplete: (itin: Itinerary) => void;
  onError: (msg: string) => void;
}) {
  const [tokenCount, setTokenCount] = useState(0);
  // 服务端 progress 事件里的细节文本（如"校正坐标 7/13"）。
  // 坐标校正要串行请求 Nominatim，可能几十秒没有新 token，
  // 只靠本地轮播文案会让人以为卡死了。
  const [serverMessage, setServerMessage] = useState<string | null>(null);

  // Rotating status messages — travel planner persona
  const STEP1_MESSAGES = [
    `正在了解${preferences.city}的景点分布...`,
    `正在根据"${preferences.preferences.join("、")}"偏好筛选地点...`,
    `正在分析${preferences.city}各区域特色...`,
  ];
  const STEP2_MESSAGES = [
    `正在规划第${1 + tokenCount % Math.max(1, preferences.days)}天路线...`,
    `正在串联相邻景点，优化游览顺序...`,
    `正在计算景点间交通方式和耗时...`,
  ];
  const STEP3_MESSAGES = [
    "正在为每个地点撰写推荐理由...",
    "正在整理实用贴士和出行建议...",
    "正在逐个核对地点的真实坐标...",
    "正在生成行程详情...",
  ];

  const messages =
    step === 1
      ? STEP1_MESSAGES
      : step === 2
      ? STEP2_MESSAGES
      : STEP3_MESSAGES;

  const [msgIndex, setMsgIndex] = useState(0);

  // Rotate messages every 2s
  useEffect(() => {
    const timer = setInterval(() => {
      setMsgIndex((i) => (i + 1) % messages.length);
    }, 2000);
    return () => clearInterval(timer);
  }, [messages.length]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    async function run() {
      try {
        const res = await fetch("/api/generate-itinerary-stream", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(preferences),
          signal: controller.signal,
        });

        if (!res.ok || !res.body) {
          onError("连接流式服务失败");
          return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (!cancelled) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n\n");
          buffer = lines.pop() || "";

          for (const block of lines) {
            const eventMatch = block.match(/^event: (\w+)$/m);
            const dataMatch = block.match(/^data: (.+)$/m);
            if (!eventMatch || !dataMatch) continue;

            const event = eventMatch[1];
            let data: Record<string, unknown> = {};
            try { data = JSON.parse(dataMatch[1]); } catch { continue; }

            if (cancelled) return;

            switch (event) {
              case "progress":
                onStepChange(data.step as 1 | 2 | 3);
                setServerMessage((data.message as string) || null);
                break;
              case "token":
                setTokenCount((prev) => prev + (data.text as string).length);
                break;
              case "done":
                onComplete(data.itinerary as Itinerary);
                return;
              case "error":
                onError(data.message as string || "生成失败");
                return;
            }
          }
        }
      } catch (err) {
        if (!cancelled) {
          onError(err instanceof Error ? err.message : "网络请求失败");
        }
      }
    }

    run();
    return () => { cancelled = true; controller.abort(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
      {/* Map placeholder — 高度与结果页地图一致，避免生成完成时布局跳动 */}
      <div className="lg:col-span-3 rounded-2xl shadow-sm relative overflow-hidden h-[clamp(420px,72vh,820px)]">
        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-50">
          <div className="text-center">
            <div className="text-4xl mb-2">🗺️</div>
            <p className="text-sm text-gray-400">地图加载中...</p>
          </div>
        </div>
      </div>

      {/* Agent working panel */}
      <div className="lg:col-span-2 space-y-3">
        <LoadingSkeleton step={step} />

        {/* Friendly work-in-progress panel */}
        <div className="bg-white rounded-2xl shadow-sm p-5">
          <div className="flex items-center gap-2 mb-4">
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-400 to-indigo-500 flex items-center justify-center text-white text-sm">
              🤖
            </div>
            <div>
              <h3 className="text-sm font-medium text-gray-800">
                旅行规划师工作中
              </h3>
              <p className="text-xs text-gray-400">
                {preferences.city} · {preferences.days}天 ·{" "}
                {preferences.preferences.join("、")}
              </p>
            </div>
          </div>

          {/* Current activity */}
          <div className="bg-blue-50 rounded-xl p-4 mb-3 transition-all duration-500">
            <div className="flex items-start gap-3">
              <span className="text-blue-500 text-lg shrink-0 mt-0.5">💬</span>
              <div>
                <p className="text-sm text-blue-700 font-medium">
                  {messages[msgIndex]}
                </p>
                <p className="text-xs text-blue-400 mt-1">
                  {step === 1
                    ? "第1步/3：分析偏好与城市信息"
                    : step === 2
                    ? "第2步/3：规划路线与交通连接"
                    : "第3步/3：撰写详情与出行贴士"}
                  {serverMessage ? ` · ${serverMessage}` : ""}
                </p>
              </div>
            </div>
          </div>

          {/* Progress dots */}
          <div className="flex items-center gap-2 justify-center">
            {messages.map((_, i) => (
              <span
                key={i}
                className={`w-2 h-2 rounded-full transition-all duration-300 ${
                  i === msgIndex
                    ? "bg-blue-500 scale-125"
                    : "bg-gray-200"
                }`}
              />
            ))}
          </div>

          {/* Data received counter */}
          {tokenCount > 0 && (
            <p className="text-center text-xs text-gray-400 mt-3">
              已收到 {Math.round(tokenCount / 100) * 100}+ 字符的行程数据
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

// ===== Error View =====
function ErrorView({
  message,
  onRetry,
  onModify,
}: {
  message: string;
  onRetry: () => void;
  onModify: () => void;
}) {
  return (
    <div className="max-w-md mx-auto mt-20 text-center">
      <div className="text-5xl mb-4">😕</div>
      <h2 className="text-lg font-semibold text-gray-800 mb-2">
        行程生成失败
      </h2>
      <p className="text-sm text-gray-500 mb-6">{message}</p>
      <div className="flex gap-3 justify-center">
        <button
          onClick={onRetry}
          className="px-5 py-2.5 bg-blue-500 hover:bg-blue-600 text-white rounded-lg text-sm font-medium transition shadow-sm"
        >
          🔄 重试
        </button>
        <button
          onClick={onModify}
          className="px-5 py-2.5 bg-white border border-gray-200 rounded-lg text-sm hover:bg-gray-50 transition shadow-sm"
        >
          ✏️ 修改偏好
        </button>
      </div>
    </div>
  );
}
