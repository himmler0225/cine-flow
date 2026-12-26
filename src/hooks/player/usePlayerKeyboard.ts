import { useEffect, useRef } from "react";
import type { MutableRefObject } from "react";
import type { PlayerUiAction } from "@/hooks/player/playerReducer";
import { UI_DELAY_MS } from "@/constants/timing";
import { throttledSeek, type SeekThrottleState } from "@/utils/seekThrottle";

export function usePlayerKeyboard(
  videoRef: React.RefObject<HTMLVideoElement | null>,
  containerRef: React.RefObject<HTMLDivElement | null>,
  useEmbed: boolean,
  dispatch: React.Dispatch<PlayerUiAction>,
  onNextEpisode?: () => void,
  seekThrottleRef?: MutableRefObject<SeekThrottleState>,
) {
  const pendingSeekTargetRef = useRef<number | null>(null);

  const toggleFullscreen = () => {
    const el = containerRef.current;

    if (!el) return;

    if (document.fullscreenElement) document.exitFullscreen();
    else el.requestFullscreen();
  };

  useEffect(() => {
    if (useEmbed) return;

    const onKey = (e: KeyboardEvent) => {
      if (
        document.activeElement instanceof HTMLInputElement ||
        document.activeElement instanceof HTMLTextAreaElement
      ) {
        return;
      }

      const v = videoRef.current;

      if (!v) return;

      if (e.code === "Space") {
        e.preventDefault();

        if (v.paused) void v.play();
        else v.pause();
      } else if (e.key.toLowerCase() === "m") {
        v.muted = !v.muted;

        dispatch({ type: "setMuted", muted: v.muted });
      } else if (e.key.toLowerCase() === "f") {
        e.preventDefault();

        toggleFullscreen();
      } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();

        const base = pendingSeekTargetRef.current ?? v.currentTime;

        const next =
          e.key === "ArrowRight"
            ? Math.min(v.duration || Infinity, base + 10)
            : Math.max(0, base - 10);

        pendingSeekTargetRef.current = next;

        dispatch({ type: "setProgress", progress: next });

        const commit = () => {
          const video = videoRef.current;

          if (video) video.currentTime = next;

          pendingSeekTargetRef.current = null;
        };

        if (seekThrottleRef) {
          throttledSeek(seekThrottleRef.current, commit, UI_DELAY_MS.seekThrottle);
        } else {
          commit();
        }
      } else if (e.key.toLowerCase() === "n" && onNextEpisode) {
        e.preventDefault();

        onNextEpisode();
      }
    };

    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);
  }, [useEmbed, onNextEpisode, videoRef, dispatch]);

  return { toggleFullscreen };
}
