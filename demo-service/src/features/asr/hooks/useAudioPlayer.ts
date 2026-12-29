"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export function useAudioPlayer(fileUrl: string | null, duration: number) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);

  const durationRef = useRef(duration);
  durationRef.current = duration;

  useEffect(() => {
    setPlaying(false);
    setCurrentTime(0);
    const el = audioRef.current;
    if (el) {
      try {
        el.pause();
        el.currentTime = 0;
      } catch {
        /* not loaded yet */
      }
    }
  }, [fileUrl]);

  const seek = useCallback((time: number) => {
    const max = durationRef.current > 0 ? durationRef.current : Number.POSITIVE_INFINITY;
    const safe = Math.max(0, Math.min(max, Number.isFinite(time) ? time : 0));
    setCurrentTime(safe);
    const el = audioRef.current;
    if (el) {
      try {
        el.currentTime = safe;
      } catch {
        /* not seekable yet */
      }
    }
  }, []);

  const toggle = useCallback(() => {
    const el = audioRef.current;
    if (!el || !fileUrl) return;
    if (el.paused) {
      void el
        .play()
        .then(() => setPlaying(true))
        .catch(() => setPlaying(false));
    } else {
      el.pause();
      setPlaying(false);
    }
  }, [fileUrl]);

  const onTimeUpdate = useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    setCurrentTime(el.currentTime || 0);
  }, []);

  const onEnded = useCallback(() => {
    setPlaying(false);
    setCurrentTime(0);
    const el = audioRef.current;
    if (el) {
      try {
        el.currentTime = 0;
      } catch {
        /* noop */
      }
    }
  }, []);

  const onLoadedMetadata = useCallback((event: React.SyntheticEvent<HTMLAudioElement>) => {
    const el = event.currentTarget;
    if (Number.isFinite(el.duration) && el.duration > 0 && durationRef.current <= 0) {
      durationRef.current = el.duration;
    }
  }, []);

  return {
    audioRef,
    playing,
    currentTime,
    seek,
    toggle,
    onTimeUpdate,
    onEnded,
    onLoadedMetadata,
  };
}
