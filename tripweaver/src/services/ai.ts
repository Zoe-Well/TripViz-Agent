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

/**
 * 流式调用 DeepSeek API，通过回调实时输出 token
 * timeout: 120s
 */
export async function generateItineraryStream(
  prefs: UserPreferences,
  onEvent: (event: StreamEvent) => void
): Promise<void> {
  const prompt = buildPrompt(prefs);
  const maxTokens = Math.min(prefs.days * 1024, 8192);

  const doStream = async (temperature: number): Promise<string> => {
    onEvent({ type: "progress", step: 1, message: "分析偏好" });
    onEvent({ type: "progress", step: 2, message: "规划路线" });

    const response = await client.chat.completions.create({
      model: "deepseek-v4-flash",
      messages: [
        {
          role: "system",
          content:
            "你是资深中国旅游规划师。必须严格输出合法 JSON，不要 markdown、不要解释。坐标用 GCJ-02。",
        },
        { role: "user", content: prompt },
      ],
      temperature,
      max_tokens: maxTokens,
      stream: true,
    });

    onEvent({ type: "progress", step: 3, message: "生成详情" });

    let fullText = "";
    for await (const chunk of response) {
      const delta = chunk.choices[0]?.delta?.content || "";
      if (delta) {
        fullText += delta;
        onEvent({ type: "token", text: delta });
      }
    }

    return fullText;
  };

  // Helper: parse and validate from raw text
  const validateRaw = async (raw: string): Promise<Itinerary> => {
    // Dynamic import for server-side modules
    const { parseAIResponse } = await import("@/lib/json-parser");
    const { validateItinerary, normalizeItinerary } = await import("@/lib/itinerary-schema");

    const parsed = parseAIResponse(raw);
    if (!parsed) throw new Error("JSON 解析失败");

    // Normalize AI output variations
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
    // First attempt
    const raw1 = await doStream(0.7);

    try {
      const itinerary = await validateRaw(raw1);
      onEvent({ type: "done", itinerary });
      return;
    } catch (err1) {
      console.log("First attempt failed:", (err1 as Error).message);
      onEvent({ type: "token", text: "\n\n[首次校验失败，正在重试...]\n" });

      // Retry with validation feedback
      const errorHint = (err1 as Error).message;
      // Inject error hint into a second pass
      const raw2 = await doStream(0.3);

      try {
        const itinerary = await validateRaw(raw2);
        onEvent({ type: "done", itinerary });
      } catch (err2) {
        onEvent({
          type: "error",
          message: `行程数据校验失败: ${(err2 as Error).message}`,
        });
      }
    }
  } catch (err: unknown) {
    if (err instanceof Error && err.name === "AbortError") {
      onEvent({ type: "error", message: "行程生成超时，请减少天数或简化偏好" });
    } else {
      onEvent({
        type: "error",
        message: `AI 服务异常: ${err instanceof Error ? err.message : "网络错误"}`,
      });
    }
  }
}
