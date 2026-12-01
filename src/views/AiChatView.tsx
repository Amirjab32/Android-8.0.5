import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Edit3,
  FileJson,
  FileSpreadsheet,
  FileText,
  ListChecks,
  Notebook,
  Pin,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { useThemeStyles } from "@/lib/useThemeStyles";
import { Note, NoteStore, Task } from "@/lib/store";
import {
  MONTH_NAMES,
  getGregorianToday,
  getTodayJalali,
  toPersianDigits,
  toShamsiShort,
  todayShamsiShort,
} from "@/lib/shamsi";
import {
  AI_LAST_ARCHIVED_MONTH_KEY,
  AI_MEMORY_CATEGORY_LABELS,
  AI_MEMORY_UPDATED_EVENT,
  AI_STRICT_MODE_KEY,
  AiMemoryCategory,
  AiMemoryItem,
  AiMemoryStatus,
  AiMemoryUpdateOp,
  ApplyExternalAiPatchResult,
  ExternalAiPatchSelection,
  MAX_AI_MEMORY_ITEMS,
  ParsedExternalPatchResult,
  applyExternalAiPatch,
  buildExternalAiBriefing,
  buildMonthlyAiArchive,
  clampConfidence,
  copyTextSafely,
  fetchAiMemory,
  formatMemoryForExternalAi,
  getCachedAiMemory,
  listAvailableArchiveMonths,
  parseExternalAiPatch,
  saveAiMemory,
} from "@/lib/geminiAssistant";

const PRIORITY_META: Record<
  Task["priority"],
  { label: string; color: string; bg: string; border: string }
> = {
  high: {
    label: "فوری",
    color: "#f43f5e",
    bg: "rgba(244, 63, 94, 0.12)",
    border: "rgba(244, 63, 94, 0.3)",
  },
  medium: {
    label: "متوسط",
    color: "#f59e0b",
    bg: "rgba(245, 158, 11, 0.12)",
    border: "rgba(245, 158, 11, 0.3)",
  },
  low: {
    label: "کم",
    color: "#10b981",
    bg: "rgba(16, 185, 129, 0.12)",
    border: "rgba(16, 185, 129, 0.3)",
  },
};

const CATEGORY_OPTIONS: AiMemoryCategory[] = [
  "timing",
  "efficiency",
  "excuse",
  "promise",
  "routine",
  "insight",
];

const STATUS_OPTIONS: Array<{ value: AiMemoryStatus; label: string; dotColor: string }> = [
  { value: "confirmed", label: "تاییدشده", dotColor: "#10b981" },
  { value: "hypothesis", label: "حدس AI", dotColor: "#f59e0b" },
];

interface EditorialSelectOption<T extends string> {
  value: T;
  label: string;
  dotColor?: string;
}

interface EditorialSelectProps<T extends string> {
  value: T;
  options: Array<EditorialSelectOption<T>>;
  onChange: (value: T) => void;
  ariaLabel: string;
  isDark: boolean;
  fg: string;
  fgMuted: string;
  cardBorder: string;
  disabled?: boolean;
}

function EditorialSelect<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  isDark,
  fg,
  fgMuted,
  cardBorder,
  disabled = false,
}: EditorialSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const selectedOption = options.find((opt) => opt.value === value) || options[0];

  return (
    <div ref={containerRef} className={`relative ${open ? "z-40" : ""}`}>
      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="w-full inline-flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2 text-xs font-medium outline-none transition-all duration-150 focus-visible:ring-2 focus-visible:ring-indigo-500/45 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        style={{
          backgroundColor: isDark ? "#17171b" : "#ffffff",
          borderColor: open ? "rgba(99, 102, 241, 0.55)" : cardBorder,
          boxShadow: open ? "0 0 0 3px rgba(99, 102, 241, 0.12)" : "none",
          color: fg,
        }}
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          {selectedOption?.dotColor && (
            <span
              className="h-2 w-2 rounded-full shrink-0"
              style={{ backgroundColor: selectedOption.dotColor }}
            />
          )}
          <span className="truncate">{selectedOption?.label ?? ""}</span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
            open ? "rotate-180 text-indigo-400" : ""
          }`}
          style={open ? undefined : { color: fgMuted }}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={ariaLabel}
          className="absolute right-0 top-[calc(100%+0.375rem)] z-50 w-full min-w-[11rem] rounded-xl border p-1.5 max-h-60 overflow-y-auto space-y-0.5"
          style={{
            backgroundColor: isDark ? "#131317" : "#ffffff",
            borderColor: isDark ? "rgba(255,255,255,0.12)" : "rgba(15,23,42,0.12)",
            boxShadow: isDark
              ? "0 14px 34px -8px rgba(0, 0, 0, 0.78), 0 0 0 1px rgba(255,255,255,0.03)"
              : "0 12px 30px -8px rgba(15, 23, 42, 0.16)",
          }}
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-right text-xs transition-colors duration-150 cursor-pointer ${
                  isSelected
                    ? isDark
                      ? "bg-indigo-500/15 text-indigo-300 font-semibold"
                      : "bg-indigo-50 text-indigo-700 font-semibold"
                    : isDark
                      ? "hover:bg-white/[0.06]"
                      : "hover:bg-slate-100"
                }`}
                style={isSelected ? undefined : { color: fg }}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  {opt.dotColor && (
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: opt.dotColor }}
                    />
                  )}
                  <span className="truncate">{opt.label}</span>
                </span>
                <span className="flex h-4 w-4 items-center justify-center shrink-0">
                  {isSelected && <Check className="h-3.5 w-3.5 text-indigo-400" />}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function formatDateMoveLabel(isoDate: string): string {
  if (!isoDate) return "بدون تاریخ";
  return `${toShamsiShort(isoDate)} (${isoDate})`;
}

function getMemoryDiffBadge(
  op: AiMemoryUpdateOp,
  oldConfidence?: number
): { label: string; className: string } {
  if (op.op === "remove") {
    return {
      label: "✕ حذف",
      className: "bg-rose-500/15 text-rose-400 border-rose-500/30",
    };
  }
  if (op.op === "merge") {
    return {
      label: "ادغام",
      className: "bg-indigo-500/15 text-indigo-400 border-indigo-500/30",
    };
  }
  if (op.op === "add") {
    if (op.status === "confirmed") {
      return {
        label: "+ تاییدشده جدید",
        className: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
      };
    }
    return {
      label: "+ حدس جدید",
      className: "bg-amber-500/15 text-amber-400 border-amber-500/30",
    };
  }
  if (op.status === "confirmed" && (oldConfidence === undefined || op.confidence >= oldConfidence)) {
    return {
      label: "✓ تاییدشده",
      className: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
    };
  }
  if (oldConfidence !== undefined && op.confidence > oldConfidence) {
    return {
      label: "↑ افزایش اطمینان",
      className: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
    };
  }
  if (oldConfidence !== undefined && op.confidence < oldConfidence) {
    return {
      label: "↓ کاهش اطمینان",
      className: "bg-amber-500/15 text-amber-400 border-amber-500/30",
    };
  }
  return {
    label: "ویرایش",
    className: "bg-indigo-500/15 text-indigo-400 border-indigo-500/30",
  };
}

export default function AiChatView() {
  const { isDark, fg, fgMuted, cardBg, cardBorder, inputBg } = useThemeStyles();

  const surfaceBg = isDark ? "#111114" : cardBg;
  const subSurfaceBg = isDark ? "rgba(255,255,255,0.025)" : "rgba(15,23,42,0.025)";

  // --- Section 1: Briefing state ---
  const [notes, setNotes] = useState<Note[]>(() => NoteStore.list());
  const [selectedNoteIds, setSelectedNoteIds] = useState<string[]>(() =>
    NoteStore.list()
      .filter((n) => n.is_pinned)
      .map((n) => n.id)
  );
  const [strictMode, setStrictMode] = useState<boolean>(() => {
    if (typeof localStorage === "undefined") return false;
    return localStorage.getItem(AI_STRICT_MODE_KEY) === "true";
  });
  const [showBriefingPreview, setShowBriefingPreview] = useState(false);
  const [briefingCopied, setBriefingCopied] = useState(false);
  const [briefingTick, setBriefingTick] = useState(0);

  // --- Section 1B: Monthly archive state ---
  const [selectedArchiveKey, setSelectedArchiveKey] = useState<string>("");
  const [archiveMenuOpen, setArchiveMenuOpen] = useState(false);
  const archiveMenuRef = useRef<HTMLDivElement | null>(null);
  const [archiveCopied, setArchiveCopied] = useState(false);
  const [lastArchivedMonth, setLastArchivedMonth] = useState<string>(() => {
    if (typeof localStorage === "undefined") return "";
    return localStorage.getItem(AI_LAST_ARCHIVED_MONTH_KEY) || "";
  });

  useEffect(() => {
    if (!archiveMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (archiveMenuRef.current && !archiveMenuRef.current.contains(event.target as Node)) {
        setArchiveMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setArchiveMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [archiveMenuOpen]);

  // --- Section 2: Patch parser & preview state ---
  const [rawPatchText, setRawPatchText] = useState("");
  const [parsedResult, setParsedResult] = useState<ParsedExternalPatchResult | null>(null);
  const [selection, setSelection] = useState<Required<ExternalAiPatchSelection>>({
    editTasks: true,
    rescheduleOverdue: true,
    bulkReschedule: true,
    planner: true,
    formatNotes: true,
    memoryUpdates: true,
  });
  const [applyingPatch, setApplyingPatch] = useState(false);
  const [applyFeedback, setApplyFeedback] = useState<ApplyExternalAiPatchResult | null>(null);

  // --- Section 3: Long-term 100-line memory state ---
  const [memoryItems, setMemoryItems] = useState<AiMemoryItem[]>(() => getCachedAiMemory());
  const [loadingMemory, setLoadingMemory] = useState(false);
  const [savingMemory, setSavingMemory] = useState(false);
  const [memoryCopied, setMemoryCopied] = useState(false);

  const [isAddingMemory, setIsAddingMemory] = useState(false);
  const [newMemText, setNewMemText] = useState("");
  const [newMemCategory, setNewMemCategory] = useState<AiMemoryCategory>("insight");
  const [newMemConfidence, setNewMemConfidence] = useState(8);
  const [newMemStatus, setNewMemStatus] = useState<AiMemoryStatus>("confirmed");
  const [newMemSensitive, setNewMemSensitive] = useState(false);

  const [editingMemId, setEditingMemId] = useState<string | null>(null);
  const [editMemText, setEditMemText] = useState("");
  const [editMemCategory, setEditMemCategory] = useState<AiMemoryCategory>("insight");
  const [editMemConfidence, setEditMemConfidence] = useState(5);
  const [editMemStatus, setEditMemStatus] = useState<AiMemoryStatus>("hypothesis");
  const [editMemSensitive, setEditMemSensitive] = useState(false);

  const refreshData = useCallback(() => {
    const latestNotes = NoteStore.list();
    setNotes(latestNotes);
    setSelectedNoteIds((prev) => {
      const existing = new Set(latestNotes.map((n) => n.id));
      return prev.filter((id) => existing.has(id));
    });
    setBriefingTick((t) => t + 1);
  }, []);

  const loadMemory = useCallback(async () => {
    setLoadingMemory(true);
    try {
      const items = await fetchAiMemory();
      setMemoryItems(items);
    } finally {
      setLoadingMemory(false);
    }
  }, []);

  useEffect(() => {
    void loadMemory();
  }, [loadMemory]);

  useEffect(() => {
    const onMemoryUpdated = (e: Event) => {
      const detail = (e as CustomEvent<AiMemoryItem[]>).detail;
      if (Array.isArray(detail)) {
        setMemoryItems(detail);
      } else {
        setMemoryItems(getCachedAiMemory());
      }
      setBriefingTick((t) => t + 1);
    };
    const onDataChanged = () => refreshData();

    window.addEventListener(AI_MEMORY_UPDATED_EVENT, onMemoryUpdated);
    window.addEventListener("focusflow-data-changed", onDataChanged);
    window.addEventListener("focusflow-db-synced", onDataChanged);
    window.addEventListener("tasks-updated", onDataChanged);
    return () => {
      window.removeEventListener(AI_MEMORY_UPDATED_EVENT, onMemoryUpdated);
      window.removeEventListener("focusflow-data-changed", onDataChanged);
      window.removeEventListener("focusflow-db-synced", onDataChanged);
      window.removeEventListener("tasks-updated", onDataChanged);
    };
  }, [refreshData]);

  const handleToggleStrictMode = () => {
    setStrictMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(AI_STRICT_MODE_KEY, String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const toggleNoteSelection = (noteId: string) => {
    setSelectedNoteIds((prev) =>
      prev.includes(noteId) ? prev.filter((id) => id !== noteId) : [...prev, noteId]
    );
  };

  const selectPinnedNotes = () => {
    setSelectedNoteIds(notes.filter((n) => n.is_pinned).map((n) => n.id));
  };

  const selectAllNotes = () => {
    setSelectedNoteIds(notes.map((n) => n.id));
  };

  const clearSelectedNotes = () => {
    setSelectedNoteIds([]);
  };

  const briefingText = useMemo(() => {
    void briefingTick;
    void memoryItems;
    void notes;
    return buildExternalAiBriefing({
      selectedNoteIds,
      strictMode,
    });
  }, [selectedNoteIds, strictMode, briefingTick, memoryItems, notes]);

  const briefingSizeKb = useMemo(() => {
    const bytes = new Blob([briefingText]).size;
    return Math.max(1, Math.round((bytes / 1024) * 10) / 10);
  }, [briefingText]);

  const handleCopyBriefing = async () => {
    const ok = await copyTextSafely(briefingText);
    if (ok) {
      setBriefingCopied(true);
      setTimeout(() => setBriefingCopied(false), 2500);
    }
  };

  const handleDownloadBriefing = () => {
    const blob = new Blob([briefingText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `focusflow-ai-briefing-${getGregorianToday()}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // --- Section 1B: Monthly archive memos & handlers ---
  const archiveMonths = useMemo(() => {
    void briefingTick;
    return listAvailableArchiveMonths();
  }, [briefingTick]);

  const { prevMonthKey, curMonthKey } = useMemo(() => {
    void briefingTick;
    const [curJy, curJm] = getTodayJalali();
    const prevJy = curJm === 1 ? curJy - 1 : curJy;
    const prevJm = curJm === 1 ? 12 : curJm - 1;
    return {
      prevMonthKey: `${prevJy}-${String(prevJm).padStart(2, "0")}`,
      curMonthKey: `${curJy}-${String(curJm).padStart(2, "0")}`,
    };
  }, [briefingTick]);

  useEffect(() => {
    if (archiveMonths.length === 0) {
      if (selectedArchiveKey) setSelectedArchiveKey("");
      return;
    }
    if (selectedArchiveKey && archiveMonths.some((m) => m.key === selectedArchiveKey)) {
      return;
    }
    const preferred =
      archiveMonths.find((m) => m.key === prevMonthKey) ||
      archiveMonths.find((m) => m.key === curMonthKey) ||
      archiveMonths[0];
    setSelectedArchiveKey(preferred.key);
  }, [archiveMonths, prevMonthKey, curMonthKey, selectedArchiveKey]);

  const selectedArchiveOption = useMemo(
    () => archiveMonths.find((m) => m.key === selectedArchiveKey) || null,
    [archiveMonths, selectedArchiveKey]
  );

  const monthlyArchiveText = useMemo(() => {
    void briefingTick;
    if (!selectedArchiveOption) return "";
    return buildMonthlyAiArchive(selectedArchiveOption.jy, selectedArchiveOption.jm);
  }, [selectedArchiveOption, briefingTick]);

  const archiveSizeKb = useMemo(() => {
    if (!monthlyArchiveText) return 0;
    const bytes = new Blob([monthlyArchiveText]).size;
    return Math.max(0.1, Math.round((bytes / 1024) * 10) / 10);
  }, [monthlyArchiveText]);

  const prevMonthNeedsArchive = useMemo(
    () =>
      archiveMonths.some((m) => m.key === prevMonthKey) &&
      lastArchivedMonth !== prevMonthKey,
    [archiveMonths, prevMonthKey, lastArchivedMonth]
  );

  const lastArchivedMonthLabel = useMemo(() => {
    if (!lastArchivedMonth) return "";
    const found = archiveMonths.find((m) => m.key === lastArchivedMonth);
    if (found) return found.label;
    const [yStr, mStr] = lastArchivedMonth.split("-");
    const jy = Number(yStr);
    const jm = Number(mStr);
    if (jy && jm >= 1 && jm <= 12) {
      return `${MONTH_NAMES[jm - 1]} ${toPersianDigits(jy)}`;
    }
    return lastArchivedMonth;
  }, [lastArchivedMonth, archiveMonths]);

  const markMonthArchived = (monthKey: string) => {
    setLastArchivedMonth(monthKey);
    try {
      localStorage.setItem(AI_LAST_ARCHIVED_MONTH_KEY, monthKey);
    } catch {
      // ignore storage errors
    }
  };

  const handleCopyMonthlyArchive = async () => {
    if (!monthlyArchiveText || !selectedArchiveOption) return;
    const ok = await copyTextSafely(monthlyArchiveText);
    if (ok) {
      markMonthArchived(selectedArchiveOption.key);
      setArchiveCopied(true);
      setTimeout(() => setArchiveCopied(false), 2500);
    }
  };

  const handleDownloadMonthlyArchive = () => {
    if (!monthlyArchiveText || !selectedArchiveOption) return;
    const blob = new Blob([monthlyArchiveText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `focusflow-archive-${selectedArchiveOption.key}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    markMonthArchived(selectedArchiveOption.key);
  };

  // --- Section 2 handlers ---
  const handleParsePatch = () => {
    setApplyFeedback(null);
    const res = parseExternalAiPatch(rawPatchText);
    setParsedResult(res);
    if (res.ok) {
      setSelection({
        editTasks: res.preview.editTasks.some((x) => x.valid),
        rescheduleOverdue: res.preview.rescheduleOverdue.some((x) => x.valid),
        bulkReschedule: res.preview.bulkReschedules.some((x) => x.valid),
        planner: res.preview.plannerDays.some((x) => x.valid),
        formatNotes: res.preview.formatNotes.some((x) => x.valid),
        memoryUpdates: res.preview.memoryUpdates.some((x) => x.valid),
      });
    }
  };

  const handleCancelPatch = () => {
    setParsedResult(null);
    setRawPatchText("");
    setApplyFeedback(null);
  };

  const hasAnySelectedPatchSection = useMemo(() => {
    if (!parsedResult?.ok) return false;
    const p = parsedResult.preview;
    return (
      (selection.editTasks && p.editTasks.some((x) => x.valid)) ||
      (selection.rescheduleOverdue && p.rescheduleOverdue.some((x) => x.valid)) ||
      (selection.bulkReschedule && p.bulkReschedules.some((x) => x.valid)) ||
      (selection.planner && p.plannerDays.some((x) => x.valid)) ||
      (selection.formatNotes && p.formatNotes.some((x) => x.valid)) ||
      (selection.memoryUpdates && p.memoryUpdates.some((x) => x.valid))
    );
  }, [parsedResult, selection]);

  const handleApplyPatch = async () => {
    if (!parsedResult?.ok || !parsedResult.patch || applyingPatch || !hasAnySelectedPatchSection) {
      return;
    }
    setApplyingPatch(true);
    try {
      const result = await applyExternalAiPatch(parsedResult.patch, selection);
      setApplyFeedback(result);
      setParsedResult(null);
      setRawPatchText("");
      refreshData();
      setMemoryItems(getCachedAiMemory());
    } finally {
      setApplyingPatch(false);
    }
  };

  // --- Section 3 handlers ---
  const handleCopyMemoryForOtherAi = async () => {
    const formatted = formatMemoryForExternalAi(memoryItems);
    const ok = await copyTextSafely(formatted);
    if (ok) {
      setMemoryCopied(true);
      setTimeout(() => setMemoryCopied(false), 2500);
    }
  };

  const handleAddManualMemory = async () => {
    const text = newMemText.trim();
    if (!text || savingMemory) return;
    setSavingMemory(true);
    try {
      const nextItem: AiMemoryItem = {
        id: `mem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        category: newMemCategory,
        date: todayShamsiShort(),
        text,
        confidence: clampConfidence(newMemConfidence, 8),
        status: newMemStatus,
        ...(newMemSensitive ? { sensitive: true } : {}),
        updatedAt: Date.now(),
      };
      const updated = await saveAiMemory([nextItem, ...memoryItems].slice(0, MAX_AI_MEMORY_ITEMS));
      setMemoryItems(updated);
      setNewMemText("");
      setNewMemSensitive(false);
      setIsAddingMemory(false);
    } finally {
      setSavingMemory(false);
    }
  };

  const handleConfirmMemoryItem = async (id: string) => {
    if (savingMemory) return;
    setSavingMemory(true);
    try {
      const next = memoryItems.map((item) =>
        item.id === id
          ? {
              ...item,
              status: "confirmed" as AiMemoryStatus,
              confidence: 10,
              updatedAt: Date.now(),
            }
          : item
      );
      const updated = await saveAiMemory(next);
      setMemoryItems(updated);
    } finally {
      setSavingMemory(false);
    }
  };

  const startEditMemoryItem = (item: AiMemoryItem) => {
    setEditingMemId(item.id);
    setEditMemText(item.text);
    setEditMemCategory(item.category);
    setEditMemConfidence(item.confidence);
    setEditMemStatus(item.status);
    setEditMemSensitive(Boolean(item.sensitive));
  };

  const handleSaveEditedMemory = async () => {
    if (!editingMemId || !editMemText.trim() || savingMemory) return;
    setSavingMemory(true);
    try {
      const next = memoryItems.map((item) => {
        if (item.id !== editingMemId) return item;
        const nextObj: AiMemoryItem = {
          ...item,
          text: editMemText.trim(),
          category: editMemCategory,
          confidence: clampConfidence(editMemConfidence, item.confidence),
          status: editMemStatus,
          updatedAt: Date.now(),
        };
        if (editMemSensitive) {
          nextObj.sensitive = true;
        } else {
          delete nextObj.sensitive;
        }
        return nextObj;
      });
      const updated = await saveAiMemory(next);
      setMemoryItems(updated);
      setEditingMemId(null);
    } finally {
      setSavingMemory(false);
    }
  };

  const handleDeleteMemoryItem = async (id: string) => {
    if (savingMemory) return;
    setSavingMemory(true);
    try {
      const next = memoryItems.filter((item) => item.id !== id);
      const updated = await saveAiMemory(next);
      setMemoryItems(updated);
      if (editingMemId === id) setEditingMemId(null);
    } finally {
      setSavingMemory(false);
    }
  };

  return (
    <div dir="rtl" className="space-y-5 pb-10">
      <h1 className="sr-only">تحلیل و پچ AI Studio</h1>

      {/* ================================================================= */}
      {/* بخش ۱: خروجی تحلیلی سه‌مقیاسه برای Google AI Studio              */}
      {/* ================================================================= */}
      <section
        className="rounded-2xl border p-4 sm:p-5 space-y-4"
        style={{ backgroundColor: surfaceBg, borderColor: cardBorder }}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-bold flex items-center gap-2" style={{ color: fg }}>
              <FileSpreadsheet className="h-4.5 w-4.5 text-indigo-400 shrink-0" />
              <span>خروجی تحلیلی برای AI Studio</span>
            </h2>
            <p className="text-xs leading-relaxed" style={{ color: fgMuted }}>
              کارنامه رفتاری ۳۰ روز اخیر، تسک‌های باز و معوق، پلنر امروز و فردا، نوت‌های منتخب و حافظه ۱۰۰ خطی را با قرارداد پچ استاندارد تولید می‌کند.
            </p>
          </div>

          <div
            className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-mono tabular-nums shrink-0"
            style={{ backgroundColor: subSurfaceBg, borderColor: cardBorder, color: fgMuted }}
          >
            <span>حجم بریف:</span>
            <span className="font-bold" style={{ color: fg }}>
              ~{toPersianDigits(briefingSizeKb)} کیلوبایت
            </span>
          </div>
        </div>

        {/* Strict advisor mode switch */}
        <div
          className="rounded-xl border p-3 flex flex-wrap items-center justify-between gap-3"
          style={{ backgroundColor: subSurfaceBg, borderColor: cardBorder }}
        >
          <div className="space-y-0.5">
            <div className="text-xs font-bold flex items-center gap-1.5" style={{ color: fg }}>
              <ShieldAlert className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              <span>حالت مشاور سخت‌گیر</span>
            </div>
            <p className="text-[11px]" style={{ color: fgMuted }}>
              در حالت سخت‌گیر، هوش مصنوعی به بهانه‌ها، قول‌های عمل‌نشده و تعویق‌ها بدون تعارف استناد می‌کند.
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={strictMode}
            onClick={handleToggleStrictMode}
            className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
              strictMode
                ? "bg-amber-500/15 border-amber-500/45 text-amber-400"
                : "hover:bg-white/5"
            }`}
            style={strictMode ? undefined : { borderColor: cardBorder, color: fgMuted }}
          >
            <span
              className={`h-2 w-2 rounded-full ${strictMode ? "bg-amber-400" : "bg-zinc-500"}`}
            />
            <span>{strictMode ? "فعال" : "خاموش"}</span>
          </button>
        </div>

        {/* Note selection checklist */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold flex items-center gap-1.5" style={{ color: fg }}>
              <Notebook className="h-3.5 w-3.5 text-indigo-400" />
              <span>
                انتخاب یادداشت‌ها برای ارسال ({toPersianDigits(selectedNoteIds.length)} از{" "}
                {toPersianDigits(notes.length)})
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={selectPinnedNotes}
                className="rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors hover:bg-white/5 cursor-pointer"
                style={{ borderColor: cardBorder, color: fgMuted }}
              >
                فقط پین‌شده‌ها
              </button>
              <button
                type="button"
                onClick={selectAllNotes}
                className="rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors hover:bg-white/5 cursor-pointer"
                style={{ borderColor: cardBorder, color: fgMuted }}
              >
                همه
              </button>
              <button
                type="button"
                onClick={clearSelectedNotes}
                className="rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors hover:bg-white/5 cursor-pointer"
                style={{ borderColor: cardBorder, color: fgMuted }}
              >
                هیچکدام
              </button>
            </div>
          </div>

          {notes.length === 0 ? (
            <div
              className="rounded-xl border px-3 py-2.5 text-xs"
              style={{ backgroundColor: subSurfaceBg, borderColor: cardBorder, color: fgMuted }}
            >
              هنوز یادداشتی ثبت نشده است.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-0.5">
              {notes.map((note) => {
                const checked = selectedNoteIds.includes(note.id);
                const charLen = (note.content || "").length;
                return (
                  <button
                    key={note.id}
                    type="button"
                    onClick={() => toggleNoteSelection(note.id)}
                    className={`rounded-xl border p-2.5 text-right transition-colors cursor-pointer flex items-start gap-2 ${
                      checked ? "bg-indigo-500/10 border-indigo-500/45" : "hover:bg-white/5"
                    }`}
                    style={
                      checked
                        ? undefined
                        : { backgroundColor: subSurfaceBg, borderColor: cardBorder }
                    }
                  >
                    <span
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        checked
                          ? "bg-indigo-600 border-indigo-600 text-white"
                          : "border-zinc-500/50"
                      }`}
                    >
                      {checked && <Check className="h-3 w-3 stroke-[3]" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        {note.is_pinned && (
                          <Pin className="h-3 w-3 text-amber-400 fill-amber-400 shrink-0" />
                        )}
                        <span className="text-xs font-semibold truncate" style={{ color: fg }}>
                          {note.title || "بدون عنوان"}
                        </span>
                      </div>
                      <div
                        className="text-[10px] font-mono tabular-nums mt-0.5"
                        style={{ color: fgMuted }}
                      >
                        {toPersianDigits(charLen)} کاراکتر
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => void handleCopyBriefing()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-bold text-white transition-colors cursor-pointer"
          >
            {briefingCopied ? (
              <Check className="h-3.5 w-3.5" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>{briefingCopied ? "بریف کپی شد" : "کپی کامل بریف"}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadBriefing}
            className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors hover:bg-white/5 cursor-pointer"
            style={{ borderColor: cardBorder, color: fg }}
          >
            <Download className="h-3.5 w-3.5 text-indigo-400" />
            <span>دانلود فایل .txt</span>
          </button>

          <button
            type="button"
            onClick={() => setShowBriefingPreview((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors hover:bg-white/5 cursor-pointer mr-auto"
            style={{ borderColor: cardBorder, color: fgMuted }}
          >
            {showBriefingPreview ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
            <span>{showBriefingPreview ? "بستن پیش‌نمایش متن" : "مشاهده متن بریف"}</span>
          </button>
        </div>

        {showBriefingPreview && (
          <pre
            dir="rtl"
            className="rounded-xl border p-3.5 text-[11px] leading-relaxed whitespace-pre-wrap break-words max-h-72 overflow-y-auto font-sans"
            style={{ backgroundColor: inputBg, borderColor: cardBorder, color: fgMuted }}
          >
            {briefingText}
          </pre>
        )}

        {/* Monthly Archive Subsection */}
        <div
          className="rounded-xl border p-3.5 space-y-2.5"
          style={{ backgroundColor: subSurfaceBg, borderColor: cardBorder }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold flex items-center gap-1.5" style={{ color: fg }}>
              <Archive className="h-3.5 w-3.5 text-indigo-400 shrink-0" />
              <span>آرشیو گزارش ماهانه (برای ارسال دستی همراه بریف)</span>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              {prevMonthNeedsArchive && (
                <span className="px-2 py-0.5 rounded-md border border-amber-500/35 bg-amber-500/10 text-amber-400 font-semibold">
                  ماه قبل آرشیو نشده
                </span>
              )}
              {lastArchivedMonthLabel && (
                <span style={{ color: fgMuted }}>
                  آخرین آرشیو: <span style={{ color: fg }}>{lastArchivedMonthLabel}</span>
                </span>
              )}
            </div>
          </div>

          {archiveMonths.length === 0 ? (
            <p className="text-[11px]" style={{ color: fgMuted }}>
              هنوز داده فعالی برای ساخت آرشیو ماهانه ثبت نشده است.
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <div ref={archiveMenuRef} className="relative">
                <button
                  type="button"
                  aria-label="انتخاب ماه شمسی برای آرشیو"
                  aria-haspopup="listbox"
                  aria-expanded={archiveMenuOpen}
                  onClick={() => setArchiveMenuOpen((prev) => !prev)}
                  className="inline-flex items-center justify-between gap-3 min-w-[13.5rem] rounded-xl border px-3 py-1.5 text-xs font-semibold outline-none transition-all duration-150 focus-visible:ring-2 focus-visible:ring-indigo-500/40 cursor-pointer"
                  style={{
                    backgroundColor: isDark ? "#17171b" : "#ffffff",
                    borderColor: archiveMenuOpen ? "rgba(99, 102, 241, 0.55)" : cardBorder,
                    color: fg,
                  }}
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <Calendar className="h-3.5 w-3.5 text-indigo-400 shrink-0" />
                    <span className="truncate">
                      {selectedArchiveOption ? selectedArchiveOption.label : "انتخاب ماه..."}
                    </span>
                    {selectedArchiveOption && (
                      <span
                        className="text-[11px] font-mono tabular-nums font-normal shrink-0"
                        style={{ color: fgMuted }}
                      >
                        ({toPersianDigits(selectedArchiveOption.activeDays)} روز فعال)
                      </span>
                    )}
                  </span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
                      archiveMenuOpen ? "rotate-180 text-indigo-400" : ""
                    }`}
                    style={archiveMenuOpen ? undefined : { color: fgMuted }}
                  />
                </button>

                {archiveMenuOpen && (
                  <div
                    role="listbox"
                    aria-label="فهرست ماه‌های شمسی برای آرشیو"
                    className="absolute right-0 top-[calc(100%+0.375rem)] z-40 min-w-full w-64 max-w-[calc(100vw-2.5rem)] rounded-xl border p-1.5 max-h-64 overflow-y-auto space-y-0.5"
                    style={{
                      backgroundColor: isDark ? "#131317" : "#ffffff",
                      borderColor: isDark ? "rgba(255,255,255,0.12)" : "rgba(15,23,42,0.12)",
                      boxShadow: isDark
                        ? "0 14px 34px -8px rgba(0, 0, 0, 0.78), 0 0 0 1px rgba(255,255,255,0.03)"
                        : "0 12px 30px -8px rgba(15, 23, 42, 0.16)",
                    }}
                  >
                    {archiveMonths.map((m) => {
                      const isSelected = m.key === selectedArchiveKey;
                      return (
                        <button
                          key={m.key}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onClick={() => {
                            setSelectedArchiveKey(m.key);
                            setArchiveMenuOpen(false);
                          }}
                          className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-right text-xs transition-colors duration-150 cursor-pointer ${
                            isSelected
                              ? isDark
                                ? "bg-indigo-500/15 text-indigo-300 font-semibold"
                                : "bg-indigo-50 text-indigo-700 font-semibold"
                              : isDark
                                ? "hover:bg-white/[0.06]"
                                : "hover:bg-slate-100"
                          }`}
                          style={isSelected ? undefined : { color: fg }}
                        >
                          <span className="truncate">{m.label}</span>
                          <span className="inline-flex items-center gap-2 shrink-0">
                            <span
                              className="text-[11px] font-mono tabular-nums font-normal"
                              style={{ color: isSelected ? undefined : fgMuted }}
                            >
                              {toPersianDigits(m.activeDays)} روز فعال
                            </span>
                            <span className="flex h-4 w-4 items-center justify-center">
                              {isSelected && <Check className="h-3.5 w-3.5 text-indigo-400" />}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {selectedArchiveOption && (
                <span
                  className="text-[11px] font-mono tabular-nums px-2 py-1 rounded-lg border"
                  style={{ borderColor: cardBorder, color: fgMuted }}
                >
                  {toPersianDigits(selectedArchiveOption.activeDays)} روز فعال · ~
                  {toPersianDigits(archiveSizeKb)} کیلوبایت
                </span>
              )}

              <div className="flex flex-wrap items-center gap-2 mr-auto">
                <button
                  type="button"
                  onClick={handleDownloadMonthlyArchive}
                  disabled={!selectedArchiveOption}
                  className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors hover:bg-white/5 cursor-pointer disabled:opacity-40"
                  style={{ borderColor: cardBorder, color: fg }}
                >
                  <Download className="h-3.5 w-3.5 text-indigo-400" />
                  <span>دانلود آرشیو ماه (.txt)</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleCopyMonthlyArchive()}
                  disabled={!selectedArchiveOption}
                  className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors hover:bg-white/5 cursor-pointer disabled:opacity-40"
                  style={{ borderColor: cardBorder, color: fg }}
                >
                  {archiveCopied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-indigo-400" />
                  )}
                  <span>{archiveCopied ? "آرشیو کپی شد" : "کپی آرشیو"}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ================================================================= */}
      {/* بخش ۲: اعمال پچ خروجی AI Studio (با پیش‌نمایش قبل از تایید)     */}
      {/* ================================================================= */}
      <section
        className="rounded-2xl border p-4 sm:p-5 space-y-4"
        style={{ backgroundColor: surfaceBg, borderColor: cardBorder }}
      >
        <div className="space-y-1">
          <h2 className="text-base font-bold flex items-center gap-2" style={{ color: fg }}>
            <FileJson className="h-4.5 w-4.5 text-emerald-400 shrink-0" />
            <span>اعمال پچ خروجی AI Studio (با پیش‌نمایش قبل از تایید)</span>
          </h2>
          <p className="text-xs leading-relaxed" style={{ color: fgMuted }}>
            خروجی JSON دریافتی از Google AI Studio را اینجا پیست کنید تا جزئیات تغییرات تسک‌ها، پلنر، یادداشت‌ها و حافظه قبل از اعمال نمایش داده شود.
          </p>
        </div>

        {applyFeedback && (
          <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs space-y-1">
            <div className="font-bold text-emerald-400 flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>پچ با موفقیت روی برنامه اعمال شد</span>
            </div>
            <div className="text-emerald-300/90 flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
              <span>ویرایش تسک: {toPersianDigits(applyFeedback.tasksEdited)}</span>
              <span>انتقال تسک: {toPersianDigits(applyFeedback.tasksRescheduled)}</span>
              <span>پارت‌های پلنر: {toPersianDigits(applyFeedback.plannerSlotsUpdated)}</span>
              <span>یادداشت‌ها: {toPersianDigits(applyFeedback.notesFormatted)}</span>
              <span>تغییرات حافظه: {toPersianDigits(applyFeedback.memoryChangesCount)}</span>
            </div>
            {applyFeedback.warnings.length > 0 && (
              <ul className="text-amber-300 text-[11px] list-disc pr-4 pt-1 space-y-0.5">
                {applyFeedback.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        <textarea
          dir="ltr"
          value={rawPatchText}
          onChange={(e) => {
            setRawPatchText(e.target.value);
            if (applyFeedback) setApplyFeedback(null);
          }}
          placeholder={`{\n  "format": "focusflow_patch_v1",\n  "summary": "...",\n  "edit_tasks": [],\n  "update_planner": []\n}`}
          rows={6}
          className="w-full rounded-xl border p-3 text-xs font-mono leading-relaxed outline-none focus:ring-2 focus:ring-indigo-500/50 resize-y"
          style={{ backgroundColor: inputBg, borderColor: cardBorder, color: fg }}
        />

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleParsePatch}
            disabled={!rawPatchText.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-bold text-white transition-colors disabled:opacity-40 cursor-pointer"
          >
            <ListChecks className="h-3.5 w-3.5" />
            <span>بررسی و نمایش پیش‌نمایش</span>
          </button>

          {(rawPatchText.trim() || parsedResult) && (
            <button
              type="button"
              onClick={handleCancelPatch}
              className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors hover:bg-white/5 cursor-pointer"
              style={{ borderColor: cardBorder, color: fgMuted }}
            >
              <X className="h-3.5 w-3.5" />
              <span>پاک کردن</span>
            </button>
          )}
        </div>

        {parsedResult && !parsedResult.ok && (
          <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-400 flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{parsedResult.error}</span>
          </div>
        )}

        {parsedResult?.ok && parsedResult.warnings.length > 0 && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-300 space-y-1">
            <div className="font-bold flex items-center gap-1.5">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>هشدارهای اعتبارسنجی</span>
            </div>
            <ul className="list-disc pr-4 space-y-0.5 text-[11px]">
              {parsedResult.warnings.map((w, idx) => (
                <li key={idx}>{w}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Rich Visual Preview */}
        {parsedResult?.ok && parsedResult.patch && (
          <div className="space-y-4 pt-2 border-t" style={{ borderColor: cardBorder }}>
            {parsedResult.patch.summary && (
              <div
                className="rounded-xl border p-3 text-xs leading-relaxed"
                style={{ backgroundColor: subSurfaceBg, borderColor: cardBorder, color: fg }}
              >
                <span className="font-bold text-indigo-400">خلاصه پچ: </span>
                <span>{parsedResult.patch.summary}</span>
              </div>
            )}

            {/* 2A. edit_tasks */}
            {parsedResult.preview.editTasks.length > 0 && (
              <div
                className="rounded-xl border p-3.5 space-y-3"
                style={{ backgroundColor: subSurfaceBg, borderColor: cardBorder }}
              >
                <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
                  <span className="flex items-center gap-2 text-xs font-bold" style={{ color: fg }}>
                    <input
                      type="checkbox"
                      checked={selection.editTasks}
                      onChange={(e) =>
                        setSelection((s) => ({ ...s, editTasks: e.target.checked }))
                      }
                      className="accent-indigo-600 h-4 w-4 rounded cursor-pointer"
                    />
                    <span>
                      ویرایش تسک‌ها ({toPersianDigits(parsedResult.preview.editTasks.length)} مورد)
                    </span>
                  </span>
                </label>

                <div className="space-y-2">
                  {parsedResult.preview.editTasks.map((entry, idx) => {
                    const pri = entry.item.priority || entry.existingPriority || "medium";
                    const priMeta = PRIORITY_META[pri];
                    const tags = entry.existingTags || [];
                    const oldDate = entry.existingDate || "";
                    const newDate = entry.item.scheduled_date;
                    return (
                      <div
                        key={`${entry.item.taskId}-${idx}`}
                        className="rounded-xl border p-3 space-y-2"
                        style={{
                          backgroundColor: surfaceBg,
                          borderColor: entry.valid ? cardBorder : "rgba(244, 63, 94, 0.4)",
                        }}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: priMeta.color }}
                            />
                            <span className="text-xs font-bold" style={{ color: fg }}>
                              {entry.item.title || entry.existingTitle || entry.previewLabel}
                            </span>
                            {entry.item.title &&
                              entry.existingTitle &&
                              entry.item.title !== entry.existingTitle && (
                                <span className="text-[11px] line-through opacity-55" style={{ color: fgMuted }}>
                                  ({entry.existingTitle})
                                </span>
                              )}
                          </div>

                          <span
                            className="px-2 py-0.5 rounded-md border text-[10px] font-bold shrink-0"
                            style={{
                              color: priMeta.color,
                              backgroundColor: priMeta.bg,
                              borderColor: priMeta.border,
                            }}
                          >
                            {priMeta.label}
                          </span>
                        </div>

                        {!entry.valid && entry.warning && (
                          <div className="text-[11px] text-rose-400">{entry.warning}</div>
                        )}

                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          {newDate && (
                            <span
                              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border font-mono tabular-nums"
                              style={{ borderColor: cardBorder, color: fg }}
                            >
                              <Calendar className="h-3 w-3 text-indigo-400" />
                              <span style={{ color: fgMuted }}>{formatDateMoveLabel(oldDate)}</span>
                              <ArrowLeft className="h-3 w-3 text-indigo-400" />
                              <span className="font-bold text-indigo-400">
                                {formatDateMoveLabel(newDate)}
                              </span>
                            </span>
                          )}

                          {tags.map((tg) => (
                            <span
                              key={tg}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px]"
                              style={{ borderColor: cardBorder, color: fgMuted }}
                            >
                              <Tag className="h-2.5 w-2.5" />
                              <span>#{tg}</span>
                            </span>
                          ))}
                        </div>

                        {entry.parsedSubtasks && entry.parsedSubtasks.length > 0 && (
                          <div
                            className="rounded-lg border p-2 space-y-1 text-[11px]"
                            style={{ backgroundColor: subSurfaceBg, borderColor: cardBorder }}
                          >
                            <div className="font-semibold text-[10px]" style={{ color: fgMuted }}>
                              سابتسک‌ها ({toPersianDigits(entry.parsedSubtasks.length)}):
                            </div>
                            {entry.parsedSubtasks.map((st, sIdx) => (
                              <div key={sIdx} className="flex items-center gap-1.5">
                                <span style={{ color: st.isChecked ? "#10b981" : fgMuted }}>
                                  {st.isChecked ? "☑" : "☐"}
                                </span>
                                <span
                                  className={st.isChecked ? "line-through opacity-60" : ""}
                                  style={{ color: fg }}
                                >
                                  {st.text}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 2B. reschedule_overdue */}
            {parsedResult.preview.rescheduleOverdue.length > 0 && (
              <div
                className="rounded-xl border p-3.5 space-y-3"
                style={{ backgroundColor: subSurfaceBg, borderColor: cardBorder }}
              >
                <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
                  <span className="flex items-center gap-2 text-xs font-bold" style={{ color: fg }}>
                    <input
                      type="checkbox"
                      checked={selection.rescheduleOverdue}
                      onChange={(e) =>
                        setSelection((s) => ({ ...s, rescheduleOverdue: e.target.checked }))
                      }
                      className="accent-indigo-600 h-4 w-4 rounded cursor-pointer"
                    />
                    <span>
                      انتقال تسک‌های معوق ({toPersianDigits(parsedResult.preview.rescheduleOverdue.length)} قانون)
                    </span>
                  </span>
                </label>

                <div className="space-y-2.5">
                  {parsedResult.preview.rescheduleOverdue.map((ruleEntry, rIdx) => (
                    <div key={rIdx} className="space-y-1.5">
                      <div className="text-xs font-semibold flex items-center justify-between gap-2">
                        <span style={{ color: fg }}>{ruleEntry.previewLabel}</span>
                        {ruleEntry.previewDetail && (
                          <span className="text-[11px] font-mono tabular-nums" style={{ color: fgMuted }}>
                            {ruleEntry.previewDetail}
                          </span>
                        )}
                      </div>
                      {ruleEntry.warning && (
                        <div className="text-[11px] text-amber-400">{ruleEntry.warning}</div>
                      )}
                      {ruleEntry.assignments.length > 0 && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          {ruleEntry.assignments.map((assign) => {
                            const priMeta = PRIORITY_META[assign.priority];
                            return (
                              <div
                                key={assign.taskId}
                                className="rounded-xl border p-2.5 space-y-1.5"
                                style={{ backgroundColor: surfaceBg, borderColor: cardBorder }}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span
                                      className="h-2 w-2 rounded-full shrink-0"
                                      style={{ backgroundColor: priMeta.color }}
                                    />
                                    <span className="text-xs font-semibold truncate" style={{ color: fg }}>
                                      {assign.title}
                                    </span>
                                  </div>
                                  <span
                                    className="text-[10px] font-bold px-1.5 py-0.5 rounded border shrink-0"
                                    style={{
                                      color: priMeta.color,
                                      backgroundColor: priMeta.bg,
                                      borderColor: priMeta.border,
                                    }}
                                  >
                                    {priMeta.label}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono tabular-nums">
                                  <span style={{ color: fgMuted }}>
                                    {formatDateMoveLabel(assign.oldDate)}
                                  </span>
                                  <ArrowLeft className="h-3 w-3 text-indigo-400" />
                                  <span className="font-bold text-indigo-400">
                                    {formatDateMoveLabel(assign.newDate)}
                                  </span>
                                </div>
                                {assign.tags.length > 0 && (
                                  <div className="flex flex-wrap gap-1">
                                    {assign.tags.map((tg) => (
                                      <span
                                        key={tg}
                                        className="px-1.5 py-0.5 rounded border text-[10px]"
                                        style={{ borderColor: cardBorder, color: fgMuted }}
                                      >
                                        #{tg}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 2C. bulk_reschedule_by_tags */}
            {parsedResult.preview.bulkReschedules.length > 0 && (
              <div
                className="rounded-xl border p-3.5 space-y-3"
                style={{ backgroundColor: subSurfaceBg, borderColor: cardBorder }}
              >
                <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
                  <span className="flex items-center gap-2 text-xs font-bold" style={{ color: fg }}>
                    <input
                      type="checkbox"
                      checked={selection.bulkReschedule}
                      onChange={(e) =>
                        setSelection((s) => ({ ...s, bulkReschedule: e.target.checked }))
                      }
                      className="accent-indigo-600 h-4 w-4 rounded cursor-pointer"
                    />
                    <span>
                      انتقال گروهی با هشتگ ({toPersianDigits(parsedResult.preview.bulkReschedules.length)} قانون)
                    </span>
                  </span>
                </label>

                <div className="space-y-2.5">
                  {parsedResult.preview.bulkReschedules.map((ruleEntry, rIdx) => (
                    <div key={rIdx} className="space-y-1.5">
                      <div className="text-xs font-semibold flex items-center justify-between gap-2">
                        <span style={{ color: fg }}>{ruleEntry.previewLabel}</span>
                        {ruleEntry.previewDetail && (
                          <span className="text-[11px] font-mono tabular-nums" style={{ color: fgMuted }}>
                            {ruleEntry.previewDetail}
                          </span>
                        )}
                      </div>
                      {ruleEntry.warning && (
                        <div className="text-[11px] text-amber-400">{ruleEntry.warning}</div>
                      )}
                      {ruleEntry.assignments.length > 0 && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          {ruleEntry.assignments.map((assign) => {
                            const priMeta = PRIORITY_META[assign.priority];
                            return (
                              <div
                                key={assign.taskId}
                                className="rounded-xl border p-2.5 space-y-1.5"
                                style={{ backgroundColor: surfaceBg, borderColor: cardBorder }}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span
                                      className="h-2 w-2 rounded-full shrink-0"
                                      style={{ backgroundColor: priMeta.color }}
                                    />
                                    <span className="text-xs font-semibold truncate" style={{ color: fg }}>
                                      {assign.title}
                                    </span>
                                  </div>
                                  <span
                                    className="text-[10px] font-bold px-1.5 py-0.5 rounded border shrink-0"
                                    style={{
                                      color: priMeta.color,
                                      backgroundColor: priMeta.bg,
                                      borderColor: priMeta.border,
                                    }}
                                  >
                                    {priMeta.label}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono tabular-nums">
                                  <span style={{ color: fgMuted }}>
                                    {formatDateMoveLabel(assign.oldDate)}
                                  </span>
                                  <ArrowLeft className="h-3 w-3 text-indigo-400" />
                                  <span className="font-bold text-indigo-400">
                                    {formatDateMoveLabel(assign.newDate)}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 2D. update_planner */}
            {parsedResult.preview.plannerDays.length > 0 && (
              <div
                className="rounded-xl border p-3.5 space-y-3"
                style={{ backgroundColor: subSurfaceBg, borderColor: cardBorder }}
              >
                <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
                  <span className="flex items-center gap-2 text-xs font-bold" style={{ color: fg }}>
                    <input
                      type="checkbox"
                      checked={selection.planner}
                      onChange={(e) =>
                        setSelection((s) => ({ ...s, planner: e.target.checked }))
                      }
                      className="accent-indigo-600 h-4 w-4 rounded cursor-pointer"
                    />
                    <span>
                      به‌روزرسانی پلنر روزانه ({toPersianDigits(parsedResult.preview.plannerDays.length)} روز)
                    </span>
                  </span>
                </label>

                <div className="space-y-3">
                  {parsedResult.preview.plannerDays.map((dayEntry, dIdx) => (
                    <div
                      key={`${dayEntry.item.date}-${dIdx}`}
                      className="rounded-xl border overflow-hidden"
                      style={{ backgroundColor: surfaceBg, borderColor: cardBorder }}
                    >
                      <div
                        className="px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2 text-xs"
                        style={{ borderColor: cardBorder, backgroundColor: subSurfaceBg }}
                      >
                        <span className="font-bold font-mono tabular-nums" style={{ color: fg }}>
                          {dayEntry.shamsiDate} ({dayEntry.item.date})
                        </span>
                        <span className="text-[11px]" style={{ color: fgMuted }}>
                          {toPersianDigits(dayEntry.validSlotCount)} پارت زمانی
                          {dayEntry.existingSlotIds.length > 0
                            ? ` (${toPersianDigits(dayEntry.existingSlotIds.length)} سطر موجود)`
                            : ""}
                        </span>
                      </div>

                      {!dayEntry.valid && dayEntry.warning ? (
                        <div className="p-3 text-xs text-rose-400">{dayEntry.warning}</div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-right border-collapse text-xs">
                            <thead>
                              <tr
                                className="border-b text-[11px] font-semibold"
                                style={{ borderColor: cardBorder, color: fgMuted }}
                              >
                                <th className="py-2 px-2.5 w-28">بازه زمانی</th>
                                <th className="py-2 px-2.5 w-24">برنامه · اصلی</th>
                                <th className="py-2 px-2.5 w-24">برنامه · استراحت</th>
                                <th className="py-2 px-2.5">موضوع و فعالیت</th>
                              </tr>
                            </thead>
                            <tbody>
                              {dayEntry.item.slots.map((slot, sIdx) => (
                                <tr
                                  key={`${slot.entryId || sIdx}`}
                                  className="border-b last:border-b-0"
                                  style={{ borderColor: cardBorder }}
                                >
                                  <td
                                    dir="ltr"
                                    className="py-2 px-2.5 font-mono tabular-nums text-[11px] text-right"
                                    style={{ color: fg }}
                                  >
                                    {slot.time_slot}
                                  </td>
                                  <td
                                    className="py-2 px-2.5 font-mono tabular-nums text-[11px]"
                                    style={{ color: fg }}
                                  >
                                    {slot.plan_main ? `${toPersianDigits(slot.plan_main)} د` : "—"}
                                  </td>
                                  <td
                                    className="py-2 px-2.5 font-mono tabular-nums text-[11px]"
                                    style={{ color: fgMuted }}
                                  >
                                    {slot.plan_rest ? `${toPersianDigits(slot.plan_rest)} د` : "—"}
                                  </td>
                                  <td className="py-2 px-2.5" style={{ color: fg }}>
                                    {slot.subject || "—"}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 2E. format_notes */}
            {parsedResult.preview.formatNotes.length > 0 && (
              <div
                className="rounded-xl border p-3.5 space-y-3"
                style={{ backgroundColor: subSurfaceBg, borderColor: cardBorder }}
              >
                <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
                  <span className="flex items-center gap-2 text-xs font-bold" style={{ color: fg }}>
                    <input
                      type="checkbox"
                      checked={selection.formatNotes}
                      onChange={(e) =>
                        setSelection((s) => ({ ...s, formatNotes: e.target.checked }))
                      }
                      className="accent-indigo-600 h-4 w-4 rounded cursor-pointer"
                    />
                    <span>
                      مرتب‌سازی یادداشت‌ها ({toPersianDigits(parsedResult.preview.formatNotes.length)} نوت)
                    </span>
                  </span>
                </label>

                <div className="space-y-2.5">
                  {parsedResult.preview.formatNotes.map((noteEntry, nIdx) => (
                    <div
                      key={`${noteEntry.item.noteId}-${nIdx}`}
                      className="rounded-xl border p-3 space-y-2"
                      style={{
                        backgroundColor: surfaceBg,
                        borderColor: noteEntry.valid ? cardBorder : "rgba(244, 63, 94, 0.4)",
                      }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-bold flex items-center gap-1.5" style={{ color: fg }}>
                          <FileText className="h-3.5 w-3.5 text-amber-400" />
                          <span>{noteEntry.previewLabel}</span>
                        </span>
                        {noteEntry.previewDetail && (
                          <span className="text-[11px] font-mono tabular-nums" style={{ color: fgMuted }}>
                            {noteEntry.previewDetail}
                          </span>
                        )}
                      </div>
                      {!noteEntry.valid && noteEntry.warning ? (
                        <div className="text-[11px] text-rose-400">{noteEntry.warning}</div>
                      ) : (
                        <div
                          className="rounded-lg border p-2.5 text-xs leading-relaxed whitespace-pre-wrap max-h-48 overflow-y-auto"
                          style={{ backgroundColor: subSurfaceBg, borderColor: cardBorder, color: fg }}
                        >
                          {noteEntry.item.newContent}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 2F. memory_updates */}
            {parsedResult.preview.memoryUpdates.length > 0 && (
              <div
                className="rounded-xl border p-3.5 space-y-3"
                style={{ backgroundColor: subSurfaceBg, borderColor: cardBorder }}
              >
                <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
                  <span className="flex items-center gap-2 text-xs font-bold" style={{ color: fg }}>
                    <input
                      type="checkbox"
                      checked={selection.memoryUpdates}
                      onChange={(e) =>
                        setSelection((s) => ({ ...s, memoryUpdates: e.target.checked }))
                      }
                      className="accent-indigo-600 h-4 w-4 rounded cursor-pointer"
                    />
                    <span>
                      به‌روزرسانی حافظه مربی ({toPersianDigits(parsedResult.preview.memoryUpdates.length)} تغییر)
                    </span>
                  </span>
                </label>

                <div className="space-y-2">
                  {parsedResult.preview.memoryUpdates.map((memEntry, mIdx) => {
                    const badge = getMemoryDiffBadge(memEntry.item, memEntry.oldConfidence);
                    return (
                      <div
                        key={mIdx}
                        className="rounded-xl border p-2.5 space-y-1.5"
                        style={{
                          backgroundColor: surfaceBg,
                          borderColor: memEntry.valid ? cardBorder : "rgba(244, 63, 94, 0.4)",
                        }}
                      >
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span className={`px-2 py-0.5 rounded-md border font-bold ${badge.className}`}>
                            {badge.label}
                          </span>
                          <span
                            className="px-2 py-0.5 rounded-md border"
                            style={{ borderColor: cardBorder, color: fgMuted }}
                          >
                            {AI_MEMORY_CATEGORY_LABELS[memEntry.item.category]}
                          </span>
                          <span
                            className="px-2 py-0.5 rounded-md border font-mono tabular-nums"
                            style={{ borderColor: cardBorder, color: fg }}
                          >
                            {memEntry.oldConfidence !== undefined &&
                            memEntry.item.op !== "remove" &&
                            memEntry.oldConfidence !== memEntry.item.confidence
                              ? `${toPersianDigits(memEntry.oldConfidence)}/۱۰ ← ${toPersianDigits(memEntry.item.confidence)}/۱۰`
                              : `${toPersianDigits(memEntry.item.confidence)}/۱۰`}
                          </span>
                        </div>

                        {!memEntry.valid && memEntry.warning ? (
                          <div className="text-[11px] text-rose-400">{memEntry.warning}</div>
                        ) : (
                          <>
                            {memEntry.existingText &&
                              (memEntry.item.op === "remove" ||
                                memEntry.existingText !== memEntry.item.text) && (
                                <div className="text-[11px] line-through opacity-55" style={{ color: fgMuted }}>
                                  {memEntry.existingText}
                                </div>
                              )}
                            {memEntry.item.op !== "remove" && (
                              <div className="text-xs leading-relaxed" style={{ color: fg }}>
                                {memEntry.item.text}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Confirm / Cancel */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleApplyPatch()}
                disabled={applyingPatch || !hasAnySelectedPatchSection}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-bold text-white transition-colors disabled:opacity-40 cursor-pointer"
              >
                {applyingPatch ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                <span>
                  {applyingPatch ? "در حال اعمال..." : "تایید و اعمال نهایی روی برنامه"}
                </span>
              </button>

              <button
                type="button"
                onClick={handleCancelPatch}
                disabled={applyingPatch}
                className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors hover:bg-white/5 cursor-pointer"
                style={{ borderColor: cardBorder, color: fgMuted }}
              >
                <X className="h-3.5 w-3.5" />
                <span>لغو</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* ================================================================= */}
      {/* بخش ۳: مدیریت حافظه بلندمدت مربی (X/۱۰۰)                          */}
      {/* ================================================================= */}
      <section
        className="rounded-2xl border p-4 sm:p-5 space-y-4"
        style={{ backgroundColor: surfaceBg, borderColor: cardBorder }}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-bold flex items-center gap-2" style={{ color: fg }}>
              <Sparkles className="h-4.5 w-4.5 text-amber-400 shrink-0" />
              <span>
                مدیریت حافظه بلندمدت مربی ({toPersianDigits(memoryItems.length)}/
                {toPersianDigits(MAX_AI_MEMORY_ITEMS)})
              </span>
            </h2>
            <p className="text-xs leading-relaxed" style={{ color: fgMuted }}>
              الگوهای رفتاری، زمان‌سنجی‌ها، قول‌ها و حدس‌های مربی که بین دستگاه‌ها روی سرور همگام می‌ماند.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleCopyMemoryForOtherAi()}
              className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors hover:bg-white/5 cursor-pointer"
              style={{ borderColor: cardBorder, color: fg }}
            >
              {memoryCopied ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-indigo-400" />
              )}
              <span>{memoryCopied ? "کپی شد" : "کپی متن حافظه برای AI دیگر"}</span>
            </button>

            <button
              type="button"
              onClick={() => void loadMemory()}
              disabled={loadingMemory}
              title="همگام‌سازی مجدد حافظه از سرور"
              aria-label="همگام‌سازی مجدد حافظه از سرور"
              className="inline-flex items-center justify-center rounded-xl border h-8 w-8 transition-colors hover:bg-white/5 cursor-pointer disabled:opacity-50"
              style={{ borderColor: cardBorder, color: fgMuted }}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingMemory ? "animate-spin" : ""}`} />
            </button>

            <button
              type="button"
              onClick={() => setIsAddingMemory((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-3 py-1.5 text-xs font-bold text-white transition-colors cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>افزودن نکته</span>
            </button>
          </div>
        </div>

        {/* Manual Add Form */}
        {isAddingMemory && (
          <div
            className="rounded-xl border p-3.5 space-y-3"
            style={{ backgroundColor: subSurfaceBg, borderColor: cardBorder }}
          >
            <textarea
              value={newMemText}
              onChange={(e) => setNewMemText(e.target.value)}
              placeholder="متن نکته یا الگوی رفتاری (مثلاً: تست ریاضی دوشنبه معمولاً ۷۵ دقیقه طول می‌کشد)"
              rows={2}
              className="w-full rounded-xl border p-2.5 text-xs outline-none focus:ring-2 focus:ring-indigo-500/50 resize-y"
              style={{ backgroundColor: inputBg, borderColor: cardBorder, color: fg }}
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold" style={{ color: fgMuted }}>
                  دسته‌بندی
                </label>
                <EditorialSelect
                  value={newMemCategory}
                  onChange={setNewMemCategory}
                  ariaLabel="انتخاب دسته‌بندی نکته جدید"
                  isDark={isDark}
                  fg={fg}
                  fgMuted={fgMuted}
                  cardBorder={cardBorder}
                  options={CATEGORY_OPTIONS.map((cat) => ({
                    value: cat,
                    label: AI_MEMORY_CATEGORY_LABELS[cat],
                  }))}
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold" style={{ color: fgMuted }}>
                  وضعیت
                </label>
                <EditorialSelect
                  value={newMemStatus}
                  onChange={setNewMemStatus}
                  ariaLabel="انتخاب وضعیت نکته جدید"
                  isDark={isDark}
                  fg={fg}
                  fgMuted={fgMuted}
                  cardBorder={cardBorder}
                  options={STATUS_OPTIONS}
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold" style={{ color: fgMuted }}>
                  اطمینان ({toPersianDigits(newMemConfidence)}/۱۰)
                </label>
                <input
                  type="range"
                  min={1}
                  max={10}
                  value={newMemConfidence}
                  onChange={(e) => setNewMemConfidence(Number(e.target.value))}
                  className="w-full accent-indigo-600 cursor-pointer mt-1.5"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs cursor-pointer" style={{ color: fgMuted }}>
                <input
                  type="checkbox"
                  checked={newMemSensitive}
                  onChange={(e) => setNewMemSensitive(e.target.checked)}
                  className="accent-indigo-600 h-3.5 w-3.5 rounded cursor-pointer"
                />
                <span>نکته حساس (اولویت حفظ در فشرده‌سازی)</span>
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddingMemory(false)}
                  className="rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer hover:bg-white/5"
                  style={{ borderColor: cardBorder, color: fgMuted }}
                >
                  انصراف
                </button>
                <button
                  type="button"
                  onClick={() => void handleAddManualMemory()}
                  disabled={!newMemText.trim() || savingMemory}
                  className="rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer disabled:opacity-40"
                >
                  ذخیره در حافظه
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Memory Items List */}
        {memoryItems.length === 0 ? (
          <div
            className="rounded-xl border p-6 text-center text-xs"
            style={{ backgroundColor: subSurfaceBg, borderColor: cardBorder, color: fgMuted }}
          >
            {loadingMemory
              ? "در حال دریافت حافظه از سرور..."
              : "هنوز نکته‌ای در حافظه بلندمدت ثبت نشده است."}
          </div>
        ) : (
          <div className="space-y-2">
            {memoryItems.map((item) => {
              const isEditing = editingMemId === item.id;
              const isConfirmed = item.status === "confirmed";
              const canQuickConfirm = !(isConfirmed && item.confidence === 10);

              if (isEditing) {
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border p-3 space-y-3"
                    style={{ backgroundColor: subSurfaceBg, borderColor: cardBorder }}
                  >
                    <textarea
                      value={editMemText}
                      onChange={(e) => setEditMemText(e.target.value)}
                      rows={2}
                      className="w-full rounded-xl border p-2.5 text-xs outline-none focus:ring-2 focus:ring-indigo-500/50 resize-y"
                      style={{ backgroundColor: inputBg, borderColor: cardBorder, color: fg }}
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs items-center">
                      <EditorialSelect
                        value={editMemCategory}
                        onChange={setEditMemCategory}
                        ariaLabel="انتخاب دسته‌بندی ویرایش نکته"
                        isDark={isDark}
                        fg={fg}
                        fgMuted={fgMuted}
                        cardBorder={cardBorder}
                        options={CATEGORY_OPTIONS.map((cat) => ({
                          value: cat,
                          label: AI_MEMORY_CATEGORY_LABELS[cat],
                        }))}
                      />

                      <EditorialSelect
                        value={editMemStatus}
                        onChange={setEditMemStatus}
                        ariaLabel="انتخاب وضعیت ویرایش نکته"
                        isDark={isDark}
                        fg={fg}
                        fgMuted={fgMuted}
                        cardBorder={cardBorder}
                        options={STATUS_OPTIONS}
                      />

                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-mono tabular-nums shrink-0" style={{ color: fgMuted }}>
                          {toPersianDigits(editMemConfidence)}/۱۰
                        </span>
                        <input
                          type="range"
                          min={1}
                          max={10}
                          value={editMemConfidence}
                          onChange={(e) => setEditMemConfidence(Number(e.target.value))}
                          className="w-full accent-indigo-600 cursor-pointer"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-2 text-xs cursor-pointer" style={{ color: fgMuted }}>
                        <input
                          type="checkbox"
                          checked={editMemSensitive}
                          onChange={(e) => setEditMemSensitive(e.target.checked)}
                          className="accent-indigo-600 h-3.5 w-3.5 rounded cursor-pointer"
                        />
                        <span>حساس</span>
                      </label>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingMemId(null)}
                          className="rounded-lg border px-3 py-1 text-xs cursor-pointer hover:bg-white/5"
                          style={{ borderColor: cardBorder, color: fgMuted }}
                        >
                          انصراف
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSaveEditedMemory()}
                          disabled={!editMemText.trim() || savingMemory}
                          className="rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3 py-1 text-xs font-bold text-white cursor-pointer disabled:opacity-40"
                        >
                          ذخیره
                        </button>
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={item.id}
                  className="rounded-xl border p-3 space-y-2 transition-colors"
                  style={{ backgroundColor: subSurfaceBg, borderColor: cardBorder }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span
                        className="px-2 py-0.5 rounded-md border font-semibold"
                        style={{ borderColor: cardBorder, color: fg }}
                      >
                        {AI_MEMORY_CATEGORY_LABELS[item.category]}
                      </span>

                      <span
                        className="px-2 py-0.5 rounded-md border font-mono tabular-nums"
                        style={{ borderColor: cardBorder, color: fgMuted }}
                      >
                        {item.date}
                      </span>

                      <span
                        className={`px-2 py-0.5 rounded-md border font-bold ${
                          isConfirmed
                            ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                            : "bg-amber-500/15 text-amber-400 border-amber-500/30"
                        }`}
                      >
                        {isConfirmed ? "تاییدشده ✓" : "حدس AI"}
                      </span>

                      <span
                        className="px-2 py-0.5 rounded-md border font-mono tabular-nums font-bold"
                        style={{ borderColor: cardBorder, color: fg }}
                      >
                        {toPersianDigits(item.confidence)}/۱۰
                      </span>

                      {item.sensitive && (
                        <span className="px-2 py-0.5 rounded-md border border-rose-500/30 bg-rose-500/10 text-rose-400 font-semibold">
                          حساس
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      {canQuickConfirm && (
                        <button
                          type="button"
                          onClick={() => void handleConfirmMemoryItem(item.id)}
                          disabled={savingMemory}
                          title="تایید قطعی (۱۰/۱۰)"
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 px-2 py-1 text-[10px] font-bold text-emerald-400 transition-colors cursor-pointer disabled:opacity-40"
                        >
                          <Check className="h-3 w-3" />
                          <span>۱۰/۱۰</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => startEditMemoryItem(item)}
                        title="ویرایش نکته"
                        aria-label="ویرایش نکته"
                        className="inline-flex items-center justify-center rounded-lg border h-7 w-7 transition-colors hover:bg-white/5 cursor-pointer"
                        style={{ borderColor: cardBorder, color: fgMuted }}
                      >
                        <Edit3 className="h-3 w-3" />
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDeleteMemoryItem(item.id)}
                        disabled={savingMemory}
                        title="حذف نکته"
                        aria-label="حذف نکته"
                        className="inline-flex items-center justify-center rounded-lg border h-7 w-7 transition-colors hover:bg-rose-500/15 hover:text-rose-400 cursor-pointer disabled:opacity-40"
                        style={{ borderColor: cardBorder, color: fgMuted }}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  <p className="text-xs leading-relaxed" style={{ color: fg }}>
                    {item.text}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
