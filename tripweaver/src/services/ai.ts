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
  // 推理模型的 reasoning_content 也计入 max_tokens。实测 2 天行程光思考就吃掉约 6000 token，
  // 旧上限 8192 连思考都装不下，JSON 必然被截断（finish_reason=length）。
  // 各模型硬上限不同，可用 DEEPSEEK_MAX_TOKENS 覆盖。
  const maxTokens =
    Number(process.env.DEEPSEEK_MAX_TOKENS) ||
    Math.min(8192 + prefs.days * 1536, 16384);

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
              "你是资深中国旅游规划师。你必须只输出纯JSON对象。不要markdown、不要解释、不要```。坐标用[经度,纬度]格式，大致准确即可，后端会按地点名统一校正。",
          },
          { role: "user", content: prompt },
        ],
        temperature,
        max_tokens: maxTokens,
        stream: true,
        // DeepSeek V4 系列默认开启思考模式，且思维链计入 max_tokens。
        // 本任务只需要结构化 JSON，思考除了烧额度没有收益：
        // 实测它输出 33824 字推理后正文一个字都没轮到就被截断。
        // 这是 DeepSeek 专有参数，OpenAI SDK 类型里没有，用 spread 绕过字面量多余属性检查。
        ...({ thinking: { type: "disabled" } } as object),
      },
      { signal: ctrl.signal }
    );

    onEvent({ type: "progress", step: 3, message: "生成详情" });

    let fullText = ""; // 只累积 content —— 这才是喂给 JSON 解析器的答案
    let reasoningLen = 0; // 思考内容只用于前端进度显示，绝不参与解析
    let finishReason: string | null = null;

    for await (const chunk of response) {
      const choice = chunk.choices[0];
      const delta = choice?.delta as Record<string, unknown> | undefined;
      if (choice?.finish_reason) finishReason = choice.finish_reason;

      const reasoning = (delta?.reasoning_content as string) || "";
      if (reasoning) {
        reasoningLen += reasoning.length;
        onEvent({ type: "token", text: reasoning });
      }

      const content = (delta?.content as string) || "";
      if (content) {
        fullText += content;
        onEvent({ type: "token", text: content });
      }
    }

    // 思考写满了额度、正文一个字都没轮到。这是 max_tokens 不够，不是"返回空内容"
    if (!fullText) {
      throw new Error(
        reasoningLen > 0
          ? `模型输出了 ${reasoningLen} 字推理内容后被 max_tokens(${maxTokens}) 截断，未产出 JSON。请调大 DEEPSEEK_MAX_TOKENS。`
          : "AI 返回空内容，请重试"
      );
    }

    // 正文被截断时 JSON 必然不完整，在这里就报准原因，别让解析器背锅
    if (finishReason === "length") {
      throw new Error(
        `输出被 max_tokens(${maxTokens}) 截断，JSON 不完整（正文 ${fullText.length} 字、推理 ${reasoningLen} 字）。请调大 DEEPSEEK_MAX_TOKENS。`
      );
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

    // 校验（失败重试一次）。坐标校正必须留在这个循环外面 ——
    // 否则地理编码里任何意外抛错都会被误判成"AI 输出不合法"，白白重跑一次生成。
    let itinerary: Itinerary | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        itinerary = await validateRaw(raw);
        break;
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
    if (!itinerary) return;

    // AI 的坐标只是大致位置，而且它算不出 GCJ-02 偏移。
    // 这里按地点名逐个查真实坐标并统一成 GCJ-02，与 MapView 的高德瓦片对齐。
    // 请求是串行的（各数据源都有限流），配了 AMAP_KEY 走高德约 0.35s/个，
    // 退回 Nominatim 则是 1.1s/个 —— 十几个地点会花几秒到几十秒。
    const { refineItineraryCoordinates } = await import("@/services/geocoding");
    const { itinerary: refined, stats } = await refineItineraryCoordinates(
      itinerary,
      prefs.accommodation,
      (done, total) =>
        onEvent({ type: "progress", step: 3, message: `校正坐标 ${done}/${total}` })
    );

    // 校正失败不该假装成功。地理编码不可用时前端要如实说明坐标只是 AI 估算的。
    if (stats.unreachable) {
      onEvent({
        type: "progress",
        step: 3,
        message: "坐标校正服务不可用，坐标为 AI 估算值",
      });
    }

    onEvent({ type: "done", itinerary: refined });
  } catch (err: unknown) {
    onEvent({
      type: "error",
      message: `AI 服务异常: ${err instanceof Error ? err.message : "网络错误"}`,
    });
  }
}
