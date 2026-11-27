import { useCallback, useEffect, useRef, useState } from 'react';
import { SERVICE_IDS, type ServiceId, type ServiceState, type TrialResult } from '../sim/types';

/** Service states at virtual time t, reconstructed from recorded transitions. */
export function statesAt(result: TrialResult, t: number): Record<ServiceId, ServiceState> {
  const out = {} as Record<ServiceId, ServiceState>;
  for (const s of SERVICE_IDS) out[s] = 'operational';
  for (const tr of result.transitions) {
    if (tr.t > t) break;
    out[tr.service] = tr.state;
  }
  return out;
}

export function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/**
 * Accelerated playback of a finished (pre-computed) simulation.
 * `speed` = simulated seconds per real second. Real elapsed time is tracked separately.
 */
export function usePlayback(result: TrialResult | null, speed: number) {
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [realMs, setRealMs] = useState(0);
  // The result the current clock belongs to. Until the reset effect runs for a new result,
  // the stale clock must not be reported (otherwise a new run briefly looks "done").
  const [owner, setOwner] = useState<TrialResult | null>(null);
  const raf = useRef<number | null>(null);
  const last = useRef<number | null>(null);
  const end = result?.durationSeconds ?? 0;

  const stop = useCallback(() => {
    if (raf.current !== null) cancelAnimationFrame(raf.current);
    raf.current = null;
    last.current = null;
    setPlaying(false);
  }, []);

  useEffect(() => {
    stop();
    setT(0);
    setRealMs(0);
    setOwner(result);
    if (!result) return;
    if (prefersReducedMotion()) {
      setT(result.durationSeconds);
      return;
    }
    setPlaying(true);
  }, [result, stop]);

  useEffect(() => {
    if (!playing || !result) return;
    const tick = (now: number) => {
      const dt = last.current === null ? 0 : now - last.current;
      last.current = now;
      setRealMs((r) => r + dt);
      setT((prev) => {
        const next = Math.min(end, prev + (dt / 1000) * speed);
        if (next >= end) setPlaying(false);
        return next;
      });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => {
      if (raf.current !== null) cancelAnimationFrame(raf.current);
      raf.current = null;
      last.current = null;
    };
  }, [playing, result, speed, end]);

  const current = owner === result;
  return {
    t: current ? t : 0,
    playing,
    realMs: current ? realMs : 0,
    done: !!result && current && t >= end,
    pause: stop,
    resume: () => result && t < end && setPlaying(true),
    skip: () => {
      stop();
      setT(end);
    },
    restart: () => {
      stop();
      setT(0);
      setRealMs(0);
      setPlaying(true);
    },
  };
}
