"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LngLat } from "@/types/route";
import { haversine } from "@/lib/geo";
import { geolocationErrorMessage, geolocationUnavailableReason } from "@/lib/geolocation";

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
 * Failures go to `onError` with a user-facing explanation; `fatal` means
 * tracking has stopped (e.g. permission denied) rather than still retrying.
 */
export function useTracking({
  onFix,
  onPoint,
  onError,
}: {
  onFix: (p: LngLat) => void;
  onPoint: (p: LngLat) => void;
  onError?: (message: string, fatal: boolean) => void;
}): UseTracking {
  const [tracking, setTracking] = useState(false);
  const [error, setError] = useState(false);
  const watchId = useRef<number | null>(null);
  const last = useRef<LngLat | null>(null);
  const wakeLock = useRef<{ release(): Promise<void> } | null>(null);
  const cbs = useRef({ onFix, onPoint, onError });
  useEffect(() => {
    cbs.current = { onFix, onPoint, onError };
  }, [onFix, onPoint, onError]);

  /** Keep the screen on while tracking, where supported (browsers pause GPS when it sleeps). */
  const acquireWakeLock = useCallback(() => {
    if (wakeLock.current) return;
    const wl = (navigator as Navigator & { wakeLock?: { request(type: "screen"): Promise<{ release(): Promise<void> }> } })
      .wakeLock;
    wl?.request("screen")
      .then((lock) => {
        if (watchId.current === null) void lock.release().catch(() => {});
        else wakeLock.current = lock;
      })
      .catch(() => {});
  }, []);

  // The browser drops the wake lock whenever the page is hidden (tab switch, screen
  // off); take it again when the page comes back while still tracking.
  useEffect(() => {
    if (!tracking) return;
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      wakeLock.current = null; // already released by the browser
      acquireWakeLock();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [tracking, acquireWakeLock]);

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
    const unavailable = geolocationUnavailableReason();
    if (unavailable) {
      setError(true);
      cbs.current.onError?.(unavailable, true);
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
        const fatal = err.code === err.PERMISSION_DENIED;
        if (fatal) stop();
        cbs.current.onError?.(
          fatal || err.code !== err.TIMEOUT
            ? geolocationErrorMessage(err)
            : "Weak GPS signal — still trying to find your position…",
          fatal,
        );
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
    );
    acquireWakeLock();
  }, [stop, acquireWakeLock]);

  const toggle = useCallback(() => (watchId.current === null ? start() : stop()), [start, stop]);

  useEffect(() => stop, [stop]);

  return { tracking, error, start, stop, toggle };
}
