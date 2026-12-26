export interface SeekThrottleState {
  lastCommitAt: number;
  trailingTimer: ReturnType<typeof setTimeout> | null;
}

export function createSeekThrottleState(): SeekThrottleState {
  return { lastCommitAt: 0, trailingTimer: null };
}

export function throttledSeek(state: SeekThrottleState, commit: () => void, throttleMs: number) {
  if (state.trailingTimer) {
    clearTimeout(state.trailingTimer);

    state.trailingTimer = null;
  }

  const elapsed = Date.now() - state.lastCommitAt;

  if (elapsed >= throttleMs) {
    state.lastCommitAt = Date.now();

    commit();

    return;
  }

  state.trailingTimer = setTimeout(() => {
    state.lastCommitAt = Date.now();

    state.trailingTimer = null;

    commit();
  }, throttleMs - elapsed);
}

export function resetSeekThrottle(state: SeekThrottleState) {
  if (state.trailingTimer) clearTimeout(state.trailingTimer);

  state.trailingTimer = null;

  state.lastCommitAt = 0;
}
