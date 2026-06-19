// ===== 用户偏好 =====
export type Preference = "美食" | "历史" | "自然" | "购物" | "亲子" | "夜生活";
export type Pace = "relaxed" | "moderate" | "intense";

export interface UserPreferences {
  city: string;
  days: number;
  accommodation: string;        // 住宿区域，如"西湖区"、"市中心"
  preferences: Preference[];
  pace: Pace;
}

// ===== 行程数据 =====
export type StopType = "景点" | "餐饮" | "购物" | "其他";

export interface Stop {
  name: string;
  type: StopType;
  coordinates: [number, number]; // [经度, 纬度], GCJ-02
  visitDuration: string;
  suggestedTime: string;         // 建议停留时段，如"8:30-10:00"
  reason: string;
  transportFromPrevious: string;
  tips: string;
}

export interface Day {
  dayIndex: number;
  theme: string;
  stops: Stop[];
}

export interface Itinerary {
  city: string;
  accommodationCoords?: [number, number]; // [经度, 纬度], GCJ-02, 住宿坐标
  days: Day[];
  generalAdvice: string;
}

// ===== 应用状态 =====
export type AppPhase = "collecting" | "generating" | "result" | "error";
export type GenerationStep = 1 | 2 | 3;

export interface ChatMessage {
  role: "user" | "bot";
  text: string;
}

export interface AppState {
  phase: AppPhase;
  generationStep: GenerationStep | null;
  preferences: UserPreferences | null;
  itinerary: Itinerary | null;
  chatHistory: ChatMessage[];
  error: string | null;
  selectedDay: number | null;
}

// ===== API 类型 =====
export interface GenerateRequest {
  city: string;
  days: number;
  preferences: Preference[];
  pace: Pace;
}

export interface ApiError {
  error: string;
  message: string;
  retryable?: boolean;
  details?: { field: string; reason: string }[];
}
