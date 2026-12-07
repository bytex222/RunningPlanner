"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LngLat } from "@/types/route";
import { haversine } from "@/lib/geo";

/** Ignore fixes less accurate than this (metres). */
const MAX_ACCURACY_M = 30;
/** Only record a new point once the user has moved this far (metres). */
const MIN_STEP_M = 20;

export interface UseTracking {
  tracking: boolean;
  error: boolean;
  start: () => void;
  stop: () => void;
  toggle: () => void;
}

/**
 * Follow the device's GPS position. Every fix goes to `onFix` (e.g. to move a
 * marker); fixes that are accurate enough and far enough from the last
 * recorded one go to `onPoint` so they can be appended to the route.
 */
export function useTracking({
  onFix,
  onPoint,
}: {
  onFix: (p: LngLat) => void;
  onPoint: (p: LngLat) => void;
}): UseTracking {
  const [tracking, setTracking] = useState(false);
  const [error, setError] = useState(false);
  const watchId = useRef<number | null>(null);
  const last = useRef<LngLat | null>(null);
  const wakeLock = useRef<{ release(): Promise<void> } | null>(null);
  const cbs = useRef({ onFix, onPoint });
  useEffect(() => {
    cbs.current = { onFix, onPoint };
  }, [onFix, onPoint]);

  const releaseWakeLock = () => {
    void wakeLock.current?.release().catch(() => {});
    wakeLock.current = null;
  };

  const stop = useCallback(() => {
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
    watchId.current = null;
    last.current = null;
    releaseWakeLock();
    setTracking(false);
  }, []);

  const start = useCallback(() => {
    if (watchId.current !== null) return;
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setError(true);
      return;
    }
    setError(false);
    setTracking(true);
    last.current = null;
    watchId.current = navigator.geolocation.watchPosition(
      (pos) => {
        const p: LngLat = [pos.coords.longitude, pos.coords.latitude];
        setError(false);
        cbs.current.onFix(p);
        if (pos.coords.accuracy > MAX_ACCURACY_M) return;
        if (last.current && haversine(last.current, p) < MIN_STEP_M) return;
        last.current = p;
        cbs.current.onPoint(p);
      },
      (err) => {
        setError(true);
        // Permission denied is final; other errors (timeout, no signal) may recover.
        if (err.code === err.PERMISSION_DENIED) stop();
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
    );
    // Browsers pause GPS when the screen sleeps; keep it awake where supported.
    const wl = (navigator as Navigator & { wakeLock?: { request(type: "screen"): Promise<{ release(): Promise<void> }> } })
      .wakeLock;
    wl?.request("screen")
      .then((lock) => {
        if (watchId.current === null) void lock.release().catch(() => {});
        else wakeLock.current = lock;
      })
      .catch(() => {});
  }, [stop]);

  const toggle = useCallback(() => (watchId.current === null ? start() : stop()), [start, stop]);

  useEffect(() => stop, [stop]);

  return { tracking, error, start, stop, toggle };
}
