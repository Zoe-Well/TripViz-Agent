import { UserPreferences } from "./types";

export function buildPrompt(prefs: UserPreferences): string {
  const tags = prefs.preferences.join("、");
  const paceMap: Record<string, string> = {
    relaxed: "轻松，每天2-3个地点",
    moderate: "适中，每天3-4个地点",
    intense: "紧凑，每天4-5个地点",
  };

  return `作为中国旅游规划专家，请为以下需求生成${prefs.days}天行程：

城市：${prefs.city}
偏好：${tags}
节奏：${paceMap[prefs.pace]}

要求：
- 同天景点就近安排，避免远距离奔波
- 交通：<1km步行，1-5km公交，>5km打车
- 坐标用GCJ-02坐标系
- 推荐理由要具体

按此JSON格式输出（仅JSON，无解释）：
{
  "city": "${prefs.city}",
  "days": [{
    "dayIndex": 1,
    "theme": "主题",
    "stops": [{
      "name": "地点名",
      "type": "景点|餐饮|购物|其他",
      "coordinates": [lng, lat],
      "visitDuration": "X小时",
      "reason": "推荐理由",
      "transportFromPrevious": "交通方式",
      "tips": "贴士"
    }]
  }],
  "generalAdvice": "建议"
}`;
}
