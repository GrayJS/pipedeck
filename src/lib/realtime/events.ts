import { EventEmitter } from "node:events";

export type RealtimeEventType = "pipeline.updated" | "job.updated" | "sync.status";

export interface RealtimeEventPayload {
  type: RealtimeEventType;
  projectId?: number;
  pipelineId?: number;
  jobId?: number;
  status?: string;
  timestamp: string;
}

const globalForBus = globalThis as typeof globalThis & {
  __pipedeckEventBus?: EventEmitter;
};

export function getRealtimeBus(): EventEmitter {
  if (!globalForBus.__pipedeckEventBus) {
    const bus = new EventEmitter();
    bus.setMaxListeners(200);
    globalForBus.__pipedeckEventBus = bus;
  }
  return globalForBus.__pipedeckEventBus;
}

export function publishRealtimeEvent(event: Omit<RealtimeEventPayload, "timestamp">): void {
  const payload: RealtimeEventPayload = {
    ...event,
    timestamp: new Date().toISOString(),
  };
  getRealtimeBus().emit("event", payload);
}
