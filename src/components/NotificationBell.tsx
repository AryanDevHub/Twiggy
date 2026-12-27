"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";

interface NotificationDTO {
  id: string;
  type: string;
  title: string;
  message: string;
  orderId: string | null;
  readAt: string | null;
  createdAt: string;
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [items, setItems] = useState<NotificationDTO[]>([]);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications?limit=20", {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        unreadCount?: number;
        notifications?: NotificationDTO[];
      };
      setUnreadCount(data.unreadCount ?? 0);
      setItems(data.notifications ?? []);
    } catch {
      // Ignore transient network errors
    }
  }, []);

  useEffect(() => {
    void refresh();
    const onCommerceUpdate = () => void refresh();
    window.addEventListener("twiggy:commerce-updated", onCommerceUpdate);
    return () => {
      window.removeEventListener("twiggy:commerce-updated", onCommerceUpdate);
    };
  }, [refresh]);

  const markRead = async (notificationId: string) => {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notificationId }),
    });
    await refresh();
  };

  const markAllRead = async () => {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAllRead: true }),
    });
    await refresh();
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void refresh();
        }}
        aria-label="Notifications"
        className="relative flex items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[#FAF8F5] p-2 text-[#57534E] transition-colors hover:border-[#EA580C] hover:text-[#EA580C]"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#EA580C] px-1 font-mono text-[10px] font-bold text-white">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-3 top-16 z-50 rounded-2xl border border-[var(--border-hairline)] bg-[#FFFFFF] p-3 shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80">
          <div className="mb-2 flex items-center justify-between border-b border-[var(--border-hairline)] pb-2">
            <span className="text-xs font-bold text-[#1C1917]">
              Notifications {unreadCount > 0 ? `(${unreadCount})` : ""}
            </span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllRead()}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#EA580C] hover:underline"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            )}
          </div>

          {items.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#78716C]">
              No notifications yet. Order updates will appear here.
            </p>
          ) : (
            <div className="max-h-72 space-y-1.5 overflow-y-auto">
              {items.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    if (!n.readAt) void markRead(n.id);
                  }}
                  className={`w-full rounded-xl p-2.5 text-left transition-colors ${
                    n.readAt
                      ? "bg-[#FAF8F5] text-[#57534E]"
                      : "border border-[#EA580C]/20 bg-[#FFF7ED] text-[#1C1917]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold">{n.title}</span>
                    {!n.readAt && (
                      <span className="h-2 w-2 shrink-0 rounded-full bg-[#EA580C]" />
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-[#57534E]">
                    {n.message}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
