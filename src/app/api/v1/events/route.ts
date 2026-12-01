import { getRealtimeBus, type RealtimeEventPayload } from "@/lib/realtime/events";

export const dynamic = "force-dynamic";

export function GET(request: Request): Response {
  const encoder = new TextEncoder();
  const bus = getRealtimeBus();

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      let heartbeat: ReturnType<typeof setInterval> | null = null;

      const cleanup = () => {
        if (closed) return;
        closed = true;
        if (heartbeat) {
          clearInterval(heartbeat);
          heartbeat = null;
        }
        bus.off("event", onEvent);
        try {
          controller.close();
        } catch {
          // stream already closed
        }
      };

      const safeEnqueue = (chunk: Uint8Array) => {
        if (closed) return;
        try {
          controller.enqueue(chunk);
        } catch {
          cleanup();
        }
      };

      const send = (event: string, data: unknown) => {
        safeEnqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };

      const onEvent = (payload: RealtimeEventPayload) => {
        send(payload.type, payload);
      };

      send("connected", { timestamp: new Date().toISOString() });
      bus.on("event", onEvent);

      heartbeat = setInterval(() => {
        safeEnqueue(encoder.encode(": keep-alive\n\n"));
      }, 25_000);

      request.signal.addEventListener("abort", cleanup);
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
