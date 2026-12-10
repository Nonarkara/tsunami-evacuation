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
  /** Called when the clock ticks (every ~50ms) */
  onTime: (seconds: number) => void;
  /** Called when water should update (every ~200ms) */
  onWater?: (seconds: number) => void;
  /** Called when exercise finishes */
  onFinish?: () => void;
  /** Called to draw the camera (every frame) */
  drawCamera?: () => void;
  /** Maximum frame interval in ms before anti-teleport kicks in */
  maxFrameMs?: number;
}

export interface PlaybackClockControls {
  /** Current exercise time in seconds */
  seconds: number;
  /** Whether the exercise is currently playing */
  isPlaying: boolean;
  /** Start the exercise */
  start: () => void;
  /** Pause the exercise */
  pause: () => void;
  /** Reset the exercise to time 0 */
  reset: () => void;
  /** Seek to a specific time */
  seek: (seconds: number) => void;
  /** Set playback rate (no-op; rate comes from options) */
  setRate: (rate: number) => void;
}

export function usePlaybackClock(options: PlaybackClockOptions): PlaybackClockControls {
  const {
    duration,
  } = options;

  const [seconds, setSeconds] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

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

  const tick = useCallback(() => {
    if (!playbackRunning.current) return;

    const { rate, updateWater, onTime, onWater, onFinish, drawCamera, maxFrameMs = 250 } = latest.current;
    const now = performance.now();
    const elapsedMs = now - lastFrameTime.current;
    lastFrameTime.current = now;

    // Anti-teleport guard: don't advance if frame took too long
    const newTime = advancePlayback(playbackSeconds.current, elapsedMs, rate, duration, maxFrameMs);
    playbackSeconds.current = newTime;

    if (drawCamera) drawCamera();

    if (newTime >= duration) {
      // Exercise finished
      playbackRunning.current = false;
      setIsPlaying(false);
      setSeconds(newTime);
      if (updateWater) onWater?.(newTime);
      onFinish?.();
      if (animationFrameId.current) {
        cancelAnimationFrame(animationFrameId.current);
        animationFrameId.current = null;
      }
      return;
    }

    // Update reading clock (~50ms)
    if (now - lastReadingTime.current >= 50) {
      setSeconds(newTime);
      onTime(newTime);
      lastReadingTime.current = now;
    }

    // Update water clock (~200ms)
    if (updateWater && onWater && now - lastWaterTime.current >= 200) {
      onWater(newTime);
      lastWaterTime.current = now;
    }

    animationFrameId.current = requestAnimationFrame(tick);
  }, [duration]);

  const start = useCallback(() => {
    if (duration <= 0) return;
    if (playbackSeconds.current >= duration) {
      setSeconds(0);
      playbackSeconds.current = 0;
    }
    setIsPlaying(true);
    playbackRunning.current = true;
    lastFrameTime.current = performance.now();
    lastReadingTime.current = performance.now();
    lastWaterTime.current = performance.now();
    tick();
  }, [duration, tick]);

  const pause = useCallback(() => {
    playbackRunning.current = false;
    if (animationFrameId.current !== null) cancelAnimationFrame(animationFrameId.current);
    animationFrameId.current = null;
    setIsPlaying(false);
  }, []);

  const reset = useCallback(() => {
    playbackRunning.current = false;
    setSeconds(0);
    playbackSeconds.current = 0;
    setIsPlaying(false);
    if (animationFrameId.current) {
      cancelAnimationFrame(animationFrameId.current);
      animationFrameId.current = null;
    }
  }, []);

  const seek = useCallback((newSeconds: number) => {
    const clamped = Math.max(0, Math.min(duration, newSeconds));
    setSeconds(clamped);
    playbackSeconds.current = clamped;
    if (latest.current.updateWater) latest.current.onWater?.(clamped);
    if (!playbackRunning.current) {
      // If paused, still update the display
      latest.current.onTime(clamped);
    }
  }, [duration]);

  const setRate = useCallback((_newRate: number) => {
    // Rate is passed via options prop, so this is a no-op in this hook
    // The parent component should update the rate prop
  }, []);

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
    start,
    pause,
    reset,
    seek,
    setRate,
  };
}