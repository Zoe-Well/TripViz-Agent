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

  // Layer 4: 推理模型可能先输出思考文本再输出 JSON。
  // 不能用贪婪正则或"找最后一个 {"——思考里常出现 [113.26, 23.12] 这类括号，
  // 而最后一个 { 通常是嵌套在内部的子对象。只能从每个 { 起逐字符配平。
  const balanced = extractBalancedObject(cleaned);
  if (balanced) {
    try {
      return JSON.parse(balanced);
    } catch {
      // all layers exhausted
    }
  }

  return null;
}

/**
 * 从文本中提取第一个「花括号配平且能解析」的 JSON 对象。
 * 依次以每个 { 为起点尝试，配平时跳过字符串字面量内的括号和转义字符。
 * 返回 null 表示没有完整对象（通常意味着输出被截断）。
 */
function extractBalancedObject(text: string): string | null {
  for (let start = text.indexOf("{"); start >= 0; start = text.indexOf("{", start + 1)) {
    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let i = start; i < text.length; i++) {
      const ch = text[i];

      if (escaped) {
        escaped = false;
        continue;
      }
      if (inString) {
        if (ch === "\\") escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') {
        inString = true;
        continue;
      }

      if (ch === "{") {
        depth++;
      } else if (ch === "}") {
        depth--;
        if (depth === 0) {
          const candidate = text.slice(start, i + 1);
          try {
            JSON.parse(candidate);
            return candidate;
          } catch {
            break; // 这个起点配平了但内容不合法，换下一个 {
          }
        }
      }
    }
  }

  return null;
}
