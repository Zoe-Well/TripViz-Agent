"use client";

import { useState, useRef, useEffect } from "react";
import {
  ChatMessage,
  UserPreferences,
  Preference,
  Pace,
} from "@/lib/types";
import { PreferenceForm } from "./PreferenceForm";

interface Props {
  chatHistory: ChatMessage[];
  onAddMessage: (role: "user" | "bot", text: string) => void;
  onPreferencesConfirmed: (prefs: UserPreferences) => void;
  initialPreferences: UserPreferences | null;
}

export function ChatPanel({
  chatHistory,
  onAddMessage,
  onPreferencesConfirmed,
  initialPreferences,
}: Props) {
  const [input, setInput] = useState("");
  const [step, setStep] = useState<"city" | "prefs" | "pace">("city");
  const [parsing, setParsing] = useState(false);
  const [city, setCity] = useState(initialPreferences?.city || "");
  const [days, setDays] = useState(initialPreferences?.days || 2);
  const [preferences, setPreferences] = useState<Preference[]>(
    initialPreferences?.preferences || []
  );
  const [pace, setPace] = useState<Pace | null>(
    initialPreferences?.pace || null
  );
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const welcomedRef = useRef(false);

  // Welcome message — only once per mount
  useEffect(() => {
    if (!welcomedRef.current && chatHistory.length === 0) {
      welcomedRef.current = true;
      onAddMessage(
        "bot",
        "你好！我是 TripWeaver，你的专属旅游规划助手 🗺️\n\n直接告诉我你想去哪——城市、天数、喜欢什么类型，我都能理解。"
      );
    }
  }, [chatHistory.length, onAddMessage]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatHistory]);

  const addMessage = (role: "user" | "bot", text: string) => {
    onAddMessage(role, text);
  };

  const handleSend = async () => {
    const text = input.trim();
    if (!text || parsing) return;
    setInput("");

    if (step === "city") {
      addMessage("user", text);
      setParsing(true);

      // Use AI to extract city/days/preferences from natural language
      try {
        const res = await fetch("/api/parse-intent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: text }),
        });

        const parsed = await res.json();
        const detectedCity: string | null = parsed.city;
        const detectedDays: number = Math.min(14, Math.max(1, parsed.days || 2));
        const detectedPrefs: Preference[] = parsed.preferences || [];
        const detectedPace: Pace | null = parsed.pace || null;

        if (detectedCity) {
          setCity(detectedCity);
          setDays(detectedDays);
          setParsing(false);

          if (detectedPrefs.length > 0) {
            setPreferences(detectedPrefs);
            if (detectedPace) {
              // AI extracted everything — skip straight to confirmation
              setPace(detectedPace);
              addMessage(
                "bot",
                `好的！我完全理解了：${detectedCity}、${detectedDays}天、偏好${detectedPrefs.join("、")}、节奏${detectedPace === "relaxed" ? "轻松" : detectedPace === "moderate" ? "适中" : "紧凑"} 🎯\n\n马上为你生成专属行程～ 🚀`
              );
              setTimeout(() => {
                onPreferencesConfirmed({
                  city: detectedCity,
                  days: detectedDays,
                  preferences: detectedPrefs,
                  pace: detectedPace,
                });
              }, 1200);
            } else {
              addMessage(
                "bot",
                `好的！我理解你想去${detectedCity}玩${detectedDays}天，偏好${detectedPrefs.join("、")} 👍\n\n最后确认：你喜欢轻松、适中还是紧凑的节奏？`
              );
              setStep("pace");
            }
          } else {
            addMessage(
              "bot",
              `${detectedCity}是个很棒的选择！${detectedDays}天行程 😊\n\n接下来告诉我你喜欢什么类型——美食、历史、自然、购物、亲子还是夜生活？`
            );
            setStep("prefs");
          }
        } else {
          // AI couldn't detect a city
          setParsing(false);
          addMessage(
            "bot",
            "我需要知道你想去哪个城市～直接告诉我城市名即可，比如'想去南昌'、'周末去成都' 🗺️"
          );
        }
      } catch {
        setParsing(false);
        addMessage(
          "bot",
          "抱歉解析出错了 😅 请直接告诉我城市名，比如'想去南昌'～"
        );
      }
      return;
    }

    // Parse preferences from text (step === "prefs") — also use AI for robustness
    if (step === "prefs") {
      addMessage("user", text);
      setParsing(true);

      try {
        const res = await fetch("/api/parse-intent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: text }),
        });
        const parsed = await res.json();
        const detectedPrefs: Preference[] = parsed.preferences || [];
        const detectedPace: Pace | null = parsed.pace || null;

        if (detectedPrefs.length > 0) {
          setPreferences(detectedPrefs);
        } else {
          // Fallback keyword matching
          const kw: Preference[] = [];
          if (text.includes("美食") || text.includes("吃")) kw.push("美食");
          if (text.includes("历史") || text.includes("古迹")) kw.push("历史");
          if (text.includes("自然") || text.includes("风景")) kw.push("自然");
          if (text.includes("购物") || text.includes("买")) kw.push("购物");
          if (text.includes("亲子") || text.includes("孩子")) kw.push("亲子");
          if (text.includes("夜生活") || text.includes("酒吧")) kw.push("夜生活");
          if (kw.length > 0) setPreferences(kw);
          else setPreferences(["自然", "美食"]);
        }

        setParsing(false);

        if (detectedPace) {
          // User mentioned pace too — skip pace step
          setPace(detectedPace);
          const paceLabel = detectedPace === "relaxed" ? "轻松" : detectedPace === "moderate" ? "适中" : "紧凑";
          addMessage(
            "bot",
            `明白了！${paceLabel}节奏，偏好${detectedPrefs.length > 0 ? detectedPrefs.join("、") : "自然、美食"} 🎯\n\n马上为你生成专属行程～ 🚀`
          );
          setTimeout(() => {
            onPreferencesConfirmed({
              city,
              days,
              preferences: preferences.length > 0 ? preferences : ["自然", "美食"],
              pace: detectedPace,
            });
          }, 1200);
        } else {
          addMessage(
            "bot",
            "明白了～最后确认一下：你喜欢轻松慢游还是紧凑高效的节奏？"
          );
          setStep("pace");
        }
      } catch {
        setPreferences(["自然", "美食"]);
        setParsing(false);
        addMessage("bot", "明白了～最后确认一下：你喜欢轻松慢游还是紧凑高效的节奏？");
        setStep("pace");
      }
    }
  };

  const handlePaceConfirm = (p: Pace) => {
    setPace(p);
    addMessage(
      "user",
      `体力强度：${p === "relaxed" ? "轻松" : p === "moderate" ? "适中" : "紧凑"}`
    );

    setTimeout(() => {
      addMessage("bot", "太棒了！我已经了解了你的偏好，马上为你生成专属行程～ 🚀");
    }, 300);

    setTimeout(() => {
      onPreferencesConfirmed({
        city,
        days,
        preferences: preferences.length > 0 ? preferences : ["自然", "美食"],
        pace: p,
      });
    }, 1000);
  };

  const quickStart = (
    quickCity: string,
    quickDays: number,
    quickPrefs: Preference[]
  ) => {
    setCity(quickCity);
    setDays(quickDays);
    setPreferences(quickPrefs);
    addMessage(
      "user",
      `想去${quickCity}玩${quickDays}天，喜欢${quickPrefs.join("和")}`
    );
    setTimeout(() => {
      addMessage(
        "bot",
        `好的！${quickCity}是个很棒的目的地 😊\n\n再确认一下——你更喜欢轻松漫游还是紧凑打卡的节奏？`
      );
      setStep("pace");
    }, 500);
  };

  return (
    <div className="max-w-2xl mx-auto">
      {/* Messages */}
      <div className="space-y-4 mb-4 min-h-[300px]">
        {chatHistory.map((msg, i) => (
          <div
            key={i}
            className={`flex gap-3 fade-in ${
              msg.role === "user" ? "flex-row-reverse" : ""
            }`}
          >
            <div
              className={`w-8 h-8 rounded-full flex items-center justify-center text-white text-sm shrink-0 ${
                msg.role === "bot"
                  ? "bg-gradient-to-br from-blue-400 to-blue-600"
                  : "bg-gradient-to-br from-emerald-400 to-emerald-600"
              }`}
            >
              {msg.role === "bot" ? "🤖" : "👤"}
            </div>
            <div
              className={`rounded-2xl px-4 py-3 shadow-sm max-w-[80%] ${
                msg.role === "bot"
                  ? "bg-white rounded-tl-none"
                  : "bg-blue-500 text-white rounded-tr-none"
              }`}
            >
              <p className="text-sm whitespace-pre-line">{msg.text}</p>
            </div>
          </div>
        ))}
        {parsing && (
          <div className="flex gap-3 fade-in">
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-400 to-blue-600 flex items-center justify-center text-white text-sm shrink-0">
              🤖
            </div>
            <div className="bg-white rounded-2xl rounded-tl-none px-4 py-3 shadow-sm">
              <div className="flex gap-1">
                <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
                <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
                <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
              </div>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Preference form inline */}
      {step === "prefs" && (
        <div className="mb-4 fade-in">
          <PreferenceForm
            selectedPreferences={
              preferences.length > 0 ? preferences : ["自然", "美食"]
            }
            onPreferencesChange={setPreferences}
            selectedPace={null}
            onPaceChange={() => {}}
            inline
          />
          <button
            onClick={() => {
              if (preferences.length === 0) {
                setPreferences(["自然", "美食"]);
              }
              addMessage(
                "bot",
                "明白了～最后确认一下：你喜欢轻松慢游还是紧凑高效的节奏？"
              );
              setStep("pace");
            }}
            className="mt-3 w-full py-2 bg-blue-500 text-white rounded-lg text-sm font-medium hover:bg-blue-600 transition"
          >
            确认偏好 →
          </button>
        </div>
      )}

      {/* Pace selection */}
      {step === "pace" && (
        <div className="mb-4 fade-in bg-white rounded-2xl p-4 shadow-sm">
          <p className="text-sm text-gray-500 mb-3">请选择体力强度：</p>
          <div className="flex gap-2 flex-wrap">
            <button
              onClick={() => handlePaceConfirm("relaxed")}
              className="px-4 py-2 border border-gray-200 rounded-full text-sm hover:bg-green-50 hover:border-green-300 transition"
            >
              🚶 轻松
            </button>
            <button
              onClick={() => handlePaceConfirm("moderate")}
              className="px-4 py-2 border border-gray-200 rounded-full text-sm hover:bg-blue-50 hover:border-blue-300 transition"
            >
              🚶‍♂️ 适中
            </button>
            <button
              onClick={() => handlePaceConfirm("intense")}
              className="px-4 py-2 border border-gray-200 rounded-full text-sm hover:bg-orange-50 hover:border-orange-300 transition"
            >
              🏃 紧凑
            </button>
          </div>
        </div>
      )}

      {/* Quick start chips */}
      {step === "city" && !parsing && (
        <div className="flex flex-wrap gap-2 mb-4">
          <button
            onClick={() => quickStart("杭州", 2, ["自然", "美食"])}
            className="px-4 py-2 bg-white border border-gray-200 rounded-full text-sm hover:border-blue-300 hover:bg-blue-50 transition shadow-sm"
          >
            🌿 杭州 · 自然+美食 · 2天
          </button>
          <button
            onClick={() => quickStart("北京", 3, ["历史", "美食"])}
            className="px-4 py-2 bg-white border border-gray-200 rounded-full text-sm hover:border-blue-300 hover:bg-blue-50 transition shadow-sm"
          >
            🏯 北京 · 历史+美食 · 3天
          </button>
          <button
            onClick={() => quickStart("成都", 2, ["美食", "自然"])}
            className="px-4 py-2 bg-white border border-gray-200 rounded-full text-sm hover:border-blue-300 hover:bg-blue-50 transition shadow-sm"
          >
            🐼 成都 · 美食+自然 · 2天
          </button>
        </div>
      )}

      {/* Input area */}
      {step !== "pace" && (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4">
          <div className="flex gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSend()}
              disabled={parsing}
              placeholder={
                parsing
                  ? "正在理解你的需求..."
                  : step === "city"
                  ? "直接说：想去哪里、几天、喜欢什么..."
                  : "输入你的偏好..."
              }
              className="flex-1 px-4 py-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100 disabled:bg-gray-50"
            />
            <button
              onClick={handleSend}
              disabled={!input.trim() || parsing}
              className="px-5 py-3 bg-blue-500 hover:bg-blue-600 disabled:bg-gray-300 text-white rounded-xl text-sm font-medium transition shadow-sm"
            >
              发送
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
