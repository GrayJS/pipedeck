import { getRealtimeBus, type RealtimeEventPayload } from "@/lib/realtime/events";

export const dynamic = "force-dynamic";

export function GET(request: Request): Response {
  const encoder = new TextEncoder();
  const bus = getRealtimeBus();

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };

      send("connected", { timestamp: new Date().toISOString() });

      const onEvent = (payload: RealtimeEventPayload) => {
        send(payload.type, payload);
      };
      bus.on("event", onEvent);

      const heartbeat = setInterval(() => {
        controller.enqueue(encoder.encode(": keep-alive\n\n"));
      }, 25_000);

      request.signal.addEventListener("abort", () => {
        clearInterval(heartbeat);
        bus.off("event", onEvent);
        try {
          controller.close();
        } catch {
          // stream already closed
        }
      });
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
