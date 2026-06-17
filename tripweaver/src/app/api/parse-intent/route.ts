import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";

const client = new OpenAI({
  apiKey: process.env.DEEPSEEK_API_KEY || "",
  baseURL: process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/v1",
});

export async function POST(request: NextRequest) {
  try {
    const { message } = await request.json();
    if (!message || typeof message !== "string") {
      return NextResponse.json(
        { error: "Missing message" },
        { status: 400 }
      );
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    const response = await client.chat.completions.create(
      {
        model: "deepseek-v4-flash",
        messages: [
          {
            role: "system",
            content: `你是一个旅游意图解析器。从用户输入中提取：city(城市名), days(天数，默认2), preferences(兴趣标签数组), pace(体力)。
只输出JSON，不要解释。如果不能确定，对应字段返回null。

输出格式：
{"city":"城市名"|null,"days":数字,"preferences":["美食"|"历史"|"自然"|"购物"|"亲子"|"夜生活"]|[],"pace":"relaxed"|"moderate"|"intense"|null}`,
          },
          { role: "user", content: message },
        ],
        temperature: 0.1,
        max_tokens: 150,
      },
      { signal: controller.signal }
    );

    clearTimeout(timeout);

    const raw = response.choices[0]?.message?.content || "{}";
    // Extract JSON
    const json = raw.match(/\{[\s\S]*\}/)?.[0] || "{}";

    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(json);
    } catch {
      parsed = {};
    }

    return NextResponse.json({
      city: typeof parsed.city === "string" ? parsed.city : null,
      days:
        typeof parsed.days === "number" && parsed.days >= 1 && parsed.days <= 7
          ? parsed.days
          : 2,
      preferences: Array.isArray(parsed.preferences)
        ? parsed.preferences.filter((p) =>
            ["美食", "历史", "自然", "购物", "亲子", "夜生活"].includes(
              p as string
            )
          )
        : [],
      pace: ["relaxed", "moderate", "intense"].includes(
        parsed.pace as string
      )
        ? (parsed.pace as string)
        : null,
    });
  } catch (err) {
    // Timeout or error → return empty, client falls back
    console.error("Parse intent error:", err);
    return NextResponse.json({
      city: null,
      days: 2,
      preferences: [],
      pace: null,
    });
  }
}
