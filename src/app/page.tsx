"use client";

import { useCallback, useEffect, useState } from "react";

type Dashboard = {
  merchant: { name: string; brandName: string | null; brandEmoji: string; brandColor: string };
  stats: {
    collected: string;
    pending: number;
    review: number;
    expired: number;
    paid: number;
  };
  requests: Array<{
    id: string;
    customerName: string;
    amount: string;
    amountCentavos: number;
    status: string;
    expiresAt: string;
    paidAt: string | null;
    token: string | null;
    tokenConfirmedAt: string | null;
    payment: { ref: string; by: string } | null;
    createdAt: string;
  }>;
  payments: Array<{
    id: string;
    ref: string;
    amount: string;
    sender: string | null;
    matched: boolean;
    requestId: string | null;
    createdAt: string;
  }>;
  audit: Array<{
    hash: string;
    actor: string;
    action: string;
    details: string | null;
    requestId: string | null;
    createdAt: string;
  }>;
  webhooks: Array<{
    id: string;
    requestId: string;
    event: string;
    status: string;
    signature: string;
    createdAt: string;
  }>;
};

const API_KEY_STORAGE = "pesomatch_api_key";

type Tab = "overview" | "requests" | "payments" | "tools" | "audit";

function statusChip(s: string) {
  const map: Record<string, string> = {
    pending: "chip-pending",
    paid: "chip-ok",
    expired: "chip-mu",
    review: "chip-warn",
    rejected: "chip-bad",
  };
  return map[s] || "chip-mu";
}

function formatTime(iso: string) {
  try {
    return new Date(iso).toLocaleString("en-PH", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export default function MerchantDashboard() {
  const [apiKey, setApiKey] = useState("");
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<Tab>("overview");

  const [name, setName] = useState("");
  const [amount, setAmount] = useState("149");
  const [tokenInput, setTokenInput] = useState("");
  const [tokenMsg, setTokenMsg] = useState("");
  const [sms, setSms] = useState("");
  const [ingestMsg, setIngestMsg] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [filter, setFilter] = useState<string>("all");

  useEffect(() => {
    const saved = localStorage.getItem(API_KEY_STORAGE);
    if (saved) setApiKey(saved);
  }, []);

  const headers = useCallback(
    () => ({
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    }),
    [apiKey]
  );

  const load = useCallback(async () => {
    if (!apiKey) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/dashboard", { headers: headers() });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || res.statusText);
      }
      const json = await res.json();
      setData(json);
      localStorage.setItem(API_KEY_STORAGE, apiKey);
    } catch (e: any) {
      setError(e.message);
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [apiKey, headers]);

  useEffect(() => {
    if (apiKey) load();
  }, [apiKey, load]);

  async function createRequest() {
    if (!name.trim() || !amount) {
      alert("Enter customer name and amount");
      return;
    }
    const res = await fetch("/api/requests", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        customerName: name.trim(),
        amountPesos: Number(amount),
      }),
    });
    const j = await res.json();
    if (!res.ok) {
      alert(j.error || "Failed to create request");
      return;
    }
    setSelectedId(j.id);
    setName("");
    setTab("requests");
    await load();
  }

  async function confirmToken() {
    const res = await fetch("/api/tokens/confirm", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ token: tokenInput }),
    });
    const j = await res.json();
    setTokenMsg(j.ok ? `✓ ${j.message}` : `✕ ${j.message}`);
    if (j.ok) {
      setTokenInput("");
      await load();
    }
  }

  async function ingestSms() {
    const res = await fetch("/api/payments/ingest", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ rawSms: sms }),
    });
    const j = await res.json();
    setIngestMsg(j.message || j.error || "Done");
    setSms("");
    await load();
  }

  async function simulateExact() {
    const req = data?.requests.find((r) => r.id === selectedId && r.status === "pending");
    if (!req) {
      setIngestMsg("Select a pending request first");
      return;
    }
    const ref = String(Math.floor(1e12 + Math.random() * 9e12));
    const res = await fetch("/api/payments/ingest", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        amountCentavos: req.amountCentavos,
        gcashRef: ref,
        senderName: req.customerName.toUpperCase().slice(0, 12),
      }),
    });
    const j = await res.json();
    setIngestMsg(j.message);
    await load();
  }

  async function doAction(action: "approve" | "reject") {
    if (!selectedId || !note.trim()) {
      alert("Select a request and write a note");
      return;
    }
    const res = await fetch(`/api/requests/${selectedId}/actions`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ action, note }),
    });
    const j = await res.json();
    if (!res.ok) alert(j.error);
    else {
      setNote("");
      await load();
    }
  }

  const selected = data?.requests.find((r) => r.id === selectedId);

  const filteredRequests =
    data?.requests.filter((r) => {
      if (filter === "all") return true;
      return r.status === filter;
    }) || [];

  const navItems: { id: Tab; label: string; icon: string }[] = [
    { id: "overview", label: "Overview", icon: "📊" },
    { id: "requests", label: "Requests", icon: "🧾" },
    { id: "payments", label: "Payments", icon: "💸" },
    { id: "tools", label: "Tools", icon: "🛠" },
    { id: "audit", label: "Audit", icon: "🔒" },
  ];

  // Login gate
  if (!apiKey) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6" style={{ background: "var(--bg)" }}>
        <div className="card w-full max-w-md text-center">
          <div className="mb-4 text-4xl">💰</div>
          <h1 className="text-2xl font-extrabold mb-1" style={{ color: "var(--ink)" }}>
            PayLink PH
          </h1>
          <p className="text-sm mb-6" style={{ color: "var(--mute)" }}>
            PesoMatch Gateway · Merchant Dashboard
          </p>
          <input
            className="mono text-sm mb-3"
            placeholder="pm_test_… or pm_live_… API key"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            autoFocus
          />
          <button className="btn w-full" onClick={() => apiKey && load()} disabled={!apiKey}>
            Enter Dashboard
          </button>
          <p className="mt-4 text-xs" style={{ color: "var(--mute)" }}>
            Run <code className="mono">npm run db:seed</code> after setup to create a demo merchant.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="dashboard-shell">
      {/* Sidebar */}
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="flex items-center gap-2">
            <span className="text-2xl">{data?.merchant.brandEmoji || "💰"}</span>
            <div>
              <div className="font-bold text-[15px] leading-tight">
                {data?.merchant.brandName || data?.merchant.name || "PayLink PH"}
              </div>
              <div className="text-[11px]" style={{ color: "var(--sidebar-muted)" }}>
                Merchant Dashboard
              </div>
            </div>
          </div>
        </div>

        <nav className="sidebar-nav">
          {navItems.map((item) => (
            <button
              key={item.id}
              className={`btn-sidebar ${tab === item.id ? "active" : ""}`}
              onClick={() => setTab(item.id)}
            >
              <span className="text-base">{item.icon}</span>
              {item.label}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="mb-1 font-medium" style={{ color: "var(--sidebar-text)" }}>
            API Key
          </div>
          <div className="mono text-[11px] truncate opacity-70">
            {apiKey.slice(0, 12)}…{apiKey.slice(-4)}
          </div>
          <button
            className="mt-3 text-[11px] underline"
            style={{ color: "var(--acc)" }}
            onClick={() => {
              localStorage.removeItem(API_KEY_STORAGE);
              setApiKey("");
              setData(null);
            }}
          >
            Switch account
          </button>
        </div>
      </aside>

      {/* Main */}
      <div className="main-area">
        <header className="topbar">
          <div>
            <h1 className="text-lg font-bold" style={{ color: "var(--ink)" }}>
              {navItems.find((n) => n.id === tab)?.label}
            </h1>
            <p className="text-xs" style={{ color: "var(--mute)" }}>
              {data ? `${data.stats.pending} pending · ${data.stats.review} need review` : "Loading…"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button className="btn btn-ghost" onClick={load} disabled={loading}>
              {loading ? "Refreshing…" : "Refresh"}
            </button>
          </div>
        </header>

        <div className="content">
          {error && (
            <div
              className="mb-5 rounded-xl border p-4 text-sm"
              style={{ borderColor: "var(--bad)", background: "var(--badb)", color: "var(--bad)" }}
            >
              {error}
            </div>
          )}

          {/* ========== OVERVIEW ========== */}
          {tab === "overview" && data && (
            <div className="space-y-6">
              <div className="stat-grid">
                <div className="stat-card">
                  <div className="stat-label">Collected</div>
                  <div className="stat-value" style={{ color: "var(--mint)" }}>
                    {data.stats.collected}
                  </div>
                </div>
                <div className="stat-card">
                  <div className="stat-label">Pending</div>
                  <div className="stat-value">{data.stats.pending}</div>
                </div>
                <div className="stat-card">
                  <div className="stat-label">Needs Review</div>
                  <div className="stat-value" style={{ color: "var(--warn)" }}>
                    {data.stats.review}
                  </div>
                </div>
                <div className="stat-card">
                  <div className="stat-label">Paid</div>
                  <div className="stat-value" style={{ color: "var(--mint)" }}>
                    {data.stats.paid}
                  </div>
                </div>
              </div>

              {/* Quick create */}
              <div className="card">
                <h2 className="text-sm font-bold uppercase tracking-wider mb-3" style={{ color: "var(--mute)" }}>
                  Quick Create Request
                </h2>
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Customer name"
                    className="flex-1"
                  />
                  <input
                    type="number"
                    min={1}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full sm:w-32"
                    placeholder="Amount"
                  />
                  <button className="btn shrink-0" onClick={createRequest}>
                    Create + Tag
                  </button>
                </div>
                <p className="mt-2 text-xs" style={{ color: "var(--mute)" }}>
                  A unique centavo tag (e.g. ₱149.37) is assigned so one GCash payment matches only one request.
                </p>
              </div>

              {/* Recent activity */}
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="card">
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-sm font-bold uppercase tracking-wider" style={{ color: "var(--mute)" }}>
                      Recent Requests
                    </h2>
                    <button className="text-xs font-semibold" style={{ color: "var(--acc)" }} onClick={() => setTab("requests")}>
                      View all →
                    </button>
                  </div>
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {data.requests.slice(0, 6).map((r) => (
                      <button
                        key={r.id}
                        className="request-item"
                        onClick={() => {
                          setSelectedId(r.id);
                          setTab("requests");
                        }}
                      >
                        <div className="flex justify-between items-start gap-2">
                          <div>
                            <div className="font-semibold text-sm">{r.customerName}</div>
                            <div className="text-xs" style={{ color: "var(--mute)" }}>
                              {r.amount} · {formatTime(r.createdAt)}
                            </div>
                          </div>
                          <span className={`chip ${statusChip(r.status)}`}>{r.status}</span>
                        </div>
                      </button>
                    ))}
                    {data.requests.length === 0 && (
                      <div className="empty-state text-sm">No requests yet</div>
                    )}
                  </div>
                </div>

                <div className="card">
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-sm font-bold uppercase tracking-wider" style={{ color: "var(--mute)" }}>
                      Latest Payments
                    </h2>
                    <button className="text-xs font-semibold" style={{ color: "var(--acc)" }} onClick={() => setTab("payments")}>
                      View all →
                    </button>
                  </div>
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {data.payments.slice(0, 6).map((p) => (
                      <div key={p.id} className="flex justify-between items-center py-2 border-b last:border-0" style={{ borderColor: "var(--line)" }}>
                        <div>
                          <div className="font-semibold text-sm mono">{p.ref.slice(0, 10)}…</div>
                          <div className="text-xs" style={{ color: "var(--mute)" }}>
                            {p.sender || "Unknown"} · {formatTime(p.createdAt)}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-bold text-sm">{p.amount}</div>
                          <span className={`chip ${p.matched ? "chip-ok" : "chip-mu"}`}>
                            {p.matched ? "Matched" : "Unmatched"}
                          </span>
                        </div>
                      </div>
                    ))}
                    {data.payments.length === 0 && (
                      <div className="empty-state text-sm">No payments ingested yet</div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ========== REQUESTS ========== */}
          {tab === "requests" && data && (
            <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
              <div className="space-y-4">
                {/* Filters + Create */}
                <div className="card">
                  <div className="flex flex-wrap items-center gap-3 mb-4">
                    <div className="flex gap-1 flex-wrap">
                      {["all", "pending", "review", "paid", "expired", "rejected"].map((f) => (
                        <button
                          key={f}
                          className={`btn ${filter === f ? "" : "btn-ghost"}`}
                          style={{ padding: "6px 12px", fontSize: 12 }}
                          onClick={() => setFilter(f)}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-3">
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Customer name"
                      className="flex-1"
                    />
                    <input
                      type="number"
                      min={1}
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      className="w-full sm:w-28"
                    />
                    <button className="btn shrink-0" onClick={createRequest}>
                      Create Request
                    </button>
                  </div>
                </div>

                {/* List */}
                <div className="space-y-2">
                  {filteredRequests.map((r) => (
                    <button
                      key={r.id}
                      className={`request-item ${selectedId === r.id ? "selected" : ""}`}
                      onClick={() => setSelectedId(r.id)}
                    >
                      <div className="flex justify-between items-start gap-3">
                        <div className="min-w-0">
                          <div className="font-semibold">{r.customerName}</div>
                          <div className="text-sm mono font-medium" style={{ color: "var(--mint)" }}>
                            {r.amount}
                          </div>
                          <div className="text-xs mt-0.5" style={{ color: "var(--mute)" }}>
                            {formatTime(r.createdAt)}
                            {r.expiresAt && r.status === "pending" && (
                              <> · expires {formatTime(r.expiresAt)}</>
                            )}
                          </div>
                        </div>
                        <span className={`chip ${statusChip(r.status)}`}>{r.status}</span>
                      </div>
                    </button>
                  ))}
                  {filteredRequests.length === 0 && (
                    <div className="card empty-state">No requests match this filter</div>
                  )}
                </div>
              </div>

              {/* Detail panel */}
              <div className="space-y-4">
                {selected ? (
                  <div className="card sticky top-20">
                    <div className="mb-1 text-xs font-bold uppercase tracking-wider" style={{ color: "var(--mute)" }}>
                      Selected Request
                    </div>
                    <div className="text-3xl font-extrabold mono mb-1" style={{ color: "var(--mint)" }}>
                      {selected.amount}
                    </div>
                    <div className="text-sm font-semibold mb-1">{selected.customerName}</div>
                    <div className="text-xs mono mb-3" style={{ color: "var(--mute)" }}>
                      {selected.id}
                    </div>

                    <div className="flex flex-wrap gap-2 mb-4">
                      <span className={`chip ${statusChip(selected.status)}`}>{selected.status}</span>
                      {selected.payment && (
                        <span className="chip chip-ok">Ref {selected.payment.ref.slice(0, 8)}…</span>
                      )}
                    </div>

                    {selected.token && (
                      <div className="mb-4 p-3 rounded-xl text-sm" style={{ background: "var(--okb)" }}>
                        <div className="font-bold text-xs uppercase mb-1" style={{ color: "var(--ok)" }}>
                          Confirmation Token
                        </div>
                        <div className="mono font-bold">{selected.token}</div>
                        {selected.tokenConfirmedAt && (
                          <div className="text-xs mt-1" style={{ color: "var(--ok)" }}>
                            Confirmed {formatTime(selected.tokenConfirmedAt)}
                          </div>
                        )}
                      </div>
                    )}

                    {selected.status === "paid" && (
                      <a
                        className="btn btn-ok w-full mb-3"
                        href={`/pay/${selected.id}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Open Checkout →
                      </a>
                    )}

                    {(selected.status === "pending" || selected.status === "review") && (
                      <>
                        <textarea
                          className="mb-3"
                          rows={3}
                          placeholder="Note required for approve / reject…"
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                        />
                        <div className="flex gap-2">
                          <button
                            className="btn btn-ok flex-1"
                            onClick={() => doAction("approve")}
                            disabled={!note.trim()}
                          >
                            Approve
                          </button>
                          <button
                            className="btn btn-bad flex-1"
                            onClick={() => doAction("reject")}
                            disabled={!note.trim()}
                          >
                            Reject
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="card empty-state">
                    <div className="text-3xl mb-2">👈</div>
                    <p className="text-sm">Select a request to see details and take action</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ========== PAYMENTS ========== */}
          {tab === "payments" && data && (
            <div className="card">
              <h2 className="text-sm font-bold uppercase tracking-wider mb-4" style={{ color: "var(--mute)" }}>
                Payment Feed
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr style={{ color: "var(--mute)" }}>
                      <th className="text-left py-2 font-semibold">Ref</th>
                      <th className="text-left py-2 font-semibold">Amount</th>
                      <th className="text-left py-2 font-semibold">Sender</th>
                      <th className="text-left py-2 font-semibold">Status</th>
                      <th className="text-left py-2 font-semibold">Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.payments.map((p) => (
                      <tr key={p.id} className="border-t" style={{ borderColor: "var(--line)" }}>
                        <td className="py-3 mono text-xs">{p.ref}</td>
                        <td className="py-3 font-semibold">{p.amount}</td>
                        <td className="py-3">{p.sender || "—"}</td>
                        <td className="py-3">
                          <span className={`chip ${p.matched ? "chip-ok" : "chip-mu"}`}>
                            {p.matched ? "Matched" : "Unmatched"}
                          </span>
                        </td>
                        <td className="py-3 text-xs" style={{ color: "var(--mute)" }}>
                          {formatTime(p.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {data.payments.length === 0 && (
                  <div className="empty-state">No payments received yet</div>
                )}
              </div>
            </div>
          )}

          {/* ========== TOOLS ========== */}
          {tab === "tools" && data && (
            <div className="grid gap-5 md:grid-cols-2">
              <div className="card">
                <h2 className="text-sm font-bold uppercase tracking-wider mb-3" style={{ color: "var(--mute)" }}>
                  Confirm Token
                </h2>
                <p className="text-xs mb-3" style={{ color: "var(--mute)" }}>
                  Staff can confirm a single-use token shown on the customer receipt.
                </p>
                <div className="flex gap-2">
                  <input
                    className="mono"
                    placeholder="PM-XXXX-XXXX-XXXX"
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                  />
                  <button className="btn btn-ok shrink-0" onClick={confirmToken}>
                    Confirm
                  </button>
                </div>
                {tokenMsg && <p className="mt-3 text-sm font-medium">{tokenMsg}</p>}
              </div>

              <div className="card">
                <h2 className="text-sm font-bold uppercase tracking-wider mb-3" style={{ color: "var(--mute)" }}>
                  Ingest GCash SMS
                </h2>
                <p className="text-xs mb-3" style={{ color: "var(--mute)" }}>
                  Paste raw GCash SMS or use structured simulation.
                </p>
                <textarea
                  rows={3}
                  className="mb-3"
                  placeholder="You have received PHP 149.37 from ANA S. Ref No. 1234567890123."
                  value={sms}
                  onChange={(e) => setSms(e.target.value)}
                />
                <div className="flex flex-wrap gap-2">
                  <button className="btn" onClick={ingestSms} disabled={!sms.trim()}>
                    Ingest SMS
                  </button>
                  <button className="btn btn-ghost" onClick={simulateExact}>
                    Simulate exact match
                  </button>
                </div>
                {ingestMsg && <p className="mt-3 text-sm font-medium">{ingestMsg}</p>}
              </div>

              <div className="card md:col-span-2">
                <h2 className="text-sm font-bold uppercase tracking-wider mb-3" style={{ color: "var(--mute)" }}>
                  How matching works
                </h2>
                <ol className="text-sm space-y-2" style={{ color: "var(--mute)" }}>
                  <li>
                    <strong style={{ color: "var(--ink)" }}>1.</strong> Create a request → unique centavo tag is assigned (e.g. ₱149.37).
                  </li>
                  <li>
                    <strong style={{ color: "var(--ink)" }}>2.</strong> Customer pays the exact tagged amount via GCash.
                  </li>
                  <li>
                    <strong style={{ color: "var(--ink)" }}>3.</strong> SMS / notification is ingested → amount uniquely identifies the request.
                  </li>
                  <li>
                    <strong style={{ color: "var(--ink)" }}>4.</strong> Auto-paid on exact match, or held for review if expired / ambiguous.
                  </li>
                  <li>
                    <strong style={{ color: "var(--ink)" }}>5.</strong> Signed webhook + confirmation token delivered to your store / staff.
                  </li>
                </ol>
              </div>
            </div>
          )}

          {/* ========== AUDIT ========== */}
          {tab === "audit" && data && (
            <div className="space-y-5">
              <div className="card">
                <h2 className="text-sm font-bold uppercase tracking-wider mb-4" style={{ color: "var(--mute)" }}>
                  Hash-chained Audit Trail
                </h2>
                <div className="space-y-2 max-h-96 overflow-y-auto">
                  {data.audit.map((a, i) => (
                    <div
                      key={i}
                      className="p-3 rounded-xl text-sm"
                      style={{ background: "var(--bg)", border: "1px solid var(--line)" }}
                    >
                      <div className="flex justify-between gap-2 mb-1">
                        <span className="font-semibold">{a.action}</span>
                        <span className="text-xs" style={{ color: "var(--mute)" }}>
                          {formatTime(a.createdAt)}
                        </span>
                      </div>
                      <div className="text-xs mono" style={{ color: "var(--mute)" }}>
                        {a.actor} · {a.hash.slice(0, 16)}…
                      </div>
                      {a.details && <div className="mt-1 text-xs">{a.details}</div>}
                    </div>
                  ))}
                  {data.audit.length === 0 && <div className="empty-state">No audit entries yet</div>}
                </div>
              </div>

              <div className="card">
                <h2 className="text-sm font-bold uppercase tracking-wider mb-4" style={{ color: "var(--mute)" }}>
                  Webhooks
                </h2>
                <div className="space-y-2">
                  {data.webhooks.map((w) => (
                    <div
                      key={w.id}
                      className="flex justify-between items-center py-2 border-b last:border-0 text-sm"
                      style={{ borderColor: "var(--line)" }}
                    >
                      <div>
                        <span className="font-semibold">{w.event}</span>
                        <span className="text-xs ml-2 mono" style={{ color: "var(--mute)" }}>
                          {w.requestId.slice(0, 10)}…
                        </span>
                      </div>
                      <span className={`chip ${w.status === "delivered" ? "chip-ok" : "chip-mu"}`}>
                        {w.status}
                      </span>
                    </div>
                  ))}
                  {data.webhooks.length === 0 && <div className="empty-state text-sm">No webhooks sent yet</div>}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
