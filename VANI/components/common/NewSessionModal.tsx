"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  X,
  Search,
  ChevronRight,
  Mic,
  Upload,
  Cloud,
  FileAudio,
  CheckCircle,
  AlertCircle,
  Loader2,
  ArrowLeft,
  Plus,
} from "lucide-react";
import useRecordingStore from "@/store/useRecordingStore";
import { AddNewModal } from "@/components/sessions/AddNewModal";
import { cn } from "@/lib/utils";

// ─── Types ────────────────────────────────────────────────────────────────────

interface Patient {
  id: number;
  name: string;
  phone_number: string | null;
  age: number | null;
  blood_group: string | null;
  insurance_id: string | null;
  chronic_conditions: string | null;
  healthcare_reports?: { severity?: string | null }[];
}

interface Customer {
  id: number;
  name: string;
  phone_number: string | null;
  loan_account_number: string | null;
  outstanding_amount: number | null;
  due_date: string | null;
}

type Entity = Patient | Customer;

interface NewSessionModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type Step = "select" | "action" | "upload";

// ─── Helpers ─────────────────────────────────────────────────────────────────

function getInitials(name: string) {
  return name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

function isPatient(entity: Entity): entity is Patient {
  return "age" in entity;
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function NewSessionModal({ isOpen, onClose }: NewSessionModalProps) {
  const router = useRouter();
  const selectedDomain = useRecordingStore((state) => state.selectedDomain);
  const setSelectedPatientId = useRecordingStore((state) => state.setSelectedPatientId);
  const setSelectedPatientName = useRecordingStore((state) => state.setSelectedPatientName);

  // Step state
  const [step, setStep] = useState<Step>("select");

  // Entity selection
  const [entities, setEntities] = useState<Entity[]>([]);
  const [loadingEntities, setLoadingEntities] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedEntity, setSelectedEntity] = useState<Entity | null>(null);
  const [addNewOpen, setAddNewOpen] = useState(false);

  // Upload state (step 3)
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState(false);
  const [uploadError, setUploadError] = useState(false);

  const searchRef = useRef<HTMLInputElement>(null);

  // Determine domain label
  const domain = selectedDomain ?? "healthcare";
  const isHealthcare = domain === "healthcare";
  const entityLabel = isHealthcare ? "patient" : "customer";
  const entityLabelPlural = isHealthcare ? "patients" : "customers";

  // ─── Fetch entities ─────────────────────────────────────────────────────────

  useEffect(() => {
    if (!isOpen) return;
    setLoadingEntities(true);
    fetch(`/api/entities?domain=${domain}`)
      .then((r) => r.json())
      .then((json) => setEntities(json.data ?? []))
      .catch(() => setEntities([]))
      .finally(() => setLoadingEntities(false));
  }, [isOpen, domain]);

  // Focus search on open
  useEffect(() => {
    if (isOpen && step === "select") {
      setTimeout(() => searchRef.current?.focus(), 100);
    }
  }, [isOpen, step]);

  // ─── Keyboard / scroll lock ─────────────────────────────────────────────────

  const handleClose = useCallback(() => {
    setStep("select");
    setSelectedEntity(null);
    setSearchQuery("");
    setSelectedFile(null);
    setUploading(false);
    setUploadSuccess(false);
    setUploadError(false);
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isOpen, handleClose]);

  useEffect(() => {
    document.body.style.overflow = isOpen ? "hidden" : "unset";
    return () => { document.body.style.overflow = "unset"; };
  }, [isOpen]);

  // ─── Filtered entities ──────────────────────────────────────────────────────

  const filtered = entities.filter((e) => {
    const q = searchQuery.toLowerCase();
    if (!q) return true;
    if (isPatient(e)) {
      return (
        e.name.toLowerCase().includes(q) ||
        (e.phone_number?.includes(q) ?? false) ||
        (e.insurance_id?.toLowerCase().includes(q) ?? false)
      );
    } else {
      const c = e as Customer;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.phone_number?.includes(q) ?? false) ||
        (c.loan_account_number?.toLowerCase().includes(q) ?? false)
      );
    }
  });

  // ─── Step handlers ──────────────────────────────────────────────────────────

  const handleSelectEntity = (entity: Entity) => {
    setSelectedEntity(entity);
    setStep("action");
  };

  const handleAddNew = (newEntity: Entity) => {
    setEntities((prev) => [newEntity, ...prev]);
    setAddNewOpen(false);
    handleSelectEntity(newEntity);
  };

  const handleRecordNow = () => {
    if (!selectedEntity) return;
    setSelectedPatientId(selectedEntity.id);
    setSelectedPatientName(selectedEntity.name);
    handleClose();
    router.push("/voice");
  };

  // ─── Upload handlers ────────────────────────────────────────────────────────

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) { setSelectedFile(file); setUploadError(false); }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file?.type.startsWith("audio/")) { setSelectedFile(file); setUploadError(false); }
  };

  const handleFileUpload = async () => {
    if (!selectedFile || !selectedEntity) return;
    setUploading(true);
    setUploadError(false);
    const formData = new FormData();
    formData.append("audio", selectedFile);
    formData.append("patientId", String(selectedEntity.id));
    formData.append("domain", domain);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL}/upload-recording`, {
        method: "POST",
        body: formData,
      });
      if (res.ok) {
        const data = await res.json();
        setUploadSuccess(true);
        setTimeout(() => router.push(`/sessions/${data.sessionId}`), 1500);
      } else {
        setUploadError(true);
      }
    } catch {
      setUploadError(true);
    } finally {
      setUploading(false);
    }
  };

  // ─── Render ─────────────────────────────────────────────────────────────────

  if (!isOpen) return null;
  if (typeof window === "undefined") return null;

  return createPortal(
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm"
        onClick={(e) => { if (e.target === e.currentTarget) handleClose(); }}
      >
        <div className="relative w-[92%] max-w-xl bg-[#0f0e10] border border-[rgba(51,65,85,0.6)] rounded-2xl shadow-2xl animate-in fade-in zoom-in duration-200 flex flex-col max-h-[90vh]">

          {/* Close */}
          <button
            onClick={handleClose}
            className="absolute top-4 right-4 z-10 text-[#9d9d9d] hover:text-white transition-colors"
          >
            <X size={20} />
          </button>

          {/* ─── STEP 1: SELECT ENTITY ─────────────────────────────────────── */}
          {step === "select" && (
            <div className="flex flex-col overflow-hidden">
              {/* Header */}
              <div className="p-6 pb-4 border-b border-[#1a1a1a]">
                <p className="text-xs font-mono text-[#6b6b6b] uppercase tracking-wider mb-1">
                  Step 1 of 2
                </p>
                <h2 className="font-oxanium font-bold text-white text-2xl">
                  {isHealthcare ? "Select a Patient" : "Select a Customer"}
                </h2>
                <p className="text-sm text-[#6b6b6b] font-lexend mt-1">
                  Choose an existing {entityLabel} or create a new one to begin
                </p>

                {/* Search */}
                <div className="relative mt-4">
                  <Search
                    size={16}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-[#6b6b6b]"
                  />
                  <input
                    ref={searchRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={`Search ${entityLabelPlural} by name or ${isHealthcare ? "ID" : "account"}...`}
                    className="w-full bg-[#161616] border border-[#1f1f1f] rounded-xl pl-9 pr-4 py-2.5 text-white font-lexend text-sm placeholder-[#4a4a4a] outline-none focus:border-[#2c2c2c] transition-colors"
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery("")}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6b6b6b] hover:text-white transition-colors"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              </div>

              {/* Entity List */}
              <div className="flex-1 overflow-y-auto p-3 min-h-0" style={{ maxHeight: "380px" }}>

                {/* Add New button - always at top */}
                <button
                  onClick={() => setAddNewOpen(true)}
                  className={cn(
                    "w-full flex items-center gap-3 px-4 py-3 rounded-xl border mb-2 transition-all duration-150 text-left",
                    isHealthcare
                      ? "border-teal-500/30 bg-teal-500/8 hover:bg-teal-500/15 text-teal-400"
                      : "border-amber-500/30 bg-amber-500/8 hover:bg-amber-500/15 text-amber-400"
                  )}
                >
                  <span
                    className={cn(
                      "flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
                      isHealthcare ? "bg-teal-500/20" : "bg-amber-500/20"
                    )}
                  >
                    <Plus size={16} />
                  </span>
                  <div>
                    <p className="text-sm font-semibold font-outfit">
                      {isHealthcare ? "Add New Patient" : "Add New Customer"}
                    </p>
                    <p className="text-xs text-[#6b6b6b] font-lexend">
                      Create a new {entityLabel} record
                    </p>
                  </div>
                </button>

                {/* Divider */}
                {entities.length > 0 && (
                  <div className="flex items-center gap-2 my-3 px-1">
                    <div className="flex-1 h-px bg-[#1a1a1a]" />
                    <span className="text-[10px] font-mono text-[#4a4a4a] uppercase tracking-widest">
                      existing {entityLabelPlural}
                    </span>
                    <div className="flex-1 h-px bg-[#1a1a1a]" />
                  </div>
                )}

                {loadingEntities ? (
                  <div className="flex items-center justify-center py-10">
                    <Loader2 size={24} className="text-[#6b6b6b] animate-spin" />
                  </div>
                ) : filtered.length === 0 && searchQuery ? (
                  <div className="text-center py-8">
                    <p className="text-[#6b6b6b] text-sm font-lexend">
                      No {entityLabelPlural} match your search
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {filtered.map((entity) => (
                      <EntityRow
                        key={entity.id}
                        entity={entity}
                        isHealthcare={isHealthcare}
                        onSelect={handleSelectEntity}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ─── STEP 2: CHOOSE ACTION ─────────────────────────────────────── */}
          {step === "action" && selectedEntity && (
            <div className="p-6">
              {/* Back */}
              <button
                onClick={() => { setStep("select"); setSelectedEntity(null); }}
                className="flex items-center gap-1.5 text-[#6b6b6b] text-xs font-mono hover:text-white transition-colors mb-5"
              >
                <ArrowLeft size={14} />
                Back to {entityLabelPlural}
              </button>

              {/* Selected entity info */}
              <div className="flex items-center gap-3 mb-6">
                <div
                  className={cn(
                    "w-11 h-11 rounded-full flex items-center justify-center text-base font-bold font-oxanium border flex-shrink-0",
                    isHealthcare
                      ? "bg-blue-500/15 border-blue-500/30 text-blue-400"
                      : "bg-amber-500/15 border-amber-500/30 text-amber-400"
                  )}
                >
                  {getInitials(selectedEntity.name)}
                </div>
                <div>
                  <h2 className="font-oxanium font-bold text-white text-xl leading-tight">
                    {selectedEntity.name}
                  </h2>
                  <p className="text-[#6b6b6b] text-xs font-mono mt-0.5">
                    {isHealthcare
                      ? `ID #${String(selectedEntity.id).padStart(5, "0")}`
                      : `AC: ${(selectedEntity as Customer).loan_account_number ?? "—"}`}
                  </p>
                </div>
              </div>

              <p className="text-[#6b6b6b] text-xs font-mono uppercase tracking-wider mb-3">
                Step 2 of 2 · Start a New Session
              </p>

              <div className="grid grid-cols-2 gap-3">
                {/* Record Now */}
                <div
                  onClick={handleRecordNow}
                  className="bg-[rgba(59,130,246,0.06)] border border-[rgba(59,130,246,0.2)] rounded-xl p-5 cursor-pointer transition-all duration-200 hover:border-[rgba(59,130,246,0.6)] hover:bg-[rgba(59,130,246,0.1)] group"
                >
                  <Mic size={32} className="text-blue-500 mb-3 group-hover:scale-110 transition-transform duration-200" />
                  <h3 className="text-white font-bold font-oxanium text-base mb-1">Record Now</h3>
                  <p className="text-[#6b6b6b] text-xs font-lexend leading-relaxed">
                    Start a live session with real-time transcription
                  </p>
                </div>

                {/* Upload Recording */}
                <div
                  onClick={() => setStep("upload")}
                  className="bg-[rgba(139,92,246,0.06)] border border-[rgba(139,92,246,0.2)] rounded-xl p-5 cursor-pointer transition-all duration-200 hover:border-[rgba(139,92,246,0.6)] hover:bg-[rgba(139,92,246,0.1)] group"
                >
                  <Upload size={32} className="text-purple-500 mb-3 group-hover:scale-110 transition-transform duration-200" />
                  <h3 className="text-white font-bold font-oxanium text-base mb-1">Upload Recording</h3>
                  <p className="text-[#6b6b6b] text-xs font-lexend leading-relaxed">
                    Upload an existing audio file for analysis
                  </p>
                </div>
              </div>

              <p className="text-[#6b6b6b] text-[11px] font-lexend mt-4 text-center">
                Session will be linked to this {isHealthcare ? "patient's medical" : "customer's account"} history
              </p>
            </div>
          )}

          {/* ─── STEP 3: UPLOAD ────────────────────────────────────────────── */}
          {step === "upload" && selectedEntity && (
            <div className="p-6">
              <button
                onClick={() => { setStep("action"); setSelectedFile(null); setUploadError(false); }}
                className="flex items-center gap-1.5 text-[#6b6b6b] text-xs font-mono hover:text-white transition-colors mb-5"
              >
                <ArrowLeft size={14} />
                Back to options
              </button>

              <h2 className="font-oxanium font-bold text-white text-xl mb-1">Upload Recording</h2>
              <p className="text-[#6b6b6b] text-xs font-mono mb-5">
                For {selectedEntity.name}
              </p>

              {uploadSuccess ? (
                <div className="flex flex-col items-center justify-center py-10 gap-3">
                  <CheckCircle size={48} className="text-green-500" />
                  <h3 className="text-white font-bold font-oxanium text-lg">Processing Complete!</h3>
                  <p className="text-[#6b6b6b] text-sm font-lexend">Redirecting to report...</p>
                </div>
              ) : uploadError ? (
                <div className="flex flex-col items-center justify-center py-10 gap-3">
                  <AlertCircle size={48} className="text-red-500" />
                  <h3 className="text-white font-bold font-oxanium text-lg">Upload Failed</h3>
                  <p className="text-[#6b6b6b] text-sm font-lexend text-center">Please try again</p>
                  <button
                    onClick={() => { setUploadError(false); setSelectedFile(null); }}
                    className="mt-2 px-6 py-2 bg-[#2b7fff] text-white rounded-xl font-outfit font-semibold hover:scale-105 transition-transform"
                  >
                    Try Again
                  </button>
                </div>
              ) : uploading ? (
                <div className="flex flex-col items-center justify-center py-10 gap-3">
                  <Loader2 size={48} className="text-blue-500 animate-spin" />
                  <h3 className="text-white font-bold font-oxanium text-lg">Uploading...</h3>
                  <p className="text-[#6b6b6b] text-sm font-lexend">Processing your recording</p>
                </div>
              ) : selectedFile ? (
                <div className="flex flex-col gap-3">
                  <div className="flex items-center gap-3 bg-[#1a1a1a] rounded-xl p-3">
                    <FileAudio size={20} className="text-purple-400 flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-white text-sm font-lexend truncate">{selectedFile.name}</p>
                      <p className="text-[#6b6b6b] text-xs font-mono">
                        {(selectedFile.size / 1024 / 1024).toFixed(2)} MB
                      </p>
                    </div>
                    <button
                      onClick={() => setSelectedFile(null)}
                      className="text-[#6b6b6b] hover:text-red-400 transition-colors"
                    >
                      <X size={16} />
                    </button>
                  </div>
                  <button
                    onClick={handleFileUpload}
                    className="w-full py-3 bg-[#8B5CF6] hover:bg-[#7C3AED] text-white rounded-xl font-outfit font-semibold transition-all duration-200 hover:scale-[1.02]"
                  >
                    Upload & Process
                  </button>
                </div>
              ) : (
                <div
                  onDrop={handleDrop}
                  onDragOver={(e) => e.preventDefault()}
                  className="border-2 border-dashed border-[rgba(139,92,246,0.3)] bg-[rgba(139,92,246,0.04)] rounded-xl p-8 text-center"
                >
                  <input
                    type="file"
                    accept=".mp3,.wav,.m4a,.webm,.ogg"
                    onChange={handleFileSelect}
                    className="hidden"
                    id="ns-file-upload"
                  />
                  <label htmlFor="ns-file-upload" className="cursor-pointer">
                    <Cloud size={48} className="text-[#6b6b6b] mx-auto mb-3" />
                    <p className="text-white font-lexend text-sm mb-1">Drop your audio file here</p>
                    <p className="text-[#6b6b6b] text-xs font-mono mb-3">.mp3, .wav, .m4a, .webm up to 100MB</p>
                    <span className="text-[#8B5CF6] text-sm font-lexend hover:underline">Browse files</span>
                  </label>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Add New (Patient/Customer) modal */}
      <AddNewModal
        isOpen={addNewOpen}
        onClose={() => setAddNewOpen(false)}
        domain={domain}
        onAdd={handleAddNew}
      />
    </>
  , document.body);
}

// ─── Entity Row ───────────────────────────────────────────────────────────────

function EntityRow({
  entity,
  isHealthcare,
  onSelect,
}: {
  entity: Entity;
  isHealthcare: boolean;
  onSelect: (e: Entity) => void;
}) {
  const subtitle = isPatient(entity)
    ? entity.phone_number ?? `Age ${entity.age ?? "?"}`
    : `AC: ${(entity as Customer).loan_account_number ?? "—"}`;

  return (
    <button
      onClick={() => onSelect(entity)}
      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl bg-[#111111] hover:bg-[#1a1a1a] border border-transparent hover:border-[#2a2a2a] transition-all duration-150 text-left group"
    >
      {/* Avatar */}
      <div
        className={cn(
          "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold font-oxanium border",
          isHealthcare
            ? "bg-blue-500/15 border-blue-500/25 text-blue-400"
            : "bg-amber-500/15 border-amber-500/25 text-amber-400"
        )}
      >
        {getInitials(entity.name)}
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <p className="text-white text-sm font-outfit font-medium truncate">{entity.name}</p>
        <p className="text-[#5a5a5a] text-xs font-mono truncate">{subtitle}</p>
      </div>

      <ChevronRight
        size={16}
        className="text-[#3a3a3a] group-hover:text-[#6b6b6b] transition-colors flex-shrink-0"
      />
    </button>
  );
}
