/**
 * 三层 JSON 解析策略
 * 1. 直接 JSON.parse
 * 2. 提取 markdown 代码块
 * 3. 正则匹配最外层 JSON 对象
 */
export function parseAIResponse(raw: string): object | null {
  // 清理可能的 BOM 和首尾空白
  const cleaned = raw.trim().replace(/^﻿/, "");

  // Layer 1: 直接解析
  try {
    return JSON.parse(cleaned);
  } catch {
    // 继续下一层
  }

  // Layer 2: 提取 ```json ... ``` 或 ``` ... ``` 代码块
  const codeBlockMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (codeBlockMatch) {
    try {
      return JSON.parse(codeBlockMatch[1].trim());
    } catch {
      // 继续下一层
    }
  }

  // Layer 3: 正则匹配最外层 JSON 对象（贪婪）
  const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      return JSON.parse(jsonMatch[0]);
    } catch {
      // 继续
    }
  }

  // Layer 4: DeepSeek v4 reasoning mode — model outputs thinking text THEN JSON
  // Find the LAST { and parse from there
  const lastBrace = cleaned.lastIndexOf("{");
  if (lastBrace >= 0) {
    const fromJson = cleaned.slice(lastBrace);
    // Try progressively shorter substrings (in case of trailing noise)
    for (let end = fromJson.length; end > lastBrace; end = fromJson.lastIndexOf("}", end - 1) + 1) {
      try {
        return JSON.parse(fromJson.slice(0, end));
      } catch {
        // keep trying shorter
      }
    }
    // Last resort: try the whole thing from the last {
    try {
      return JSON.parse(fromJson);
    } catch {
      // all layers exhausted
    }
  }

  return null;
}
