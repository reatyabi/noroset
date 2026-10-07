import { getJson, postJson } from "@/lib/auth-client";

/** An unread alert delivered over SSE and stored in the member's ring-buffer. */
export type RealtimeNotification = {
  id: string;
  type: string;
  tenantId: string;
  module: string;
  entityId: string;
  title: string;
  message: string;
  ts: string;
  read?: boolean;
};

/** Fetch the member's bounded unread ring-buffer. */
export function getNotifications(): Promise<RealtimeNotification[]> {
  return getJson<RealtimeNotification[]>("/realtime/notifications");
}

/** Mark alerts as read (all, or only the supplied `ids`). */
export function markNotificationsRead(ids?: string[]): Promise<RealtimeNotification[]> {
  return postJson<RealtimeNotification[]>("/realtime/notifications/read", {
    ids,
  });
}
