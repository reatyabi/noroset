"use client";

import { useSyncExternalStore } from "react";

/**
 * Module-level external store for the Taskbar / Notification Center.
 *
 * Keeping this outside React (a `useSyncExternalStore` snapshot) means both the
 * UI components (Taskbar, NotificationCenter) and non-React event handlers (the
 * SSE `onmessage` in `RealtimeProvider`) can read the *same* live state without
 * threading props or nesting contexts. It mirrors how `toastManager` is a
 * module singleton in this codebase.
 */

export type FocusStatus = "idle" | "running" | "paused";
export type Presence = "online" | "busy";

export interface WorkspaceUiState {
  focusStatus: FocusStatus;
  /** Configured session length in seconds. */
  focusDurationSeconds: number;
  /** Seconds remaining in the active focus session. */
  focusRemainingSeconds: number;
  /** Do Not Disturb — suppresses non-critical popups while focusing. */
  dnd: boolean;
  /** Whether the Notification Center popover is currently open. */
  notificationCenterOpen: boolean;
  /** Whether the Quick Settings flyout is currently open. */
  quickSettingsOpen: boolean;
  /** Manual presence (Online / Busy). "In Focus" is derived from focusStatus. */
  presence: Presence;
}

/** Selectable focus durations (minutes) offered by the session panel + hover presets. */
export const FOCUS_DURATION_PRESETS = [15, 25, 45] as const;

const DEFAULT_DURATION_MINUTES = 25;
const DEFAULT_DURATION_SECONDS = DEFAULT_DURATION_MINUTES * 60;

let state: WorkspaceUiState = {
  focusStatus: "idle",
  focusDurationSeconds: DEFAULT_DURATION_SECONDS,
  focusRemainingSeconds: DEFAULT_DURATION_SECONDS,
  dnd: false,
  notificationCenterOpen: false,
  quickSettingsOpen: false,
  presence: "online",
};

const listeners = new Set<() => void>();
let intervalId: ReturnType<typeof setInterval> | null = null;

function emit() {
  for (const listener of Array.from(listeners)) listener();
}

function patch(partial: Partial<WorkspaceUiState>) {
  state = { ...state, ...partial };
  emit();
}

function getSnapshot(): WorkspaceUiState {
  return state;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Non-reactive read for imperative handlers (e.g. SSE `onmessage`). */
export function readWorkspaceUi(): WorkspaceUiState {
  return state;
}

function stopInterval() {
  if (intervalId !== null) {
    clearInterval(intervalId);
    intervalId = null;
  }
}

function tick() {
  if (state.focusStatus !== "running") return;
  const next = state.focusRemainingSeconds - 1;
  if (next <= 0) {
    patch({ focusRemainingSeconds: 0, focusStatus: "idle" });
    stopInterval();
    return;
  }
  patch({ focusRemainingSeconds: next });
}

export const workspaceUi = {
  startFocus() {
    if (state.focusStatus === "running") return;
    patch({ focusStatus: "running" });
    stopInterval();
    intervalId = setInterval(tick, 1000);
  },
  pauseFocus() {
    if (state.focusStatus !== "running") return;
    patch({ focusStatus: "paused" });
    stopInterval();
  },
  resetFocus() {
    stopInterval();
    patch({
      focusStatus: "idle",
      focusRemainingSeconds: state.focusDurationSeconds,
    });
  },
  setFocusDuration(minutes: number) {
    const seconds = Math.max(1, Math.round(minutes)) * 60;
    stopInterval();
    patch({
      focusStatus: "idle",
      focusDurationSeconds: seconds,
      focusRemainingSeconds: seconds,
    });
  },
  toggleDnd() {
    patch({ dnd: !state.dnd });
  },
  setNotificationCenterOpen(open: boolean) {
    patch({ notificationCenterOpen: open });
  },
  setQuickSettingsOpen(open: boolean) {
    patch({ quickSettingsOpen: open });
  },
  setPresence(presence: Presence) {
    patch({ presence });
  },
};

/** React hook: re-renders on every store change. */
export function useWorkspaceUi(): WorkspaceUiState {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** Formats remaining seconds as zero-padded `MM:SS`. */
export function formatFocusTime(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(minutes)}:${pad(seconds)}`;
}
