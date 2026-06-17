import { NextRequest, NextResponse } from "next/server";
import { validateGenerateRequest } from "@/lib/itinerary-schema";
import { generateItineraryStream } from "@/services/ai";
import { Itinerary } from "@/lib/types";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = validateGenerateRequest(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "INVALID_PARAMS",
          message: "参数校验失败",
          details: parsed.error.issues.map((i) => ({
            field: i.path.join("."),
            reason: i.message,
          })),
        },
        { status: 400 }
      );
    }

    // Collect streaming result into a single response
    const result: { itinerary: Itinerary | null; error: string | null } = {
      itinerary: null,
      error: null,
    };

    await generateItineraryStream(parsed.data, (event) => {
      if (event.type === "done") {
        result.itinerary = event.itinerary;
      } else if (event.type === "error") {
        result.error = event.message;
      }
    });

    if (result.itinerary) {
      return NextResponse.json(result.itinerary);
    }

    const errorMsg = result.error || "生成失败";
    const status = errorMsg.includes("超时") ? 504 : 500;
    return NextResponse.json(
      {
        error: errorMsg.includes("超时") ? "TIMEOUT" : "GENERATION_FAILED",
        message: errorMsg,
        retryable: true,
      },
      { status }
    );
  } catch {
    return NextResponse.json(
      {
        error: "INTERNAL_ERROR",
        message: "服务器内部错误，请稍后重试",
        retryable: true,
      },
      { status: 500 }
    );
  }
}
