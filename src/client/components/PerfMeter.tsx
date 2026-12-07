import { useEffect, useState } from "preact/hooks";
import { FPS_CAPS, perfCounters, resetWindowCounters, summarizePerf, type FpsCap, type PerfSummary } from "../perf.js";

interface PerfMeterProps {
  fpsCap: FpsCap;
  onFpsCapChange: (cap: FpsCap) => void;
  onClose: () => void;
}

interface Snapshot {
  summary: PerfSummary;
  sceneObjects: number;
  canvas: string;
  heapMb: number | null;
}

/**
 * Small performance panel over the map. It measures only while open (its own frame loop costs a
 * little). Browsers do not expose CPU or GPU usage, so the panel points to the task manager for that.
 */
export function PerfMeter({ fpsCap, onFpsCapChange, onClose }: PerfMeterProps) {
  const [snap, setSnap] = useState<Snapshot | null>(null);

  useEffect(() => {
    let frames = 0;
    let worst = 0;
    let last = performance.now();
    let windowStart = last;
    let rafId = 0;
    const onFrame = (now: number) => {
      frames++;
      worst = Math.max(worst, now - last);
      last = now;
      rafId = requestAnimationFrame(onFrame);
    };
    rafId = requestAnimationFrame(onFrame);

    // Long tasks (> 50 ms) block the main thread; not every browser reports them
    let longTaskMs: number | null = null;
    let observer: PerformanceObserver | null = null;
    if (typeof PerformanceObserver !== "undefined" && PerformanceObserver.supportedEntryTypes?.includes("longtask")) {
      longTaskMs = 0;
      observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) longTaskMs = (longTaskMs ?? 0) + entry.duration;
      });
      observer.observe({ type: "longtask" });
    }

    resetWindowCounters();
    const interval = setInterval(() => {
      const now = performance.now();
      const summary = summarizePerf({
        windowMs: now - windowStart,
        browserFrames: frames,
        worstFrameMs: worst,
        pixiFrames: perfCounters.pixiFrames,
        pixiMs: perfCounters.pixiMs,
        sceneRebuilds: perfCounters.sceneRebuilds,
        longTaskMs,
      });
      const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
      setSnap({
        summary,
        sceneObjects: perfCounters.sceneObjects,
        canvas: `${perfCounters.canvasWidth}×${perfCounters.canvasHeight}`,
        heapMb: memory ? Math.round(memory.usedJSHeapSize / 1048576) : null,
      });
      frames = 0;
      worst = 0;
      windowStart = now;
      if (longTaskMs !== null) longTaskMs = 0;
      resetWindowCounters();
    }, 1000);

    return () => {
      cancelAnimationFrame(rafId);
      clearInterval(interval);
      observer?.disconnect();
    };
  }, []);

  const s = snap?.summary;
  return (
    <div class="perf-meter" onPointerDown={(e) => e.stopPropagation()}>
      <div class="perf-meter-head">
        <span>Performance</span>
        <button type="button" class="perf-meter-close" title="Close (Key: P)" onClick={onClose}>
          ×
        </button>
      </div>
      {!s ? (
        <div class="perf-meter-row">measuring…</div>
      ) : (
        <>
          <div class="perf-meter-row" title="Frames the browser draws per second (time per frame, worst frame)">
            <span>Frames</span>
            <b>{s.fps} fps</b>
            <em>
              {s.avgFrameMs} ms · worst {s.worstFrameMs}
            </em>
          </div>
          <div class="perf-meter-row" title="CPU time the Pixi map needs per frame, and the share of one CPU core">
            <span>Map CPU</span>
            <b>{s.pixiCorePercent}% core</b>
            <em>
              {s.pixiMsPerFrame} ms × {s.pixiFps}/s
            </em>
          </div>
          <div class="perf-meter-row" title="How often all planets and labels of the map are recreated">
            <span>Rebuilds</span>
            <b>{s.rebuildsPerSecond}/s</b>
            <em>{snap!.sceneObjects} objects</em>
          </div>
          <div class="perf-meter-row" title="Share of time the page was frozen by tasks over 50 ms">
            <span>Blocked</span>
            <b>{s.longTaskPercent === null ? "n/a" : `${s.longTaskPercent}%`}</b>
            <em>{snap!.heapMb === null ? "" : `heap ${snap!.heapMb} MB`}</em>
          </div>
          <div class="perf-meter-row" title="Size of the map canvas in device pixels">
            <span>Canvas</span>
            <b>{snap!.canvas}</b>
            <em>px</em>
          </div>
        </>
      )}
      <div class="perf-meter-caps" title="Cap the map animations (stars 5 fps, selection ring 30 fps by default) to compare load">
        <span>Anim cap</span>
        {FPS_CAPS.map((cap) => (
          <button
            key={cap}
            type="button"
            class={cap === fpsCap ? "perf-cap-active" : ""}
            onClick={() => onFpsCapChange(cap)}
          >
            {cap === 0 ? "default" : cap}
          </button>
        ))}
      </div>
      <div class="perf-meter-hint">CPU/GPU %: Chrome Shift+Esc or the OS task manager</div>
    </div>
  );
}
