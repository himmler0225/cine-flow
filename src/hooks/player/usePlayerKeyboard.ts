import { useEffect, useRef, useState } from "react";
import type { PlayerUiAction } from "@/hooks/player/playerReducer";
import type { WebkitPresentationVideo } from "@/hooks/player/usePlayerControls";
import { PLAYER_SEEK_STEP_SEC, UI_DELAY_MS } from "@/constants/timing";
import { createSeekThrottleState, throttledSeek } from "@/utils/seekThrottle";

type LockableOrientation = ScreenOrientation & {
  lock?: (orientation: string) => Promise<void>;
  unlock?: () => void;
};

const screenOrientation = () =>
  typeof screen !== "undefined"
    ? (screen.orientation as LockableOrientation | undefined)
    : undefined;

export function usePlayerKeyboard(
  videoRef: React.RefObject<HTMLVideoElement | null>,
  containerRef: React.RefObject<HTMLDivElement | null>,
  useEmbed: boolean,
  dispatch: React.Dispatch<PlayerUiAction>,
  onNextEpisode?: () => void,
) {
  // iPhone Safari can only fullscreen the <video> itself (native player), which hides
  // every overlay (skip-ad / skip-intro buttons, comments) and can't be forced to
  // landscape. There we fill the viewport ourselves instead (CSS rotates it in portrait).
  const [pseudoFullscreen, setPseudoFullscreen] = useState(false);

  const pseudoRef = useRef(false);

  const seekThrottleRef = useRef(createSeekThrottleState());

  const pendingSeekTargetRef = useRef<number | null>(null);

  const setPseudo = (on: boolean) => {
    pseudoRef.current = on;

    setPseudoFullscreen(on);
  };

  useEffect(() => {
    if (!pseudoFullscreen) return;

    const root = document.documentElement;

    const prev = root.style.overflow;

    root.style.overflow = "hidden";

    return () => {
      root.style.overflow = prev;
    };
  }, [pseudoFullscreen]);

  // Leaving fullscreen any way (Esc, back gesture, system UI) releases the landscape lock.
  useEffect(() => {
    const onChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };

      if (!doc.fullscreenElement && !doc.webkitFullscreenElement) screenOrientation()?.unlock?.();
    };

    document.addEventListener("fullscreenchange", onChange);

    document.addEventListener("webkitfullscreenchange", onChange);

    return () => {
      document.removeEventListener("fullscreenchange", onChange);

      document.removeEventListener("webkitfullscreenchange", onChange);
    };
  }, []);

  const toggleFullscreen = () => {
    if (pseudoRef.current) {
      setPseudo(false);

      return;
    }

    const el = containerRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => void })
      | null;

    const video = videoRef.current as WebkitPresentationVideo | null;

    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => void;
    };

    if (doc.fullscreenElement || doc.webkitFullscreenElement) {
      if (doc.exitFullscreen) void doc.exitFullscreen().catch(() => {});
      else doc.webkitExitFullscreen?.();

      screenOrientation()?.unlock?.();

      return;
    }

    if (el?.requestFullscreen) {
      void el
        .requestFullscreen()
        // Phones: rotate to landscape like native players (Android; ignored elsewhere).
        .then(() =>
          screenOrientation()
            ?.lock?.("landscape")
            .catch(() => {}),
        )
        .catch(() => video?.webkitEnterFullscreen?.());
    } else if (el?.webkitRequestFullscreen) {
      el.webkitRequestFullscreen();
    } else if (el) {
      setPseudo(true);
    } else {
      video?.webkitEnterFullscreen?.();
    }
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

        // Key repeat while held can fire this dozens of times a second; committing every
        // one to currentTime made HLS.js flush and reload fragments mid-seek, which is
        // what caused the stutter. Accumulate the target and commit at most once per
        // UI_DELAY_MS.seekThrottle, with a trailing commit so release lands exactly.
        const base = pendingSeekTargetRef.current ?? v.currentTime;

        const next =
          e.key === "ArrowRight"
            ? Math.min(v.duration || Infinity, base + PLAYER_SEEK_STEP_SEC)
            : Math.max(0, base - PLAYER_SEEK_STEP_SEC);

        pendingSeekTargetRef.current = next;

        throttledSeek(
          seekThrottleRef.current,
          () => {
            const video = videoRef.current;

            if (video) video.currentTime = next;

            pendingSeekTargetRef.current = null;
          },
          UI_DELAY_MS.seekThrottle,
        );
      } else if (e.key.toLowerCase() === "n" && onNextEpisode) {
        e.preventDefault();

        onNextEpisode();
      }
    };

    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);
  }, [useEmbed, onNextEpisode, videoRef, dispatch]);

  return { toggleFullscreen, pseudoFullscreen };
}
