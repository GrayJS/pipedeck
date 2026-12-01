import fs from "node:fs";
import path from "node:path";
import { Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import zlib from "node:zlib";

const LOG_FILE_PREFIX = "pipedeck-";
const LOG_FILE_REGEX = /^pipedeck-(\d{4}-\d{2}-\d{2})\.log$/;
const GZ_FILE_REGEX = /^pipedeck-(\d{4}-\d{2}-\d{2})\.log\.gz$/;

export function formatLogDateKey(date: Date = new Date(), timeZone?: string): string {
  const tz = timeZone || process.env.DASHBOARD_TIME_ZONE || "UTC";
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback to UTC ISO date if timezone is invalid
  }
  return date.toISOString().slice(0, 10);
}

function parseDateKeyUtcMs(dateKey: string): number {
  return Date.parse(`${dateKey}T00:00:00.000Z`);
}

export async function compressFileToGzip(sourcePath: string, targetGzPath: string): Promise<void> {
  const tmpPath = `${targetGzPath}.tmp-${process.pid}-${Date.now()}`;
  try {
    await pipeline(
      fs.createReadStream(sourcePath),
      zlib.createGzip({ level: zlib.constants.Z_BEST_COMPRESSION }),
      fs.createWriteStream(tmpPath),
    );
    fs.renameSync(tmpPath, targetGzPath);
    fs.unlinkSync(sourcePath);
  } catch (err) {
    if (fs.existsSync(tmpPath)) {
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // ignore cleanup error
      }
    }
    throw err;
  }
}

export async function compressPreviousLogs(options: {
  logDir: string;
  todayKey?: string;
  retentionDays?: number;
  timeZone?: string;
}): Promise<{ compressed: string[]; pruned: string[] }> {
  const { logDir, retentionDays = 30, timeZone } = options;
  const todayKey = options.todayKey ?? formatLogDateKey(new Date(), timeZone);
  const compressed: string[] = [];
  const pruned: string[] = [];

  if (!fs.existsSync(logDir)) {
    return { compressed, pruned };
  }

  const entries = fs.readdirSync(logDir);
  for (const name of entries) {
    const match = LOG_FILE_REGEX.exec(name);
    if (!match) continue;
    const fileDate = match[1];
    if (fileDate >= todayKey) continue;

    const sourcePath = path.join(logDir, name);
    const targetGzPath = path.join(logDir, `${name}.gz`);

    try {
      await compressFileToGzip(sourcePath, targetGzPath);
      compressed.push(`${name}.gz`);
    } catch {
      // Ignore if file is still locked or already compressed by another worker
    }
  }

  // Prune archived .log.gz files older than retentionDays
  if (!fs.existsSync(logDir)) {
    return { compressed, pruned };
  }
  const todayMs = parseDateKeyUtcMs(todayKey);
  const retentionMs = Math.max(1, retentionDays) * 24 * 60 * 60 * 1000;
  let refreshedEntries: string[] = [];
  try {
    refreshedEntries = fs.readdirSync(logDir);
  } catch {
    return { compressed, pruned };
  }
  for (const name of refreshedEntries) {
    const match = GZ_FILE_REGEX.exec(name);
    if (!match) continue;
    const fileDateMs = parseDateKeyUtcMs(match[1]);
    if (Number.isFinite(fileDateMs) && todayMs - fileDateMs > retentionMs) {
      try {
        fs.unlinkSync(path.join(logDir, name));
        pruned.push(name);
      } catch {
        // ignore cleanup errors
      }
    }
  }

  return { compressed, pruned };
}

export class DailyRotatingLogStream extends Writable {
  private readonly logDir: string;
  private readonly retentionDays: number;
  private readonly timeZone?: string;
  private readonly nowFn: () => Date;
  private currentDateKey: string | null = null;
  private currentFd: number | null = null;
  private pendingRotation: Promise<{ compressed: string[]; pruned: string[] }> | null = null;

  constructor(options: {
    logDir: string;
    retentionDays?: number;
    timeZone?: string;
    nowFn?: () => Date;
  }) {
    super();
    this.logDir = options.logDir;
    this.retentionDays = options.retentionDays ?? 30;
    this.timeZone = options.timeZone;
    this.nowFn = options.nowFn ?? (() => new Date());
  }

  private ensureStreamForToday(): void {
    const todayKey = formatLogDateKey(this.nowFn(), this.timeZone);
    if (this.currentDateKey === todayKey && this.currentFd !== null) {
      return;
    }

    const previousKey = this.currentDateKey;
    if (this.currentFd !== null) {
      try {
        fs.closeSync(this.currentFd);
      } catch {
        // ignore close errors
      }
      this.currentFd = null;
    }

    fs.mkdirSync(this.logDir, { recursive: true });
    const logPath = path.join(this.logDir, `${LOG_FILE_PREFIX}${todayKey}.log`);
    this.currentFd = fs.openSync(logPath, "a");
    this.currentDateKey = todayKey;

    if (previousKey && previousKey < todayKey) {
      this.triggerCompression(todayKey);
    }
  }

  private triggerCompression(
    todayKey: string,
  ): Promise<{ compressed: string[]; pruned: string[] }> {
    if (this.pendingRotation) return this.pendingRotation;
    const task = compressPreviousLogs({
      logDir: this.logDir,
      todayKey,
      retentionDays: this.retentionDays,
      timeZone: this.timeZone,
    })
      .catch(() => ({ compressed: [] as string[], pruned: [] as string[] }))
      .finally(() => {
        if (this.pendingRotation === task) {
          this.pendingRotation = null;
        }
      });
    this.pendingRotation = task;
    return task;
  }

  public async rotateIfNeeded(): Promise<{ compressed: string[]; pruned: string[] }> {
    if (this.pendingRotation) {
      await this.pendingRotation;
    }
    const todayKey = formatLogDateKey(this.nowFn(), this.timeZone);
    if (this.currentDateKey && this.currentDateKey < todayKey && this.currentFd !== null) {
      try {
        fs.closeSync(this.currentFd);
      } catch {
        // ignore
      }
      this.currentFd = null;
      this.currentDateKey = null;
    }
    return this.triggerCompression(todayKey);
  }

  override _write(
    chunk: Buffer | string,
    encoding: BufferEncoding,
    callback: (error?: Error | null) => void,
  ): void {
    try {
      this.ensureStreamForToday();
      if (this.currentFd !== null) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding);
        fs.writeSync(this.currentFd, buf);
      }
      callback();
    } catch (err) {
      callback(err instanceof Error ? err : new Error(String(err)));
    }
  }

  override _final(callback: (error?: Error | null) => void): void {
    if (this.currentFd !== null) {
      try {
        fs.closeSync(this.currentFd);
      } catch {
        // ignore
      }
      this.currentFd = null;
    }
    callback();
  }
}
