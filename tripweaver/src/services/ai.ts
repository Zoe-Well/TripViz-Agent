import OpenAI from "openai";
import { UserPreferences, Itinerary } from "@/lib/types";
import { buildPrompt } from "@/lib/prompts";

const client = new OpenAI({
  apiKey: process.env.DEEPSEEK_API_KEY || "",
  baseURL: process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/v1",
});

export type StreamEvent =
  | { type: "progress"; step: 1 | 2 | 3; message: string }
  | { type: "token"; text: string }
  | { type: "done"; itinerary: Itinerary }
  | { type: "error"; message: string };

export async function generateItineraryStream(
  prefs: UserPreferences,
  onEvent: (event: StreamEvent) => void
): Promise<void> {
  const prompt = buildPrompt(prefs);
  const maxTokens = Math.min(prefs.days * 3072, 8192); // large enough for reasoning + JSON

  const doStream = async (temperature: number): Promise<string> => {
    onEvent({ type: "progress", step: 1, message: "分析偏好" });
    onEvent({ type: "progress", step: 2, message: "规划路线" });

    const ctrl = new AbortController();
    const response = await client.chat.completions.create(
      {
        model: "deepseek-v4-flash",
        messages: [
          {
            role: "system",
            content:
              "你是资深中国旅游规划师。你必须只输出纯JSON对象。不要markdown、不要解释、不要```。坐标GCJ-02。[经度,纬度]格式。",
          },
          { role: "user", content: prompt },
        ],
        temperature,
        max_tokens: maxTokens,
        stream: true,
      },
      { signal: ctrl.signal }
    );

    onEvent({ type: "progress", step: 3, message: "生成详情" });

    let fullText = "";
    for await (const chunk of response) {
      const delta = chunk.choices[0]?.delta as Record<string, unknown> | undefined;
      const text = (delta?.content as string) || (delta?.reasoning_content as string) || "";
      if (text) {
        fullText += text;
        onEvent({ type: "token", text });
      }
    }

    if (!fullText) {
      throw new Error("AI 返回空内容，请重试");
    }

    return fullText;
  };

  // Parse & validate helper
  const validateRaw = async (raw: string): Promise<Itinerary> => {
    const { parseAIResponse } = await import("@/lib/json-parser");
    const { validateItinerary, normalizeItinerary } = await import("@/lib/itinerary-schema");

    const parsed = parseAIResponse(raw);
    if (!parsed) {
      // Include raw output in error so user can see it in the browser
      const preview = raw.slice(0, 500).replace(/\n/g, "\\n");
      console.error("=== Parse failed, raw length:", raw.length);
      console.error("=== First 500:", raw.slice(0, 500));
      console.error("=== Last 200:", raw.slice(-200));
      throw new Error(`JSON 解析失败。AI 原始输出前500字符: ${preview}${raw.length > 500 ? "..." : ""}`);
    }

    const normalized = normalizeItinerary(parsed);
    const validated = validateItinerary(normalized);
    if (!validated.success) {
      const issues = validated.error.issues
        .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
        .join("; ");
      throw new Error(`校验失败: ${issues}`);
    }

    return validated.data as Itinerary;
  };

  try {
    // Attempt 1
    let raw = await doStream(0.7);

    // Validate with retry
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const itinerary = await validateRaw(raw);
        onEvent({ type: "done", itinerary });
        return;
      } catch (err) {
        const msg = (err as Error).message;
        console.log(`Attempt ${attempt + 1} failed:`, msg);
        if (attempt === 0) {
          onEvent({ type: "token", text: "\n[校验失败，正在重试...]\n" });
          raw = await doStream(0.2);
        } else {
          onEvent({ type: "error", message: `行程生成失败: ${msg}` });
          return;
        }
      }
    }
  } catch (err: unknown) {
    onEvent({
      type: "error",
      message: `AI 服务异常: ${err instanceof Error ? err.message : "网络错误"}`,
    });
  }
}
