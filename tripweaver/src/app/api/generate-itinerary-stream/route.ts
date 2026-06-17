import { NextRequest } from "next/server";
import { validateGenerateRequest } from "@/lib/itinerary-schema";
import { generateItineraryStream } from "@/services/ai";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const body = await request.json();
  const parsed = validateGenerateRequest(body);
  if (!parsed.success) {
    return new Response(
      JSON.stringify({
        error: "INVALID_PARAMS",
        message: "参数校验失败",
        details: parsed.error.issues.map((i) => ({
          field: i.path.join("."),
          reason: i.message,
        })),
      }),
      { status: 400 }
    );
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
        controller.enqueue(encoder.encode(msg));
      };

      try {
        await generateItineraryStream(parsed.data, (event) => {
          send(event.type, event);
        });
      } catch {
        send("error", { message: "服务器内部错误" });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
