"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ToastProvider, toastManager } from "@/components/ui/toast";
import { getApiUrl } from "@/lib/auth-client";
import {
  getNotifications,
  markNotificationsRead,
  type RealtimeNotification,
} from "@/lib/realtime-api";
import { readWorkspaceUi } from "./taskbar/workspace-ui-store";

/** Global event dispatched for every live event (views subscribe to repaint). */
export const REALTIME_EVENT = "noroset:realtime";

type RealtimeEventDetail = RealtimeNotification;

interface RealtimeContextValue {
  notifications: RealtimeNotification[];
  unreadCount: number;
  connected: boolean;
  markRead: (ids: string[]) => Promise<void>;
  markAllRead: () => Promise<void>;
  /** Client-side dismissal (removes from the visible ring-buffer). */
  dismiss: (ids: string[]) => void;
  dismissAll: () => void;
}

const RealtimeContext = createContext<RealtimeContextValue | null>(null);

function isNotification(value: unknown): value is RealtimeNotification {
  return (
    !!value &&
    typeof value === "object" &&
    typeof (value as RealtimeNotification).id === "string" &&
    typeof (value as RealtimeNotification).type === "string"
  );
}

/**
 * Mounts at the workspace shell root so every module shares one SSE connection,
 * one notification bell state, and one toast surface.
 */
export function RealtimeProvider({ children }: { children: ReactNode }) {
  const [notifications, setNotifications] = useState<RealtimeNotification[]>([]);
  const [connected, setConnected] = useState(false);
  const sourceRef = useRef<EventSource | null>(null);

  // Initial ring-buffer load + SSE connection.
  useEffect(() => {
    let cancelled = false;

    void getNotifications()
      .then((rows) => {
        if (!cancelled) setNotifications(rows);
      })
      .catch(() => {
        /* non-fatal: the stream will still populate on the next event */
      });

    const source = new EventSource(`${getApiUrl()}/realtime/stream`);
    sourceRef.current = source;

    source.onopen = () => setConnected(true);
    source.onerror = () => setConnected(false);

    source.onmessage = (event) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(event.data);
      } catch {
        return;
      }
      if (!isNotification(parsed)) return;
      const notification = parsed as RealtimeNotification;

      setNotifications((prev) => {
        const withoutDuplicate = prev.filter((n) => n.id !== notification.id);
        return [{ ...notification, read: false }, ...withoutDuplicate].slice(0, 20);
      });

      // Fire a transient toast for the incoming background event — only when
      // the Notification Center is closed and Do-Not-Disturb is off (a focus
      // session silences non-critical popups; alerts still land in the center).
      const ui = readWorkspaceUi();
      if (!ui.dnd && !ui.notificationCenterOpen) {
        toastManager.add({
          title: notification.title,
          description: notification.message,
          type: "info",
          timeout: 5000,
        });
      }

      // Let data views invalidate / repaint instantly.
      window.dispatchEvent(
        new CustomEvent<RealtimeEventDetail>(REALTIME_EVENT, { detail: notification }),
      );
    };

    return () => {
      cancelled = true;
      source.close();
      sourceRef.current = null;
      setConnected(false);
    };
  }, []);

  const markRead = useCallback(async (ids: string[]) => {
    try {
      const next = await markNotificationsRead(ids);
      setNotifications(next);
    } catch {
      /* optimistic UI already handled; ignore */
    }
  }, []);

  const markAllRead = useCallback(async () => {
    try {
      const next = await markNotificationsRead();
      setNotifications(next);
    } catch {
      /* ignore */
    }
  }, []);

  const dismiss = useCallback((ids: string[]) => {
    setNotifications((prev) => prev.filter((n) => !ids.includes(n.id)));
  }, []);

  const dismissAll = useCallback(() => {
    setNotifications([]);
  }, []);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );

  const value = useMemo<RealtimeContextValue>(
    () => ({ notifications, unreadCount, connected, markRead, markAllRead, dismiss, dismissAll }),
    [notifications, unreadCount, connected, markRead, markAllRead, dismiss, dismissAll],
  );

  return (
    <ToastProvider
      // `bottom-end` resolves to the physical bottom-left in this RTL app,
      // stacking toasts adjacent to the transparent left sidebar. The viewport
      // inset is bumped to clear the fixed `w-14` sidebar rail.
      position="bottom-end"
      viewportClassName="[--toast-inset:--spacing(16)] sm:[--toast-inset:--spacing(16)]"
    >
      <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>
    </ToastProvider>
  );
}

export function useRealtime(): RealtimeContextValue {
  const ctx = useContext(RealtimeContext);
  if (!ctx) throw new Error("useRealtime must be used within a RealtimeProvider");
  return ctx;
}

/**
 * Subscribes a data view to live events. `onEvent` fires for every matching
 * `module` (or every event when `module` is omitted).
 */
export function useRealtimeSubscription(
  module: string | null,
  onEvent: (n: RealtimeNotification) => void,
) {
  const onEventRef = useRef(onEvent);

  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<RealtimeEventDetail>).detail;
      if (!isNotification(detail)) return;
      if (module && detail.module !== module) return;
      onEventRef.current(detail);
    };
    window.addEventListener(REALTIME_EVENT, handler);
    return () => window.removeEventListener(REALTIME_EVENT, handler);
  }, [module]);
}
