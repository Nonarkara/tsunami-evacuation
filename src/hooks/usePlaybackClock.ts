import { useCallback, useRef, useState, useEffect } from 'react';
import { advancePlayback } from '../playback';

/** Elapsed simulation time between visible animation frames.
 * A background tab or a long render stall must not teleport a walker ahead.
 * Re-exported from playback.ts for consumers that need the pure function. */
export { advancePlayback };

export interface PlaybackClockOptions {
  /** Current playback rate (1×, 5×, 30×, 120×) */
  rate: number;
  /** Total exercise duration in seconds */
  duration: number;
  /** Whether water animation is active */
  updateWater: boolean;
  /** Called when water should update (every ~200ms) */
  onWater?: (seconds: number) => void;
  /** Called to draw the camera (every frame) */
  drawCamera?: (seconds: number) => void;
  /** Minimum wall time between reading snapshots during continuous playback */
  readingIntervalMs?: number;
  /** Maximum frame interval in ms before anti-teleport kicks in */
  maxFrameMs?: number;
}

export interface PlaybackClockControls {
  /** Current exercise time in seconds */
  seconds: number;
  /** Whether the exercise is currently playing */
  isPlaying: boolean;
  /** True after several consecutive frames were too late to advance safely. */
  stalled: boolean;
  /** Start the exercise */
  start: () => void;
  /** Pause the exercise */
  pause: () => void;
  /** Seek to a specific time */
  seek: (seconds: number) => void;
}

export function usePlaybackClock(options: PlaybackClockOptions): PlaybackClockControls {
  const {
    duration,
  } = options;

  const [seconds, setSeconds] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [stalled, setStalled] = useState(false);
  const lateFrames = useRef(0);

  const playbackSeconds = useRef(0);
  const playbackRunning = useRef(false);
  const lastFrameTime = useRef(performance.now());
  const lastReadingTime = useRef(performance.now());
  const lastWaterTime = useRef(performance.now());
  const animationFrameId = useRef<number | null>(null);

  const latest = useRef(options);
  latest.current = options;

  // Reset when duration changes (e.g., model or hazard changed)
  useEffect(() => {
    if (playbackRunning.current) {
      playbackRunning.current = false;
      setIsPlaying(false);
      if (animationFrameId.current) {
        cancelAnimationFrame(animationFrameId.current);
        animationFrameId.current = null;
      }
    }
    // Don't auto-reset seconds here; let the component decide via reset()
  }, [duration]);

  const pause = useCallback(() => {
    if (!playbackRunning.current) return;
    playbackRunning.current = false;
    if (animationFrameId.current !== null) cancelAnimationFrame(animationFrameId.current);
    animationFrameId.current = null;
    setSeconds(playbackSeconds.current);
    if (latest.current.updateWater) latest.current.onWater?.(playbackSeconds.current);
    setIsPlaying(false);
  }, []);

  const tick = useCallback(() => {
    if (!playbackRunning.current) return;

    const { rate, updateWater, onWater, drawCamera, readingIntervalMs = 50, maxFrameMs = 250 } = latest.current;
    const now = performance.now();
    const elapsedMs = now - lastFrameTime.current;
    lastFrameTime.current = now;

    // One late frame can come from a tile or resize. If playback cannot
    // advance for three consecutive frames, hold the clock and let the
    // learner choose how to resume.
    lateFrames.current = elapsedMs > maxFrameMs ? lateFrames.current + 1 : 0;
    if (lateFrames.current >= 3) {
      pause();
      if (!document.hidden) setStalled(true);
      return;
    }

    // Anti-teleport guard: don't advance if frame took too long
    const newTime = advancePlayback(playbackSeconds.current, elapsedMs, rate, duration, maxFrameMs);
    playbackSeconds.current = newTime;

    drawCamera?.(newTime);
    if (!playbackRunning.current) return;

    if (newTime >= duration) {
      // Exercise finished
      playbackRunning.current = false;
      setIsPlaying(false);
      setSeconds(newTime);
      if (updateWater) onWater?.(newTime);
      if (animationFrameId.current) {
        cancelAnimationFrame(animationFrameId.current);
        animationFrameId.current = null;
      }
      return;
    }

    if (now - lastReadingTime.current >= readingIntervalMs) {
      setSeconds(newTime);
      lastReadingTime.current = now;
    }

    // Update water clock (~200ms)
    if (updateWater && onWater && now - lastWaterTime.current >= 200) {
      onWater(newTime);
      lastWaterTime.current = now;
    }

    animationFrameId.current = requestAnimationFrame(tick);
  }, [duration, pause]);

  const start = useCallback(() => {
    if (duration <= 0 || playbackRunning.current) return;
    setStalled(false);
    lateFrames.current = 0;
    if (playbackSeconds.current >= duration) {
      setSeconds(0);
      playbackSeconds.current = 0;
    }
    setIsPlaying(true);
    playbackRunning.current = true;
    lastFrameTime.current = performance.now();
    lastReadingTime.current = performance.now();
    lastWaterTime.current = performance.now();
    animationFrameId.current = requestAnimationFrame(tick);
  }, [duration, tick]);

  const seek = useCallback((newSeconds: number) => {
    setStalled(false);
    lateFrames.current = 0;
    const clamped = Math.max(0, Math.min(duration, newSeconds));
    playbackSeconds.current = clamped;
    setSeconds(clamped);
    if (latest.current.updateWater) latest.current.onWater?.(clamped);
  }, [duration]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (animationFrameId.current) {
        cancelAnimationFrame(animationFrameId.current);
      }
    };
  }, []);

  return {
    seconds,
    isPlaying,
    stalled,
    start,
    pause,
    seek,
  };
}
