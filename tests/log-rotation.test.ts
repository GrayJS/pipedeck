import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import { compressPreviousLogs, DailyRotatingLogStream } from "@/lib/log-rotator";

describe("Daily log rotation, gzip compression, and retention pruning", () => {
  let tmpDir = "";

  afterEach(() => {
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = "";
    }
  });

  it("compresses previous-day .log files to .log.gz, removes originals, keeps today's log, and prunes expired archives", async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pipedeck-logs-"));

    const yesterdayContent = '{"level":30,"msg":"yesterday event"}\n'.repeat(200);
    const todayContent = '{"level":30,"msg":"today event"}\n';

    fs.writeFileSync(path.join(tmpDir, "pipedeck-2026-11-30.log"), yesterdayContent, "utf8");
    fs.writeFileSync(path.join(tmpDir, "pipedeck-2026-12-01.log"), todayContent, "utf8");
    // Expired archive (20 days old, retentionDays = 14)
    fs.writeFileSync(path.join(tmpDir, "pipedeck-2026-11-10.log.gz"), zlib.gzipSync("old archive"));
    // Non-expired archive (5 days old)
    fs.writeFileSync(
      path.join(tmpDir, "pipedeck-2026-11-26.log.gz"),
      zlib.gzipSync("recent archive"),
    );

    const res = await compressPreviousLogs({
      logDir: tmpDir,
      todayKey: "2026-12-01",
      retentionDays: 14,
    });

    expect(res.compressed).toEqual(["pipedeck-2026-11-30.log.gz"]);
    expect(res.pruned).toEqual(["pipedeck-2026-11-10.log.gz"]);

    // Original yesterday .log removed, compressed .log.gz exists and is much smaller
    expect(fs.existsSync(path.join(tmpDir, "pipedeck-2026-11-30.log"))).toBe(false);
    const gzPath = path.join(tmpDir, "pipedeck-2026-11-30.log.gz");
    expect(fs.existsSync(gzPath)).toBe(true);
    const gzBytes = fs.readFileSync(gzPath);
    expect(gzBytes.length).toBeLessThan(Buffer.byteLength(yesterdayContent) / 5);
    expect(zlib.gunzipSync(gzBytes).toString("utf8")).toBe(yesterdayContent);

    // Today's log stays uncompressed and intact
    expect(fs.readFileSync(path.join(tmpDir, "pipedeck-2026-12-01.log"), "utf8")).toBe(
      todayContent,
    );
    // Recent archive kept, expired archive deleted
    expect(fs.existsSync(path.join(tmpDir, "pipedeck-2026-11-26.log.gz"))).toBe(true);
    expect(fs.existsSync(path.join(tmpDir, "pipedeck-2026-11-10.log.gz"))).toBe(false);
  });

  it("rotates DailyRotatingLogStream across date boundaries and compresses the previous day", async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pipedeck-stream-"));
    let fakeNow = new Date("2026-11-30T23:59:50.000Z");

    const stream = new DailyRotatingLogStream({
      logDir: tmpDir,
      retentionDays: 14,
      timeZone: "UTC",
      nowFn: () => fakeNow,
    });

    await new Promise<void>((resolve, reject) => {
      stream.write('{"msg":"day1"}\n', (err) => (err ? reject(err) : resolve()));
    });
    expect(fs.existsSync(path.join(tmpDir, "pipedeck-2026-11-30.log"))).toBe(true);

    // Advance clock to next day
    fakeNow = new Date("2026-12-01T00:00:05.000Z");
    await new Promise<void>((resolve, reject) => {
      stream.write('{"msg":"day2"}\n', (err) => (err ? reject(err) : resolve()));
    });

    // Wait for compression to complete
    await stream.rotateIfNeeded();
    await new Promise<void>((resolve) => stream.end(() => resolve()));

    expect(fs.existsSync(path.join(tmpDir, "pipedeck-2026-12-01.log"))).toBe(true);
    expect(fs.existsSync(path.join(tmpDir, "pipedeck-2026-11-30.log.gz"))).toBe(true);
    expect(fs.existsSync(path.join(tmpDir, "pipedeck-2026-11-30.log"))).toBe(false);
  });
});
