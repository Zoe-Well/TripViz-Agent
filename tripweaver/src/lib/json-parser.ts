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

  // Layer 3: 正则匹配最外层 JSON 对象
  const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      return JSON.parse(jsonMatch[0]);
    } catch {
      // 全部失败
    }
  }

  return null;
}
