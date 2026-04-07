"use client";

import { ArrowLeft, ArrowRight, CalendarPlus, Info, Loader2, Video, X } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

type CallsSchedulingPageData = Awaited<
  ReturnType<typeof import("@/lib/services/callscheduling.service").getCallsSchedulingPageData>
>;

type ScheduledCall = CallsSchedulingPageData["upcomingCalls"][number];

const formatTime = (value: Date) =>
  new Intl.DateTimeFormat("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(value));

const formatAmount = (value: number | null | undefined) =>
  value == null
    ? "Unavailable"
    : new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 0,
      }).format(value);

const formatStatus = (value: string | null | undefined) => (value ? value.replaceAll("_", " ") : "pending");

const getStatusAccent = (status: string | null | undefined) => {
  if (status === "completed") return "bg-emerald-500";
  if (status === "failed") return "bg-rose-500";
  if (status === "initiated") return "bg-sky-500";
  return "bg-amber-500";
};

const getStatusBadge = (status: string | null | undefined) => {
  if (status === "completed") return "border-emerald-500/30 bg-emerald-500/12 text-emerald-300";
  if (status === "failed") return "border-rose-500/30 bg-rose-500/12 text-rose-300";
  if (status === "initiated") return "border-sky-500/30 bg-sky-500/12 text-sky-300";
  return "border-amber-500/30 bg-amber-500/12 text-amber-300";
};

const SummaryCard = ({
  day,
  totalCalls,
  pendingCalls,
  initiatedCalls,
  completedCalls,
  failedCalls,
}: CallsSchedulingPageData["weekSummary"][number]) => (
  <div className="rounded-[26px] border border-[#171717] bg-[radial-gradient(circle_at_top,_rgba(255,255,255,0.06),_transparent_55%),#0a0a0a] p-4 shadow-[0_16px_40px_rgba(0,0,0,0.28)]">
    <div className="flex items-start justify-between">
      <h2 className="text-2xl font-semibold text-white">{day}</h2>
      <div className="flex items-center gap-2">
        {pendingCalls > 0 && <div className="h-3 w-3 rounded-full bg-amber-500" />}
        {initiatedCalls > 0 && <div className="h-3 w-3 rounded-full bg-sky-500" />}
        {completedCalls > 0 && <div className="h-3 w-3 rounded-full bg-emerald-500" />}
        {failedCalls > 0 && <div className="h-3 w-3 rounded-full bg-rose-500" />}
      </div>
    </div>
    <div className="mt-6 flex items-end justify-between">
      <p className="text-5xl font-semibold text-white">{totalCalls}</p>
      <span className="rounded-full border border-[#222] bg-[#121212] px-3 py-1 text-xs uppercase tracking-[0.25em] text-[#9d9d9d]">
        calls
      </span>
    </div>
  </div>
);

/* ─────────────────────────────────────────────────────────────────────────── */
/*  Schedule Call Modal                                                         */
/* ─────────────────────────────────────────────────────────────────────────── */

type ScheduleForm = {
  phone_number: string;
  reason: string;
  startDate: string;
  endDate: string;
  scheduledHour: string;
  scheduledMinute: string;
  recurrence: "daily" | "alternate";
};

const DEFAULT_FORM: ScheduleForm = {
  phone_number: "",
  reason: "",
  startDate: new Date().toISOString().slice(0, 10),
  endDate: new Date().toISOString().slice(0, 10),
  scheduledHour: "9",
  scheduledMinute: "0",
  recurrence: "daily",
};

const ScheduleCallModal = ({
  open,
  onClose,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}) => {
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [form, setForm] = useState<ScheduleForm>(DEFAULT_FORM);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const backdropRef = useRef<HTMLDivElement>(null);

  // Customer state
  const [customers, setCustomers] = useState<any[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | "">("");
  const [newCustomer, setNewCustomer] = useState({
    name: "",
    loan_account_number: "",
    outstanding_amount: "",
    due_date: "",
  });

  useEffect(() => {
    if (open) {
      fetch("/api/entities?domain=finance")
        .then((res) => res.json())
        .then((data) => setCustomers(data.data || []))
        .catch((err) => console.error("Failed to fetch customers:", err));
    } else {
      // Reset form when closed
      setForm(DEFAULT_FORM);
      setMode("existing");
      setSelectedCustomerId("");
      setNewCustomer({
        name: "",
        loan_account_number: "",
        outstanding_amount: "",
        due_date: "",
      });
      setError(null);
    }
  }, [open]);

  const set = <K extends keyof ScheduleForm>(key: K, value: ScheduleForm[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const setCustomerField = (key: string, value: string) =>
    setNewCustomer((prev) => ({ ...prev, [key]: value }));

  // Generate local-time timestamps from the form values.
  // Using new Date(y, m, d, h, min) which uses the BROWSER's local timezone,
  // so what the user sees is exactly what gets stored.
  const computedTimestamps = useMemo(() => {
    const [sy, sm, sd] = form.startDate.split("-").map(Number);
    const [ey, em, ed] = form.endDate.split("-").map(Number);
    const hour = Number(form.scheduledHour);
    const minute = Number(form.scheduledMinute);
    if (!sy || !ey) return [];
    const end = new Date(ey, em - 1, ed, hour, minute, 0, 0);
    const timestamps: Date[] = [];
    const cursor = new Date(sy, sm - 1, sd, hour, minute, 0, 0);
    while (cursor <= end) {
      timestamps.push(new Date(cursor));
      cursor.setDate(cursor.getDate() + (form.recurrence === "alternate" ? 2 : 1));
    }
    return timestamps;
  }, [form.startDate, form.endDate, form.scheduledHour, form.scheduledMinute, form.recurrence]);

  const computedDates = useMemo(
    () => computedTimestamps.map((d) =>
      d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
    ),
    [computedTimestamps],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    
    try {
      let finalCustomerId: number | undefined = undefined;

      if (mode === "new") {
        if (!newCustomer.name || !newCustomer.loan_account_number) {
          throw new Error("Name and Loan Account Number are required for new customers.");
        }
        
        const custRes = await fetch("/customers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: newCustomer.name,
            phone_number: form.phone_number,
            loan_account_number: newCustomer.loan_account_number,
            outstanding_amount: newCustomer.outstanding_amount ? Number(newCustomer.outstanding_amount) : undefined,
            due_date: newCustomer.due_date || undefined,
          }),
        });
        
        const custJson = await custRes.json();
        if (!custRes.ok) throw new Error(custJson.error ?? "Failed to create customer");
        finalCustomerId = custJson.id;
      } else {
        if (!selectedCustomerId) {
           throw new Error("Please select an existing customer.");
        }
        finalCustomerId = Number(selectedCustomerId);
      }

      // Send pre-built ISO timestamps generated in browser local time
      const res = await fetch("/scheduled-calls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone_number: form.phone_number,
          reason: form.reason,
          customer_id: finalCustomerId,
          // ISO strings created by the browser — timezone is already baked in
          timestamps: computedTimestamps.map((d) => d.toISOString()),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed to schedule calls");
      
      onSuccess();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  };

  const handleCustomerSelect = (custId: string) => {
    setSelectedCustomerId(Number(custId));
    const selected = customers.find((c) => String(c.id) === custId);
    if (selected && selected.phone_number) {
      set("phone_number", selected.phone_number);
    }
  };

  if (!open) return null;

  return (
    <div
      ref={backdropRef}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === backdropRef.current) onClose();
      }}
    >
      <div className="relative w-full max-w-xl mx-4 max-h-[90vh] flex flex-col rounded-[28px] border border-[#232323] bg-[radial-gradient(circle_at_top,rgba(37,99,235,0.11),transparent_50%),#0d0d0d] shadow-[0_32px_80px_rgba(0,0,0,0.6)] text-white overflow-hidden">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between px-6 pt-6 pb-4 border-b border-[#1a1a1a]">
          <div>
            <p className="text-xs uppercase tracking-[0.4em] text-[#666]">New Recurring Entry</p>
            <h2 className="mt-1 text-xl font-semibold">Schedule a Call</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#222] bg-[#111] text-[#888] transition-colors hover:text-white"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-6 py-5">
          <form onSubmit={handleSubmit} className="space-y-5">
            
            {/* Mode toggle */}
            <div>
              <div className="flex gap-2 rounded-xl border border-[#222] bg-[#111] p-1">
                {(["existing", "new"] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setMode(opt)}
                    className={`flex-1 rounded-lg py-2.5 text-xs font-semibold uppercase tracking-[0.25em] transition-all duration-200 ${
                      mode === opt
                        ? "bg-[#2563eb] text-white shadow-[0_4px_16px_rgba(37,99,235,0.3)]"
                        : "text-[#888] hover:text-white"
                    }`}
                  >
                    {opt === "existing" ? "Existing Customer" : "Add New Customer"}
                  </button>
                ))}
              </div>
            </div>

            {/* Customer Details */}
            {mode === "existing" ? (
              <div>
                <label className="block text-xs uppercase tracking-[0.3em] text-[#666] mb-2">
                  Select Customer<span className="text-rose-500 ml-0.5">*</span>
                </label>
                <select
                  required
                  value={selectedCustomerId}
                  onChange={(e) => handleCustomerSelect(e.target.value)}
                  className="w-full rounded-xl border border-[#222] bg-[#111] px-4 py-3 text-sm text-white outline-none focus:border-[#2563eb] transition-colors appearance-none"
                >
                  <option value="" disabled>-- Choose a customer --</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.phone_number ? `(${c.phone_number})` : ""}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 p-4 rounded-xl border border-[#222] bg-[#111]/50">
                <div className="col-span-2">
                  <label className="block text-[10px] uppercase tracking-[0.2em] text-[#666] mb-1">
                    Customer Name<span className="text-rose-500 ml-0.5">*</span>
                  </label>
                  <input
                    required
                    type="text"
                    value={newCustomer.name}
                    onChange={(e) => setCustomerField("name", e.target.value)}
                    placeholder="John Doe"
                    className="w-full rounded-lg border border-[#222] bg-[#1a1a1a] px-3 py-2 text-sm text-white outline-none focus:border-[#2563eb]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] uppercase tracking-[0.2em] text-[#666] mb-1">
                    Loan Account<span className="text-rose-500 ml-0.5">*</span>
                  </label>
                  <input
                    required
                    type="text"
                    value={newCustomer.loan_account_number}
                    onChange={(e) => setCustomerField("loan_account_number", e.target.value)}
                    placeholder="LN-XXXX"
                    className="w-full rounded-lg border border-[#222] bg-[#1a1a1a] px-3 py-2 text-sm text-white outline-none focus:border-[#2563eb]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] uppercase tracking-[0.2em] text-[#666] mb-1">
                    Outstanding Amount
                  </label>
                  <input
                    type="number"
                    value={newCustomer.outstanding_amount}
                    onChange={(e) => setCustomerField("outstanding_amount", e.target.value)}
                    placeholder="e.g. 50000"
                    className="w-full rounded-lg border border-[#222] bg-[#1a1a1a] px-3 py-2 text-sm text-white outline-none focus:border-[#2563eb]"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-[10px] uppercase tracking-[0.2em] text-[#666] mb-1">
                    Due Date
                  </label>
                  <input
                    type="date"
                    value={newCustomer.due_date}
                    onChange={(e) => setCustomerField("due_date", e.target.value)}
                    className="w-full rounded-lg border border-[#222] bg-[#1a1a1a] px-3 py-2 text-sm text-white outline-none focus:border-[#2563eb] scheme-dark"
                  />
                </div>
              </div>
            )}

            {/* Phone */}
            <div>
              <label className="block text-xs uppercase tracking-[0.3em] text-[#666] mb-2">
                Phone Number<span className="text-rose-500 ml-0.5">*</span>
              </label>
              <input
                required
                type="tel"
                value={form.phone_number}
                onChange={(e) => set("phone_number", e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full rounded-xl border border-[#222] bg-[#111] px-4 py-3 text-sm text-white placeholder-[#444] outline-none focus:border-[#2563eb] transition-colors"
                title={mode === "existing" ? "You can update the phone number for this specific call batch if needed." : ""}
              />
              {mode === "existing" && form.phone_number && (
                <p className="mt-1 text-[10px] text-[#555]">
                  Updating this only affects the newly scheduled calls, not the customer profile.
                </p>
              )}
            </div>

            {/* Date range */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs uppercase tracking-[0.3em] text-[#666] mb-2">
                  Start Date<span className="text-rose-500 ml-0.5">*</span>
                </label>
                <input
                  required
                  type="date"
                  value={form.startDate}
                  onChange={(e) => set("startDate", e.target.value)}
                  className="w-full rounded-xl border border-[#222] bg-[#111] px-4 py-3 text-sm text-white outline-none focus:border-[#2563eb] transition-colors [color-scheme:dark]"
                />
              </div>
              <div>
                <label className="block text-xs uppercase tracking-[0.3em] text-[#666] mb-2">
                  End Date<span className="text-rose-500 ml-0.5">*</span>
                </label>
                <input
                  required
                  type="date"
                  value={form.endDate}
                  min={form.startDate}
                  onChange={(e) => set("endDate", e.target.value)}
                  className="w-full rounded-xl border border-[#222] bg-[#111] px-4 py-3 text-sm text-white outline-none focus:border-[#2563eb] transition-colors [color-scheme:dark]"
                />
              </div>
            </div>

            {/* Time */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs uppercase tracking-[0.3em] text-[#666] mb-2">Hour (0–23)</label>
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={form.scheduledHour}
                  onChange={(e) => set("scheduledHour", e.target.value)}
                  className="w-full rounded-xl border border-[#222] bg-[#111] px-4 py-3 text-sm text-white outline-none focus:border-[#2563eb] transition-colors"
                />
              </div>
              <div>
                <label className="block text-xs uppercase tracking-[0.3em] text-[#666] mb-2">Minute (0–59)</label>
                <input
                  type="number"
                  min={0}
                  max={59}
                  value={form.scheduledMinute}
                  onChange={(e) => set("scheduledMinute", e.target.value)}
                  className="w-full rounded-xl border border-[#222] bg-[#111] px-4 py-3 text-sm text-white outline-none focus:border-[#2563eb] transition-colors"
                />
              </div>
            </div>

            {/* Recurrence toggle */}
            <div>
              <label className="block text-xs uppercase tracking-[0.3em] text-[#666] mb-2">Recurrence</label>
              <div className="flex gap-2 rounded-xl border border-[#222] bg-[#111] p-1">
                {(["daily", "alternate"] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => set("recurrence", opt)}
                    className={`flex-1 rounded-lg py-2.5 text-xs font-semibold uppercase tracking-[0.25em] transition-all duration-200 ${
                      form.recurrence === opt
                        ? "bg-[#2563eb] text-white shadow-[0_4px_16px_rgba(37,99,235,0.3)]"
                        : "text-[#888] hover:text-white"
                    }`}
                  >
                    {opt === "daily" ? "Every Day" : "Alternate Days"}
                  </button>
                ))}
              </div>
            </div>

            {/* Preview */}
            {computedDates.length > 0 && (
              <div className="rounded-xl border border-[#1c1c1c] bg-[#0a0a0a] px-4 py-3">
                <p className="text-xs uppercase tracking-[0.28em] text-[#555] mb-2">
                  Preview — {computedDates.length} call{computedDates.length !== 1 ? "s" : ""}
                </p>
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-1">
                  {computedDates.map((d) => (
                    <span
                      key={d}
                      className="rounded-full border border-[#2a2a2a] bg-[#141414] px-2.5 py-1 text-xs text-[#bbb]"
                    >
                      {d}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Reason */}
            <div>
              <label className="block text-xs uppercase tracking-[0.3em] text-[#666] mb-2">Reason / Notes</label>
              <textarea
                value={form.reason}
                onChange={(e) => set("reason", e.target.value)}
                placeholder="e.g. Follow-up on overdue EMI payment…"
                rows={3}
                className="w-full resize-none rounded-xl border border-[#222] bg-[#111] px-4 py-3 text-sm text-white placeholder-[#444] outline-none focus:border-[#2563eb] transition-colors"
              />
            </div>

            {/* Error */}
            {error && (
              <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
                {error}
              </p>
            )}

            {/* Actions */}
            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 rounded-xl border border-[#222] bg-[#111] py-3 text-sm font-semibold text-[#888] transition-colors hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading || computedDates.length === 0}
                className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-[linear-gradient(135deg,#2563eb,#1d4ed8)] py-3 text-sm font-semibold shadow-[0_8px_24px_rgba(37,99,235,0.3)] transition-all duration-200 hover:scale-[1.02] disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100"
              >
                {loading ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    Saving…
                  </>
                ) : (
                  <>
                    <CalendarPlus size={15} />
                    Schedule {computedDates.length > 0 ? `${computedDates.length} Call${computedDates.length !== 1 ? "s" : ""}` : "Calls"}
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

/* ─────────────────────────────────────────────────────────────────────────── */
/*  Main Page Client                                                            */
/* ─────────────────────────────────────────────────────────────────────────── */

const ScheduledCallsPageClient = ({ data }: { data: CallsSchedulingPageData }) => {
  const router = useRouter();
  const [expanded, setExpanded] = useState(false);
  const [tab, setTab] = useState<"upcoming" | "past">("upcoming");
  const [selectedCallId, setSelectedCallId] = useState<number | null>(
    data.upcomingCalls[0]?.id ?? data.pastCalls[0]?.id ?? null,
  );
  const [modalOpen, setModalOpen] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const selectedCalls = tab === "upcoming" ? data.upcomingCalls : data.pastCalls;
  const activeCall = useMemo(
    () => selectedCalls.find((call) => call.id === selectedCallId) ?? selectedCalls[0] ?? null,
    [selectedCallId, selectedCalls],
  );

  const handleViewMore = (call: ScheduledCall) => {
    setSelectedCallId(call.id);
    setExpanded(true);
  };

  const handleJoinNow = (call: ScheduledCall) => {
    const params = new URLSearchParams({
      name: call.customers?.name ?? "Unknown customer",
      id: call.customers?.loan_account_number ?? String(call.id),
      phone: call.phone_number ?? call.customers?.phone_number ?? "",
      domain: "finance",
      amount: String(call.customers?.outstanding_amount ?? 0),
      bank: "VANI Finance",
      agent: call.sessions?.users?.name ?? "VANI Agent",
      scheduledCallId: String(call.id),
      autoStartScheduled: "false",
    });

    router.push(`/call?${params.toString()}`);
  };

  const handleScheduleSuccess = () => {
    setSuccessMsg("Call(s) scheduled successfully!");
    setTimeout(() => setSuccessMsg(null), 4000);
    router.refresh();
  };

  return (
    <div className="min-h-screen w-full bg-[#050505] font-oxanium text-white">
      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="flex w-full items-center justify-center gap-4 px-6 pb-2 pt-6">
        <div className="flex w-1/3 items-center justify-start">
          <div>
            <p className="text-xs uppercase tracking-[0.45em] text-[#727272]">Operations Queue</p>
            <h1 className="mt-2 text-3xl font-semibold text-white">Scheduled Calls</h1>
          </div>
        </div>
        <div className="w-1/3" />
        <div className="flex w-1/3 items-center justify-end gap-3">
          {/* ── Schedule New Call button ─────────────────────────────────── */}
          <button
            id="schedule-call-btn"
            onClick={() => setModalOpen(true)}
            className="flex items-center gap-2 rounded-2xl border border-[#2563eb]/40 bg-[linear-gradient(135deg,rgba(37,99,235,0.18),rgba(29,78,216,0.12))] px-5 py-3 text-sm font-semibold text-[#93bbfc] shadow-[0_4px_20px_rgba(37,99,235,0.15)] transition-all duration-200 hover:border-[#2563eb]/70 hover:bg-[linear-gradient(135deg,rgba(37,99,235,0.28),rgba(29,78,216,0.22))] hover:text-white hover:shadow-[0_6px_24px_rgba(37,99,235,0.25)] hover:scale-[1.02]"
          >
            <CalendarPlus size={16} />
            Schedule Call
          </button>

          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#1d1d1d] bg-[#0d0d0d] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
            <ArrowLeft size={20} className="text-[#f4f4f4]" />
          </div>
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#1d1d1d] bg-[#0d0d0d] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
            <ArrowRight size={20} className="text-[#f4f4f4]" />
          </div>
        </div>
      </div>

      {/* ── Success toast ───────────────────────────────────────────────────── */}
      {successMsg && (
        <div className="mx-6 mt-3 flex items-center gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-5 py-3 text-sm text-emerald-300">
          <div className="h-2 w-2 rounded-full bg-emerald-400" />
          {successMsg}
        </div>
      )}

      {/* ── Week summary grid ───────────────────────────────────────────────── */}
      <div className="grid w-full grid-cols-2 gap-4 px-6 py-4 md:grid-cols-3 xl:grid-cols-7">
        {data.weekSummary.map((day) => (
          <SummaryCard key={day.day} {...day} />
        ))}
      </div>

      {/* ── Tab bar + view details ──────────────────────────────────────────── */}
      <div className="flex w-full flex-col gap-4 px-6 py-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex w-full items-center justify-start gap-3">
          <button
            type="button"
            onClick={() => setTab("upcoming")}
            className={`rounded-2xl px-5 py-3 text-base font-semibold transition-all duration-200 ${
              tab === "upcoming"
                ? "border border-[#2a2a2a] bg-[#121212] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
                : "text-[#a0a0a0] hover:bg-[#101010] hover:text-white"
            }`}
          >
            <span className="flex items-center gap-2">
              Upcoming Sessions
              <span className="rounded-full bg-[#1c1c1c] px-2.5 py-1 text-xs text-[#d0d0d0]">
                {data.upcomingCalls.length}
              </span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => setTab("past")}
            className={`rounded-2xl px-5 py-3 text-base font-semibold transition-all duration-200 ${
              tab === "past"
                ? "border border-[#2a2a2a] bg-[#121212] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
                : "text-[#a0a0a0] hover:bg-[#101010] hover:text-white"
            }`}
          >
            <span className="flex items-center gap-2">
              Past Logs
              <span className="rounded-full bg-[#1c1c1c] px-2.5 py-1 text-xs text-[#d0d0d0]">
                {data.pastCalls.length}
              </span>
            </span>
          </button>
        </div>
        <div className="flex w-full items-center justify-end gap-4">
          <button
            className="rounded-2xl border border-[#1f1f1f] bg-[#0e0e0e] px-5 py-3 text-sm font-semibold tracking-[0.18em] text-white transition-colors duration-200 hover:bg-[#141414]"
            onClick={() => setExpanded((current) => !current)}
          >
            {expanded ? "HIDE DETAILS" : "VIEW DETAILS"}
          </button>
        </div>
      </div>

      {/* ── Calls list + detail panel ───────────────────────────────────────── */}
      <div className="flex w-full flex-col gap-4 px-6 py-2 xl:flex-row overflow-x-hidden">
        <div
          className={`${
            expanded ? "xl:w-[58%]" : "w-full"
          } flex min-h-[520px] flex-col gap-4 rounded-[28px] border border-[#151515] bg-[#080808] p-4 shadow-[0_18px_60px_rgba(0,0,0,0.35)] transition-all duration-700`}
        >
          {selectedCalls.map((call) => (
            <div
              key={call.id}
              className={`grid min-h-[154px] grid-cols-1 gap-4 rounded-[24px] border p-4 text-white transition-all duration-200 xl:grid-cols-[148px_minmax(0,1.15fr)_minmax(0,1.4fr)_150px_150px] ${
                activeCall?.id === call.id
                  ? "border-[#303030] bg-[linear-gradient(135deg,rgba(34,34,34,0.96),rgba(14,14,14,0.98))] shadow-[0_16px_45px_rgba(0,0,0,0.32)]"
                  : "border-[#171717] bg-[#0c0c0c] hover:border-[#262626] hover:bg-[#101010]"
              }`}
            >
              <div className="relative flex h-full flex-col justify-center rounded-[20px] border border-[#1f1f1f] bg-[#111111] px-5 py-4">
                <div
                  className={`absolute left-0 top-3 h-[calc(100%-24px)] w-1.5 rounded-r-xl ${getStatusAccent(call.status)}`}
                />
                <p className="text-xs uppercase tracking-[0.35em] text-[#7c7c7c]">Scheduled</p>
                <h2 className="mt-3 text-3xl font-semibold text-white">{formatTime(call.scheduled_time)}</h2>
                <span
                  className={`mt-3 w-fit rounded-full border px-3 py-1 text-xs uppercase tracking-[0.2em] ${getStatusBadge(call.status)}`}
                >
                  {formatStatus(call.status)}
                </span>
              </div>

              <div className="flex h-full items-center gap-4 rounded-[20px] border border-[#171717] bg-[#0f0e10] px-4 py-3">
                <Image
                  src="/profilepic.png"
                  alt="profile_pic"
                  className="rounded-full border border-[#2c2c2c]"
                  width={68}
                  height={68}
                />
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-2xl text-white">{call.customers?.name ?? "Unknown customer"}</h3>
                  <div className="mt-2 text-sm uppercase tracking-[0.2em] text-[#8d8d8d]">
                    {call.sessions?.finance_reports[0]?.next_action?.replaceAll("_", " ") ?? "Follow up"}
                  </div>
                  <p className="mt-3 truncate text-sm text-[#bdbdbd]">
                    {call.customers?.loan_account_number ?? "Loan account unavailable"}
                  </p>
                </div>
              </div>

              <div className="flex h-full min-w-0 flex-col justify-between rounded-[20px] border border-[#171717] bg-[#0f0f0f] p-4">
                <p className="text-xs uppercase tracking-[0.3em] text-[#6f6f6f]">Reason</p>
                <div className="mt-3 line-clamp-3 text-sm leading-6 text-[#dbdbdb]">
                  {call.reason ?? "No reason recorded."}
                </div>
                <p className="mt-4 text-xs uppercase tracking-[0.22em] text-[#7e7e7e]">
                  Outstanding {formatAmount(call.customers?.outstanding_amount ?? null)}
                </p>
              </div>

              <div className="flex h-full items-stretch justify-center">
                <button
                  className="flex w-full items-center justify-center gap-2 rounded-[20px] border border-[#272727] bg-[#171717] px-4 py-4 text-base font-semibold transition-all duration-200 hover:border-[#3a3a3a] hover:bg-[#1d1d1d]"
                  onClick={() => handleViewMore(call)}
                >
                  <Info size={18} />
                  View More
                </button>
              </div>

              <div className="flex h-full items-stretch justify-center">
                <button
                  className="flex w-full items-center justify-center gap-2 rounded-[20px] bg-[linear-gradient(135deg,#2563eb,#1d4ed8)] px-4 py-4 text-base font-semibold shadow-[0_14px_30px_rgba(37,99,235,0.22)] transition-transform duration-200 hover:scale-[1.01]"
                  onClick={() => handleJoinNow(call)}
                >
                  <Video size={18} />
                  Join Now
                </button>
              </div>
            </div>
          ))}
        </div>

        <div
          className={`${
            expanded ? "xl:w-[42%]" : "w-0"
          } flex transition-all duration-700 ${expanded ? "opacity-100" : "pointer-events-none opacity-0"}`}
        >
          {activeCall ? (
            <div className="w-full rounded-[28px] border border-[#171717] bg-[radial-gradient(circle_at_top,rgba(37,99,235,0.09),transparent_45%),#0d0d0d] p-6 text-white shadow-[0_20px_70px_rgba(0,0,0,0.35)]">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs uppercase tracking-[0.35em] text-[#7a7a7a]">Selected Profile</p>
                  <h2 className="mt-3 text-3xl font-semibold">{activeCall.customers?.name ?? "Unknown customer"}</h2>
                </div>
                <span
                  className={`rounded-full border px-4 py-2 text-xs uppercase tracking-[0.2em] ${getStatusBadge(activeCall.status)}`}
                >
                  {formatStatus(activeCall.status)}
                </span>
              </div>

              <div className="mt-8 grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded-2xl border border-[#1d1d1d] bg-[#121212] p-4">
                  <p className="text-xs uppercase tracking-[0.28em] text-[#767676]">Phone</p>
                  <p className="mt-2 text-base text-[#e8e8e8]">{activeCall.phone_number ?? "Unavailable"}</p>
                </div>
                <div className="rounded-2xl border border-[#1d1d1d] bg-[#121212] p-4">
                  <p className="text-xs uppercase tracking-[0.28em] text-[#767676]">Loan Account</p>
                  <p className="mt-2 text-base text-[#e8e8e8]">
                    {activeCall.customers?.loan_account_number ?? "Unavailable"}
                  </p>
                </div>
                <div className="rounded-2xl border border-[#1d1d1d] bg-[#121212] p-4">
                  <p className="text-xs uppercase tracking-[0.28em] text-[#767676]">Scheduled</p>
                  <p className="mt-2 text-base text-[#e8e8e8]">
                    {new Date(activeCall.scheduled_time).toLocaleString("en-IN")}
                  </p>
                </div>
                <div className="rounded-2xl border border-[#1d1d1d] bg-[#121212] p-4">
                  <p className="text-xs uppercase tracking-[0.28em] text-[#767676]">Outstanding</p>
                  <p className="mt-2 text-base text-[#e8e8e8]">
                    {formatAmount(activeCall.customers?.outstanding_amount ?? null)}
                  </p>
                </div>
              </div>

              <div className="mt-8 rounded-[24px] border border-[#1b1b1b] bg-[#101010] p-5">
                <p className="text-xs uppercase tracking-[0.32em] text-[#767676]">Call Context</p>
                <p className="mt-4 text-sm leading-7 text-[#d4d4d4]">
                  {activeCall.reason ?? "No reason recorded."}
                </p>
              </div>

              <div className="mt-8 space-y-3">
                <div className="flex items-center justify-between rounded-2xl border border-[#171717] bg-[#101010] px-4 py-3">
                  <p className="text-sm text-[#8f8f8f]">Last payment status</p>
                  <p className="text-sm font-semibold text-white">
                    {activeCall.sessions?.finance_reports[0]?.payment_status ?? "Unknown"}
                  </p>
                </div>
                <div className="flex items-center justify-between rounded-2xl border border-[#171717] bg-[#101010] px-4 py-3">
                  <p className="text-sm text-[#8f8f8f]">Next action</p>
                  <p className="text-right text-sm font-semibold text-white">
                    {activeCall.sessions?.finance_reports[0]?.next_action?.replaceAll("_", " ") ?? "Not set"}
                  </p>
                </div>
                <div className="flex items-center justify-between rounded-2xl border border-[#171717] bg-[#101010] px-4 py-3">
                  <p className="text-sm text-[#8f8f8f]">Assigned agent</p>
                  <p className="text-sm font-semibold text-white">
                    {activeCall.sessions?.users?.name ?? "Unassigned"}
                  </p>
                </div>
                <div className="rounded-2xl border border-[#171717] bg-[#101010] px-4 py-3">
                  <p className="text-sm text-[#8f8f8f]">Latest alert</p>
                  <p className="mt-2 text-sm leading-6 text-white">
                    {activeCall.sessions?.alerts[0]?.message ?? "No linked alert"}
                  </p>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {/* ── Bottom stats ────────────────────────────────────────────────────── */}
      <div className="flex w-full gap-4 px-6 pb-8 pt-4">
        <div className="flex w-full items-center justify-center gap-4">
          <div className="grid w-full grid-cols-1 gap-4 rounded-[28px] border border-[#171717] bg-[#0b0b0b] p-6 text-white md:grid-cols-3">
            <div className="rounded-2xl border border-[#151515] bg-[#101010] p-4">
              <p className="text-sm uppercase tracking-[0.28em] text-[#888]">Upcoming</p>
              <p className="mt-3 text-4xl">{data.upcomingCalls.length}</p>
            </div>
            <div className="rounded-2xl border border-[#151515] bg-[#101010] p-4">
              <p className="text-sm uppercase tracking-[0.28em] text-[#888]">Past</p>
              <p className="mt-3 text-4xl">{data.pastCalls.length}</p>
            </div>
            <div className="rounded-2xl border border-[#151515] bg-[#101010] p-4">
              <p className="text-sm uppercase tracking-[0.28em] text-[#888]">This Week</p>
              <p className="mt-3 text-4xl">
                {data.weekSummary.reduce((sum, item) => sum + item.totalCalls, 0)}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* ── Schedule Call Modal ─────────────────────────────────────────────── */}
      <ScheduleCallModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSuccess={handleScheduleSuccess}
      />
    </div>
  );
};

export default ScheduledCallsPageClient;
