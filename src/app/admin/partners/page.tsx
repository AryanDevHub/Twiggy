"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";

interface ApplicationRow {
  id: string;
  applicantUserId: string;
  restaurantName: string;
  ownerName: string;
  phone: string;
  city: string;
  address: string;
  cuisine: string;
  description: string;
  openHours: string;
  fssaiNumber: string;
  initialMenuJson: Array<{
    name: string;
    category?: string;
    price: number;
    vegType: string;
  }>;
  status: "PENDING" | "APPROVED" | "REJECTED";
  reviewedById: string | null;
  reviewNote: string | null;
  approvedRestaurantId: string | null;
  createdAt: string;
}

export default function AdminPartnersPage() {
  const [adminTab, setAdminTab] = useState<
    "applications" | "commissions" | "disputes" | "audit"
  >("applications");
  const [apps, setApps] = useState<ApplicationRow[]>([]);
  const [filter, setFilter] = useState<"PENDING" | "APPROVED" | "REJECTED" | "ALL">("PENDING");
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<"401" | "403" | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectTargetId, setRejectTargetId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  const [defaultBps, setDefaultBps] = useState(1800);
  const [defaultBpsReason, setDefaultBpsReason] = useState("");
  const [restaurants, setRestaurants] = useState<
    Array<{
      id: string;
      name: string;
      city: string;
      cuisine: string;
      isOpen: boolean;
      isSuspended: boolean;
      suspendedReason: string | null;
      commissionBps: number;
    }>
  >([]);
  const [disputesData, setDisputesData] = useState<{
    ledgerSummary: {
      totalGrossFoodPaise: string;
      totalCommissionPaise: string;
      totalRefundsPaise: string;
      netRestaurantEarningsPaise: string;
    };
    disputes: Array<{
      id: string;
      orderId: string;
      restaurantName: string;
      orderTotalInr: number;
      status: string;
      reason: string;
      resolutionNotes: string | null;
    }>;
  } | null>(null);
  const [auditLogs, setAuditLogs] = useState<
    Array<{
      id: string;
      actorUserId: string;
      action: string;
      targetType: string;
      targetId: string;
      reason: string;
      createdAt: string;
    }>
  >([]);

  const loadAdminExtras = useCallback(async () => {
    const [commRes, dispRes, auditRes] = await Promise.all([
      fetch("/api/admin/commissions", { cache: "no-store" }),
      fetch("/api/admin/disputes", { cache: "no-store" }),
      fetch("/api/admin/audit-logs", { cache: "no-store" }),
    ]);
    if (commRes.ok) {
      const c = await commRes.json();
      setDefaultBps(c.defaultCommissionBps ?? 1800);
      setRestaurants(c.restaurants ?? []);
    }
    if (dispRes.ok) setDisputesData(await dispRes.json());
    if (auditRes.ok) setAuditLogs((await auditRes.json()).logs ?? []);
  }, []);

  const loadApplications = useCallback(async () => {
    setLoading(true);
    setAuthError(null);
    try {
      const qs = filter === "ALL" ? "" : `?status=${filter}`;
      const res = await fetch(`/api/admin/partner-applications${qs}`, {
        cache: "no-store",
      });
      if (res.status === 401) {
        setAuthError("401");
        return;
      }
      if (res.status === 403) {
        setAuthError("403");
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setApps(data.applications ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void loadApplications();
  }, [loadApplications]);

  const handleReview = async (
    id: string,
    action: "APPROVE" | "REJECT",
    reviewNote?: string,
  ) => {
    if (action === "REJECT" && (!reviewNote || reviewNote.trim().length < 3)) {
      setFeedback("Rejection reason is mandatory (at least 3 characters).");
      return;
    }
    setBusyId(id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/partner-applications/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, reviewNote: reviewNote?.trim() ?? "" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback(data?.message ?? "Failed to review application.");
        return;
      }
      setRejectTargetId(null);
      setRejectReason("");
      setFeedback(
        action === "APPROVE"
          ? `Approved! Live Restaurant ID: ${data.application?.approvedRestaurantId}`
          : "Application rejected.",
      );
      await loadApplications();
    } finally {
      setBusyId(null);
    }
  };

  if (authError === "401") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF8F5] px-4 text-[#1C1917]">
        <div className="max-w-md rounded-3xl border border-[var(--border-hairline)] bg-[#FFFFFF]/80 p-8 text-center">
          <ShieldAlert className="mx-auto h-10 w-10 text-[#B45309]" />
          <h1 className="mt-3 font-serif text-2xl font-bold">Sign In Required</h1>
          <p className="mt-2 text-xs text-[#57534E]">
            Authenticate with a Platform Admin account to review partner applications.
          </p>
          <Link
            href="/login"
            className="mt-5 inline-block rounded-xl bg-[#EA580C] px-5 py-2.5 text-xs font-bold text-white"
          >
            Go to Login
          </Link>
        </div>
      </div>
    );
  }

  if (authError === "403") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF8F5] px-4 text-[#1C1917]">
        <div className="max-w-md rounded-3xl border border-rose-500/30 bg-[#FFFFFF]/80 p-8 text-center">
          <ShieldAlert className="mx-auto h-10 w-10 text-[#B91C1C]" />
          <h1 className="mt-3 font-serif text-2xl font-bold">403 · Admin Only</h1>
          <p className="mt-2 text-xs text-[#57534E]">
            Server-side authorization denied access. Platform Admin privileges are required to approve or reject restaurants.
          </p>
          <Link
            href="/"
            className="mt-5 inline-block rounded-xl border border-[var(--border-hairline)] px-5 py-2.5 text-xs font-bold text-[#1C1917]"
          >
            Return to Storefront
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] px-4 py-8 text-[#1C1917] sm:px-8">
      <div className="mx-auto max-w-5xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link
              href="/partner"
              className="mb-2 inline-flex items-center gap-1 text-xs text-[#57534E] hover:text-[#1C1917]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Partner Console
            </Link>
            <h1 className="flex items-center gap-2 font-serif text-2xl font-bold sm:text-3xl">
              <ShieldCheck className="h-6 w-6 text-[#EA580C]" />
              Platform Admin · Partner Approvals
            </h1>
            <p className="mt-1 text-xs text-[#57534E]">
              Review kitchen onboarding applications. Approved restaurants become live immediately.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex gap-1 rounded-xl border border-[var(--border-hairline)] bg-[#FFFFFF] p-1 text-xs font-semibold">
              {(
                [
                  { id: "applications", label: "Applications" },
                  { id: "commissions", label: "Restaurants & Commissions" },
                  { id: "disputes", label: "Disputes & Ledger" },
                  { id: "audit", label: "Audit Log" },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setAdminTab(t.id);
                    if (t.id !== "applications") void loadAdminExtras();
                  }}
                  className={`rounded-lg px-3 py-1.5 transition ${
                    adminTab === t.id
                      ? "bg-[#EA580C] text-white"
                      : "text-[#57534E] hover:text-[#1C1917]"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {adminTab === "applications" && (
              <div className="flex gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[#FFFFFF] p-1 text-xs font-semibold">
                {(["PENDING", "APPROVED", "REJECTED", "ALL"] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setFilter(tab)}
                    className={`rounded-lg px-3 py-1.5 transition ${
                      filter === tab
                        ? "bg-[#EA580C] text-white"
                        : "text-[#57534E] hover:text-[#1C1917]"
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {feedback && (
          <div className="mb-4 rounded-xl border border-[#EA580C]/25 bg-[#FFF7ED] px-4 py-2.5 text-xs text-[#C2410C]">
            {feedback}
          </div>
        )}

        {adminTab === "commissions" && (
          <div className="space-y-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusyId("platform-bps");
                try {
                  const res = await fetch("/api/admin/commissions", {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      commissionBps: Number(defaultBps),
                      reason: defaultBpsReason || "Platform default commission update",
                    }),
                  });
                  const d = await res.json();
                  setFeedback(res.ok ? "Platform default commission updated." : d.message ?? "Update failed");
                  if (res.ok) await loadAdminExtras();
                } finally {
                  setBusyId(null);
                }
              }}
              className="rounded-2xl border border-[var(--border-hairline)] bg-[#FFFFFF] p-5 flex flex-wrap items-end gap-3"
            >
              <div>
                <label className="block text-[11px] text-[#57534E]">
                  Platform Default Commission (bps, 1800 = 18%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={5000}
                  value={defaultBps}
                  onChange={(e) => setDefaultBps(Number(e.target.value))}
                  className="mt-1 w-40 rounded-lg border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-1.5 text-xs text-[#1C1917]"
                />
              </div>
              <div className="flex-1 min-w-[200px]">
                <label className="block text-[11px] text-[#57534E]">Audit Reason</label>
                <input
                  value={defaultBpsReason}
                  onChange={(e) => setDefaultBpsReason(e.target.value)}
                  placeholder="Policy adjustment reason (min 5 chars)"
                  className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-1.5 text-xs text-[#1C1917]"
                />
              </div>
              <button
                type="submit"
                disabled={busyId === "platform-bps"}
                className="rounded-lg bg-[#EA580C] px-4 py-2 text-xs font-bold text-white hover:bg-[#EA580C]"
              >
                Save Default
              </button>
            </form>

            <div className="space-y-2">
              {restaurants.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[#FFFFFF] p-4 text-xs"
                >
                  <div>
                    <p className="font-bold text-[#1C1917]">
                      {r.name}{" "}
                      {r.isSuspended && (
                        <span className="ml-2 rounded bg-rose-500/20 px-2 py-0.5 text-[10px] text-[#B91C1C]">
                          SUSPENDED
                        </span>
                      )}
                    </p>
                    <p className="text-[#57534E]">
                      {r.city} · {r.cuisine} · Commission: {(r.commissionBps / 100).toFixed(2)}% ({r.commissionBps} bps)
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={async () => {
                        const nextBps = window.prompt(
                          `Set commission bps for ${r.name} (0-5000):`,
                          String(r.commissionBps),
                        );
                        if (!nextBps) return;
                        setBusyId(r.id);
                        try {
                          const res = await fetch("/api/admin/commissions", {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              restaurantId: r.id,
                              commissionBps: Number(nextBps),
                              reason: `Updated ${r.name} commission via admin console`,
                            }),
                          });
                          if (res.ok) {
                            setFeedback(`Updated commission for ${r.name}.`);
                            await loadAdminExtras();
                          }
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 font-semibold text-[#1C1917] hover:bg-[#F3EFE9]"
                    >
                      Edit Commission
                    </button>
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={async () => {
                        setBusyId(r.id);
                        try {
                          const res = await fetch("/api/admin/restaurants", {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              restaurantId: r.id,
                              isSuspended: !r.isSuspended,
                              reason: !r.isSuspended
                                ? "Suspended by platform admin for compliance review"
                                : "Reactivated by platform admin",
                            }),
                          });
                          if (res.ok) {
                            setFeedback(`${r.name} ${!r.isSuspended ? "suspended" : "reactivated"}.`);
                            await loadAdminExtras();
                          }
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className={`rounded-lg px-3 py-1.5 font-semibold ${
                        r.isSuspended
                          ? "bg-emerald-600 text-white"
                          : "bg-rose-600/80 text-white"
                      }`}
                    >
                      {r.isSuspended ? "Reactivate" : "Suspend"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {adminTab === "disputes" && (
          <div className="space-y-4">
            {disputesData && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-[var(--border-hairline)] bg-[#FFFFFF] p-3 text-xs">
                  <p className="text-[#57534E]">Gross Food (paise)</p>
                  <p className="mt-1 font-mono font-bold text-[#1C1917]">
                    {disputesData.ledgerSummary.totalGrossFoodPaise}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--border-hairline)] bg-[#FFFFFF] p-3 text-xs">
                  <p className="text-[#57534E]">Commission (paise)</p>
                  <p className="mt-1 font-mono font-bold text-[#1C1917]">
                    {disputesData.ledgerSummary.totalCommissionPaise}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--border-hairline)] bg-[#FFFFFF] p-3 text-xs">
                  <p className="text-[#57534E]">Refunds (paise)</p>
                  <p className="mt-1 font-mono font-bold text-[#B91C1C]">
                    {disputesData.ledgerSummary.totalRefundsPaise}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--border-hairline)] bg-[#FFFFFF] p-3 text-xs">
                  <p className="text-[#57534E]">Net Payable (paise)</p>
                  <p className="mt-1 font-mono font-bold text-[#15803D]">
                    {disputesData.ledgerSummary.netRestaurantEarningsPaise}
                  </p>
                </div>
              </div>
            )}
            {!disputesData || disputesData.disputes.length === 0 ? (
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[#FFFFFF] p-8 text-center text-xs text-[#57534E]">
                No open or historical disputes recorded yet.
              </div>
            ) : (
              <div className="space-y-3">
                {disputesData.disputes.map((d) => (
                  <div
                    key={d.id}
                    className="rounded-xl border border-[var(--border-hairline)] bg-[#FFFFFF] p-4 text-xs space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-[#1C1917]">
                          {d.restaurantName} · Order {d.orderId}
                        </p>
                        <p className="text-[#57534E]">Reason: {d.reason}</p>
                      </div>
                      <span className="rounded-full bg-[#F3EFE9] px-2.5 py-0.5 text-[10px] font-bold text-[#1C1917]">
                        {d.status}
                      </span>
                    </div>
                    {d.status === "OPEN" || d.status === "UNDER_REVIEW" ? (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            const inrStr = window.prompt(
                              `Refund amount in INR (max ₹${d.orderTotalInr}):`,
                              String(d.orderTotalInr),
                            );
                            if (!inrStr) return;
                            const amountPaise = Math.round(Number(inrStr) * 100);
                            if (!Number.isFinite(amountPaise) || amountPaise <= 0) return;
                            const res = await fetch(`/api/admin/disputes/${d.id}`, {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                status: "RESOLVED_REFUND",
                                adjustmentType: "REFUND",
                                amountPaise,
                                resolutionNotes: `Issued ₹${inrStr} refund via admin console`,
                              }),
                            });
                            const data = await res.json();
                            setFeedback(res.ok ? "Dispute resolved with refund." : data.message ?? "Refund failed");
                            if (res.ok) await loadAdminExtras();
                          }}
                          className="rounded-lg bg-emerald-600 px-3 py-1 font-semibold text-white hover:bg-emerald-500"
                        >
                          Issue Refund
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await fetch(`/api/admin/disputes/${d.id}`, {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                status: "DISMISSED",
                                resolutionNotes: "Reviewed and dismissed by platform admin",
                              }),
                            });
                            if (res.ok) await loadAdminExtras();
                          }}
                          className="rounded-lg border border-[var(--border-hairline)] px-3 py-1 font-semibold text-[#44403C]"
                        >
                          Dismiss
                        </button>
                      </div>
                    ) : (
                      d.resolutionNotes && (
                        <p className="text-[#15803D]">Resolution: {d.resolutionNotes}</p>
                      )
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {adminTab === "audit" && (
          <div className="space-y-2">
            {auditLogs.length === 0 ? (
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[#FFFFFF] p-8 text-center text-xs text-[#57534E]">
                No admin audit log entries recorded yet.
              </div>
            ) : (
              auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[#FFFFFF] p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-[#EA580C]">{log.action}</span>
                    <span className="font-mono text-[10px] text-[#78716C]">
                      {new Date(log.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-1 text-[#44403C]">
                    {log.targetType} ({log.targetId}) — {log.reason}
                  </p>
                </div>
              ))
            )}
          </div>
        )}

        {adminTab === "applications" && (loading ? (
          <div className="flex items-center justify-center py-20 text-[#57534E]">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" />
            Loading applications...
          </div>
        ) : apps.length === 0 ? (
          <div className="rounded-3xl border border-[var(--border-hairline)] bg-[#FFFFFF] p-12 text-center">
            <Clock className="mx-auto h-9 w-9 text-[#78716C]" />
            <p className="mt-3 text-sm font-semibold text-[#44403C]">
              No {filter === "ALL" ? "" : filter.toLowerCase()} applications found.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {apps.map((app) => (
              <div
                key={app.id}
                className="rounded-2xl border border-[var(--border-hairline)] bg-[#FFFFFF] p-5 shadow-lg backdrop-blur"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-lg font-bold text-[#1C1917]">
                        {app.restaurantName}
                      </h2>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          app.status === "APPROVED"
                            ? "bg-emerald-500/15 text-[#15803D]"
                            : app.status === "REJECTED"
                              ? "bg-rose-500/15 text-[#B91C1C]"
                              : "bg-amber-500/15 text-[#B45309]"
                        }`}
                      >
                        {app.status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#57534E]">
                      Owner: <strong className="text-[#1C1917]">{app.ownerName}</strong> ·{" "}
                      {app.phone} · {app.city} · {app.cuisine}
                    </p>
                    <p className="mt-0.5 text-xs text-[#78716C]">
                      {app.address} · Hours: {app.openHours} · FSSAI:{" "}
                      <span className="font-mono text-[#44403C]">{app.fssaiNumber}</span>
                    </p>
                  </div>

                  {app.status === "PENDING" && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busyId === app.id}
                        onClick={() => void handleReview(app.id, "APPROVE")}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={busyId === app.id}
                        onClick={() => {
                          setRejectTargetId(app.id);
                          setRejectReason("");
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-[#FEF2F2] px-3.5 py-2 text-xs font-bold text-[#B91C1C] hover:bg-rose-600 hover:text-white disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Reject
                      </button>
                    </div>
                  )}
                </div>

                {Array.isArray(app.initialMenuJson) && app.initialMenuJson.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {app.initialMenuJson.map((d, idx) => (
                      <span
                        key={idx}
                        className="rounded-lg border border-[var(--border-hairline)] bg-[#FAF8F5] px-2.5 py-1 text-[11px] text-[#44403C]"
                      >
                        {d.name} · ₹{d.price} ({d.vegType})
                      </span>
                    ))}
                  </div>
                )}

                {app.reviewNote && (
                  <p className="mt-3 rounded-xl bg-[#FAF8F5] px-3 py-2 text-xs text-[#57534E]">
                    Review note: {app.reviewNote}
                    {app.approvedRestaurantId && (
                      <span className="ml-2 font-mono text-[#15803D]">
                        [{app.approvedRestaurantId}]
                      </span>
                    )}
                  </p>
                )}

                {rejectTargetId === app.id && (
                  <div className="mt-3 flex flex-col gap-2 rounded-xl border border-rose-500/30 bg-rose-950/20 p-3 sm:flex-row">
                    <input
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="Mandatory rejection reason (e.g. Invalid FSSAI license)"
                      className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[#FAF8F5] px-3 py-2 text-xs text-[#1C1917] outline-none focus:border-rose-500"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busyId === app.id}
                        onClick={() => void handleReview(app.id, "REJECT", rejectReason)}
                        className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-500"
                      >
                        Confirm Reject
                      </button>
                      <button
                        type="button"
                        onClick={() => setRejectTargetId(null)}
                        className="rounded-lg border border-[var(--border-hairline)] px-3 py-2 text-xs text-[#44403C]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
