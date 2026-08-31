import { UserPreferences } from "./types";

export function buildPrompt(prefs: UserPreferences): string {
  const tags = prefs.preferences.join("、");
  const paceMap: Record<string, string> = {
    relaxed: "轻松，每天2-3个地点",
    moderate: "适中，每天3-4个地点",
    intense: "紧凑，每天4-5个地点",
  };

  return `作为中国资深旅游规划专家，请为以下需求生成${prefs.days}天行程：

城市：${prefs.city}
住宿区域：${prefs.accommodation}
偏好：${tags}
节奏：${paceMap[prefs.pace]}

## 核心原则（必须严格遵守）

### 1. 路线顺序优化（最重要！）
- 每天行程必须形成一条流畅的"单向移动路线"，严禁走回头路
- 将城市按地理区域划分（如城西/城东/城北/城南），每天专注一个区域
- 第1个景点离住宿区最近，之后按地理方向依次推进，不走往返
- 每天最后一个景点应在回住宿的方向上，方便返程

### 2. 时间匹配
- 户外景点（山、湖、园林）优先安排在上午 08:00-12:00，光线好且不热
- 室内景点（博物馆、购物、寺庙）适合安排在中午 12:00-15:00
- 夜景/夜市/美食街安排在晚上 18:00 之后
- 正午 11:30-13:30 优先安排午餐，不要安排长时间户外游览
- 每个地点必须有 suggestedTime 字段，精确到小时（如"08:30-10:00"）

### 3. 交通规则
- 以住宿区域"${prefs.accommodation}"为每天起点
- <1km 步行，1-5km 公交/地铁，>5km 打车
- 相邻景点间交通时间应合理（不超过30分钟为宜）

### 4. 其他
- name 必须写地点的**标准全名**（"越秀公园"不是"越秀"，"广州博物馆"不是"市博物馆"），
  后端会用这个名字查真实坐标，名字含糊会导致定位错误
- coordinates 和 accommodationCoords 用 [经度, 纬度]（如 [113.2647, 23.1398]），不要写成 [纬度, 经度]
- 经纬度**必须写满 4 位小数**。只写 2 位（如 [113.26, 23.13]）在地图上就是约 1 公里的方格，
  地点会整体偏移，同一片区域的两个地点还会重合成一个点看不见
- 不用纠结坐标系、也不用精确到米，后端会按地点名统一校正；写出你知道的最接近值就行
- 推荐理由要具体（不写"著名景点"这种废话）

## 输出格式（仅JSON，无解释）
{
  "city": "${prefs.city}",
  "accommodationCoords": [住宿经度4位小数, 住宿纬度4位小数],
  "days": [{
    "dayIndex": 1,
    "theme": "区域名+主题，如 西湖西线自然与美食",
    "stops": [{
      "name": "地点名",
      "type": "景点|餐饮|购物|其他",
      "coordinates": [113.2647, 23.1398],
      "suggestedTime": "08:30-10:00",
      "visitDuration": "X小时",
      "reason": "具体推荐理由",
      "transportFromPrevious": "从${prefs.accommodation}出发，地铁30分钟",
      "tips": "实用贴士"
    }]
  }],
  "generalAdvice": "整体出行建议"
}`;
}
