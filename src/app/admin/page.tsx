"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BookOpen,
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  KeyRound,
  Pencil,
  Printer,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { COUNTRIES } from "@/lib/mimu-locations";
import { DORMITORY_OTHER } from "@/lib/dormitories";
import { toPhoneDigits, toWesternDigits } from "@/lib/myanmar-utils";
import ExcelImport from "@/components/ExcelImport";
import AdminAddMember from "@/components/AdminAddMember";
import AdminBackup from "@/components/AdminBackup";
import DuplicateReview from "@/components/DuplicateReview";

interface AdminAlumni {
  id: string;
  userId?: string | null;
  alumniCode: string;
  monkOrLay: string;
  fullName: string;
  formerName?: string | null;
  birthplace: string;
  degreeName?: string | null;
  batchYearDisplay: string;
  batchYearMm?: number | null;
  batchYearApprox?: boolean;
  dormitory: string;
  stayPeriod?: string | null;
  currentRoleOrMonastery: string;
  currentMonastery?: string | null;
  messageToAlumni?: string | null;
  countryCode?: string;
  countryName: string;
  isDomestic: boolean;
  region?: string | null;
  township?: string | null;
  city: string;
  wardOrVillage?: string | null;
  phonePrimary?: string | null;
  phoneSecondary?: string | null;
  viber?: string | null;
  telegram?: string | null;
  email?: string | null;
  facebook?: string | null;
  hideContactsWeb?: boolean;
  showWardWeb?: boolean;
  showPhonePrint: boolean;
  showWardPrint?: boolean;
  bookConsent: boolean;
  referrerName?: string | null;
  bestContactTime?: string | null;
  adminNote?: string | null;
  profileStatus: string;
  isPotentialDuplicate: boolean;
  phoneDuplicateWith: string[];
}

interface DormitoryItem {
  id: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
}

interface EditFormState {
  monkOrLay: string;
  fullName: string;
  formerName: string;
  birthplace: string;
  degreeName: string;
  batchYearDisplay: string;
  batchYearApprox: boolean;
  dormitory: string;
  dormitoryOther: string;
  stayPeriod: string;
  currentRoleOrMonastery: string;
  currentMonastery: string;
  messageToAlumni: string;
  countryCode: string;
  countryName: string;
  countryOther: string;
  region: string;
  township: string;
  city: string;
  wardOrVillage: string;
  phonePrimary: string;
  phoneSecondary: string;
  viber: string;
  telegram: string;
  email: string;
  facebook: string;
  hideContactsWeb: boolean;
  showWardWeb: boolean;
  showPhonePrint: boolean;
  showWardPrint: boolean;
  adminNote: string;
}

interface CorrectionItem {
  id: string;
  reason?: string | null;
  proposedData: Record<string, string>;
  alumni: { alumniCode: string; fullName: string };
}

interface SelfEditItem {
  id: string;
  createdAt: string;
  alumniId?: string | null;
  alumniCode: string;
  fullName: string;
  changes: Array<{ field: string; label: string; old: string; new: string }>;
}

interface PrintEntry {
  alumniCode: string;
  fullName: string;
  birthplace: string;
  degreeName?: string | null;
  batchYearDisplay: string;
  dormitory: string;
  currentRoleOrMonastery: string;
  currentMonastery?: string | null;
  isDomestic: boolean;
  countryName: string;
  region?: string | null;
  township?: string | null;
  city: string;
  wardOrVillage?: string | null;
  phone?: string | null;
}

export default function AdminDashboardPage() {
  const [tab, setTab] = useState<"PENDING" | "ALL" | "DUPLICATES" | "REVIEW" | "CORRECTIONS" | "CHANGES" | "PRINT" | "IMPORT" | "ADD_MEMBER" | "BACKUP" | "LOGS" | "DORMITORIES" | "SETTINGS">("PENDING");
  const [stats, setStats] = useState({
    total: 0,
    verified: 0,
    pending: 0,
    domestic: 0,
    international: 0,
    pendingCorrections: 0,
    duplicateCount: 0,
  });
  const [alumniList, setAlumniList] = useState<AdminAlumni[]>([]);
  // Server-side pagination for the list tabs.
  const [listTab, setListTab] = useState<"PENDING" | "ALL" | "DUPLICATES">("PENDING");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [listTotal, setListTotal] = useState(0);
  // Admin search: typed text is sent to the overview API, which matches
  // name / former name / birthplace / code / exact phone across ALL
  // non-merged profiles whatever tab is open.
  const [searchQuery, setSearchQuery] = useState("");
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [dormitoryUsage, setDormitoryUsage] = useState<Record<string, number>>({});
  const [corrections, setCorrections] = useState<CorrectionItem[]>([]);
  const [selfEdits, setSelfEdits] = useState<SelfEditItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<Array<{ id: string; action: string; targetType: string; createdAt: string }>>([]);
  const [printData, setPrintData] = useState<{
    eligibleCount: number;
    domesticCount: number;
    internationalCount: number;
    eligibleEntries: PrintEntry[];
    publications: Array<{ id: string; title: string; frozenAt: string; snapshotCount: number }>;
  } | null>(null);

  const [magicLinkOutput, setMagicLinkOutput] = useState("");
  const [editionTitle, setEditionTitle] = useState("2027 Print Edition");
  const [csvText, setCsvText] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [actionBusy, setActionBusy] = useState(false);

  // Dormitory list management (admin-managed, DB-backed; may be empty)
  const [dormitories, setDormitories] = useState<DormitoryItem[]>([]);
  const [newDormName, setNewDormName] = useState("");
  const [renamingDorm, setRenamingDorm] = useState<{ id: string; name: string } | null>(null);

  // Admin direct edit of one alumni record
  const [editTarget, setEditTarget] = useState<AdminAlumni | null>(null);
  const [editForm, setEditForm] = useState<EditFormState | null>(null);
  const [editError, setEditError] = useState("");
  const [editSaving, setEditSaving] = useState(false);

  // Admin's own login credentials (email + password)
  const [credEmail, setCredEmail] = useState("");
  const [credCurrent, setCredCurrent] = useState("");
  const [credPassword, setCredPassword] = useState("");
  const [credConfirm, setCredConfirm] = useState("");
  const [credError, setCredError] = useState("");
  const [credSuccess, setCredSuccess] = useState("");
  const [credSaving, setCredSaving] = useState(false);
  const [credLoaded, setCredLoaded] = useState(false);

  const activeDormitoryNames = dormitories.filter((d) => d.isActive).map((d) => d.name);

  async function loadDormitories() {
    try {
      const res = await fetch("/api/admin/dormitories");
      if (res.ok) {
        const data = await res.json();
        setDormitories(data.dormitories || []);
      }
    } catch {
      // Dormitory list is optional for the rest of the panel.
    }
  }

  async function loadPrintData() {
    try {
      const res = await fetch("/api/admin/publications");
      if (res.ok) setPrintData(await res.json());
    } catch {
      // Print export is optional for the rest of the panel.
    }
  }

  async function loadDashboard(
    listTabArg: "PENDING" | "ALL" | "DUPLICATES" = listTab,
    pageArg: number = page,
    qArg: string = searchQuery
  ) {
    setError("");
    try {
      const qParam = qArg.trim() ? `&q=${encodeURIComponent(qArg.trim())}` : "";
      const ovRes = await fetch(
        `/api/admin/overview?tab=${listTabArg}&page=${pageArg}${qParam}`
      );
      if (!ovRes.ok) {
        setError("Admin ဝင်ရောက်ခွင့် မရှိပါ။ Admin အကောင့်ဖြင့် Login ဝင်ပါ။");
        return;
      }
      const ov = await ovRes.json();
      setStats(ov.stats);
      setAlumniList(ov.alumniList || []);
      setCorrections(ov.corrections || []);
      setSelfEdits(ov.selfEdits || []);
      setAuditLogs(ov.auditLogs || []);
      setListTotal(ov.listTotal ?? 0);
      setPageSize(ov.pageSize ?? 50);
      setDormitoryUsage(ov.dormitoryUsage || {});
    } catch {
      setError("ချိတ်ဆက်မှု အမှားအယွင်း ဖြစ်ပွားပါသည်။");
    }
    loadDormitories();
  }

  function selectTab(id: typeof tab) {
    setTab(id);
    if (id === "PENDING" || id === "ALL" || id === "DUPLICATES") {
      setListTab(id);
      setPage(1);
      // A tab switch clears the search — search results ignore the tab,
      // so keeping the query would show the same rows under a new tab.
      setSearchQuery("");
      if (searchTimer.current) clearTimeout(searchTimer.current);
      loadDashboard(id, 1, "");
    }
  }

  // Search as you type (400 ms pause): page 1 of the matches, whatever
  // tab is open. Clearing the box reloads the current tab.
  function handleSearchChange(value: string) {
    setSearchQuery(value);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      setPage(1);
      loadDashboard(listTab, 1, value);
    }, 400);
  }

  function gotoPage(p: number) {
    setPage(p);
    loadDashboard(listTab, p);
  }

  async function openEditById(id: string) {
    const res = await fetch(`/api/admin/overview?alumniId=${id}`);
    if (!res.ok) return;
    const data = await res.json();
    if (data.alumni) openEdit(data.alumni as AdminAlumni);
  }

  useEffect(() => {
    loadDashboard("PENDING", 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (tab === "PRINT" && !printData) loadPrintData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, printData]);

  useEffect(() => {
    if (tab === "SETTINGS" && !credLoaded) {
      setCredLoaded(true);
      fetch("/api/admin/change-credentials")
        .then((r) => r.json())
        .then((d) => setCredEmail(d.loginEmail || ""))
        .catch(() => {});
    }
  }, [tab, credLoaded]);

  async function submitCredentials(e: React.FormEvent) {
    e.preventDefault();
    setCredError("");
    setCredSuccess("");
    if (credPassword && credPassword !== credConfirm) {
      setCredError("စကားဝှက်အသစ် နှစ်ကြိမ် တူညီစွာ ရိုက်ထည့်ပါ။");
      return;
    }
    setCredSaving(true);
    try {
      const res = await fetch("/api/admin/change-credentials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: credCurrent,
          newEmail: credEmail,
          newPassword: credPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCredError(data.error || "ပြောင်းလဲရာတွင် အမှားအယွင်း ဖြစ်ပွားပါသည်။");
        return;
      }
      setCredSuccess(
        "Admin Login အချက်အလက် ပြောင်းလဲပြီးပါပြီ။ နောက်တစ်ကြိမ် Login ဝင်လျှင် အသစ်ကို သုံးပါ။"
      );
      if (data.loginEmail) setCredEmail(data.loginEmail);
      setCredCurrent("");
      setCredPassword("");
      setCredConfirm("");
    } catch {
      setCredError("ချိတ်ဆက်မှု အမှားအယွင်း ဖြစ်ပွားပါသည်။");
    } finally {
      setCredSaving(false);
    }
  }

  async function runAlumniAction(payload: Record<string, unknown>) {
    if (actionBusy) return;
    setActionBusy(true);
    setNotice("");
    try {
      const res = await fetch("/api/admin/alumni", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok) {
        if (data.magicLink) {
          setMagicLinkOutput(data.magicLink);
        } else {
          setNotice("ဆောင်ရွက်ချက် အောင်မြင်ပါသည်။");
        }
        loadDashboard();
      }
    } finally {
      setActionBusy(false);
    }
  }

  // Permanent delete (profile + login account). One confirm dialog:
  // the row stays put on failure and the error is shown, so a failed
  // delete never looks like it worked.
  async function handleDeleteAlumni(item: AdminAlumni) {
    const ok = window.confirm(
      `“[${item.alumniCode}] ${item.fullName}” ကို လုံးဝ ဖျက်မည်လား။ Profile နှင့် Login အကောင့် နှစ်ခုလုံး ပျက်သွားမည် — ပြန်ယူ၍ မရပါ။ ဖျက်ပြီးနောက် ထိုဖုန်းနံပါတ်ဖြင့် အသစ်ပြန်စာရင်းသွင်းနိုင်ပါသည်။`
    );
    if (!ok) return;
    setNotice("");
    const res = await fetch("/api/admin/alumni", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "DELETE_ALUMNI", alumniId: item.id }),
    });
    const data = await res.json();
    if (res.ok) {
      setNotice(`[${item.alumniCode}] ${item.fullName} ကို ဖျက်ပြီးပါပြီ။`);
      loadDashboard();
    } else {
      window.alert(data.error || "ဖျက်ရာတွင် အမှားအယွင်း ဖြစ်ပွားပါသည်။");
    }
  }

  async function runDormitoryAction(
    method: "POST" | "PATCH" | "DELETE",
    payload?: Record<string, unknown>
  ) {
    setNotice("");
    const url =
      method === "DELETE" && payload?.id
        ? `/api/admin/dormitories?id=${payload.id}`
        : "/api/admin/dormitories";
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: method === "DELETE" ? undefined : JSON.stringify(payload || {}),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setDormitories(data.dormitories || []);
      setNotice("ကျောင်းဆောင်စာရင်း ပြင်ဆင်ပြီးပါပြီ။");
    } else {
      setNotice(data.error || "ကျောင်းဆောင်စာရင်း ပြင်ဆင်ရာတွင် အမှားအယွင်း ဖြစ်ပွားပါသည်။");
    }
  }

  function openEdit(item: AdminAlumni) {
    const inList = activeDormitoryNames.includes(item.dormitory);
    setEditTarget(item);
    setEditError("");
    setEditForm({
      monkOrLay: item.monkOrLay || "MONK",
      fullName: item.fullName || "",
      formerName: item.formerName || "",
      birthplace: item.birthplace || "",
      degreeName: item.degreeName || "",
      batchYearDisplay: item.batchYearDisplay || "",
      batchYearApprox: Boolean(item.batchYearApprox),
      dormitory: inList ? item.dormitory : DORMITORY_OTHER,
      dormitoryOther: inList ? "" : item.dormitory || "",
      stayPeriod: item.stayPeriod || "",
      currentRoleOrMonastery: item.currentRoleOrMonastery || "",
      currentMonastery: item.currentMonastery || "",
      messageToAlumni: item.messageToAlumni || "",
      countryCode: item.countryCode || "MM",
      countryName: item.countryName || "မြန်မာ",
      countryOther: "",
      region: item.region || "",
      township: item.township || "",
      city: item.city || "",
      wardOrVillage: item.wardOrVillage || "",
      phonePrimary: item.phonePrimary || "",
      phoneSecondary: item.phoneSecondary || "",
      viber: item.viber || "",
      telegram: item.telegram || "",
      email: item.email || "",
      facebook: item.facebook || "",
      hideContactsWeb: Boolean(item.hideContactsWeb),
      showWardWeb: item.showWardWeb !== false,
      showPhonePrint: Boolean(item.showPhonePrint),
      showWardPrint: item.showWardPrint !== false,
      adminNote: item.adminNote || "",
    });
  }

  async function saveEdit() {
    if (!editTarget || !editForm) return;
    setEditError("");
    setEditSaving(true);
    try {
      const res = await fetch("/api/admin/alumni", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ADMIN_EDIT",
          alumniId: editTarget.id,
          fields: editForm,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEditError(data.error || "ပြင်ဆင်ရာတွင် အမှားအယွင်း ဖြစ်ပွားပါသည်။");
        return;
      }
      setNotice(
        `ပြင်ဆင်ပြီးပါပြီ။${data.changedFields?.length ? ` (${data.changedFields.join(", ")})` : ""}`
      );
      setEditTarget(null);
      setEditForm(null);
      loadDashboard();
    } catch {
      setEditError("ချိတ်ဆက်မှု အမှားအယွင်း ဖြစ်ပွားပါသည်။");
    } finally {
      setEditSaving(false);
    }
  }

  function exportCsv(domesticOnly: boolean | null) {
    if (!printData) return;
    const rows = printData.eligibleEntries.filter((e) =>
      domesticOnly === null ? true : e.isDomestic === domesticOnly
    );
    const headers = [
      "AlumniID",
      "FullName",
      "Birthplace",
      "Degree",
      "BatchYear",
      "Dormitory",
      "CurrentMonastery",
      "RoleOrMonastery",
      "Type",
      "Country",
      "Region",
      "Township",
      "City",
      "WardOrVillage",
      "Phone",
    ];
    const csvLines = [
      headers.join(","),
      ...rows.map((r) =>
        [
          r.alumniCode,
          r.fullName,
          r.birthplace || "",
          r.degreeName || "",
          r.batchYearDisplay,
          r.dormitory,
          r.currentMonastery || "",
          r.currentRoleOrMonastery,
          r.isDomestic ? "Domestic" : "International",
          r.countryName,
          r.region || "",
          r.township || "",
          r.city,
          r.wardOrVillage || "",
          r.phone || "",
        ]
          .map((v) => {
            const str = String(v);
            const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
            return `"${safe.replace(/"/g, '""')}"`;
          })
          .join(",")
      ),
    ];

    // UTF-8 BOM for clean Myanmar rendering in Microsoft Excel
    const blob = new Blob(["\uFEFF" + csvLines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download =
      domesticOnly === true
        ? "nyaungdon-domestic-print.csv"
        : domesticOnly === false
          ? "nyaungdon-international-print.csv"
          : "nyaungdon-all-print.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function freezePublication() {
    const res = await fetch("/api/admin/publications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: editionTitle }),
    });
    if (res.ok) {
      setNotice(`"${editionTitle}" Snapshot ကို အောင်မြင်စွာ Freeze လုပ်ပြီးပါပြီ။`);
      loadPrintData();
    }
  }

  async function handleImportCsv() {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const rows = lines.map((line) => {
      const [fullName, batchYearDisplay, dormitory, city, phonePrimary, currentRoleOrMonastery, birthplace] =
        line.split(",").map((c) => c.trim());
      return {
        fullName,
        batchYearDisplay,
        dormitory,
        city,
        phonePrimary,
        currentRoleOrMonastery,
        // 7th column, optional: old 6-column rows keep working as before.
        birthplace,
      };
    });
    await runAlumniAction({ action: "IMPORT_BATCH_ROW", rows });
    setCsvText("");
  }

  if (error) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <div className="flex items-center gap-3 rounded-2xl border border-red-200 bg-red-50 p-6 text-red-900">
          <ShieldAlert className="h-6 w-6" />
          <p className="font-bold">{error}</p>
        </div>
      </div>
    );
  }

  const inp = "mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm";
  const lbl = "block text-xs font-bold text-stone-700";
  const setEdit = (patch: Partial<EditFormState>) =>
    setEditForm((prev) => (prev ? { ...prev, ...patch } : prev));

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">Admin စီမံခန့်ခွဲမှု Panel</h1>
          <p className="text-sm text-stone-600">
            စစ်ဆေးအတည်ပြုခြင်း၊ Duplicate ပေါင်းစည်းခြင်းနှင့် Print Book ထုတ်ယူခြင်း
          </p>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-2xl border border-stone-200 bg-white p-4 text-center">
          <div className="text-2xl font-bold text-stone-900">{stats.total}</div>
          <div className="text-xs text-stone-500">စုစုပေါင်း</div>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-center">
          <div className="text-2xl font-bold text-emerald-900">{stats.verified}</div>
          <div className="text-xs text-emerald-700">Verified</div>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-center">
          <div className="text-2xl font-bold text-amber-900">{stats.pending}</div>
          <div className="text-xs text-amber-800">စစ်ဆေးရန်ကျန်</div>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-4 text-center">
          <div className="text-2xl font-bold text-stone-900">{stats.domestic}</div>
          <div className="text-xs text-stone-500">ပြည်တွင်း</div>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-4 text-center">
          <div className="text-2xl font-bold text-stone-900">{stats.international}</div>
          <div className="text-xs text-stone-500">ပြည်ပ</div>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-4 text-center">
          <div className="text-2xl font-bold text-stone-900">{stats.pendingCorrections}</div>
          <div className="text-xs text-stone-500">ပြင်ဆင်တောင်းဆို</div>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-900">
          {notice}
        </div>
      )}

      {magicLinkOutput && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm">
          <p className="font-bold text-amber-900">
            တစ်ကြိမ်သုံး Magic Login Link (Viber/Telegram မှ ပေးပို့နိုင်သည်)-
          </p>
          <div className="mt-2 flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={magicLinkOutput}
              className="w-full rounded-lg border border-amber-200 bg-white px-3 py-1.5 font-mono text-xs"
            />
            <button
              onClick={() => navigator.clipboard.writeText(magicLinkOutput)}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-800 px-3 py-1.5 text-xs font-bold text-white"
            >
              <Copy className="h-3.5 w-3.5" /> Copy
            </button>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-stone-200 pb-3 text-sm font-semibold">
        {[
          { id: "PENDING", label: `Pending (${stats.pending})` },
          { id: "ALL", label: `All (${stats.total})` },
          { id: "DUPLICATES", label: `Duplicates (${stats.duplicateCount})` },
          { id: "REVIEW", label: "စစ်ဆေးရန်" },
          { id: "CORRECTIONS", label: `Corrections (${corrections.length})` },
          { id: "CHANGES", label: `ပြောင်းထားသူများ (${selfEdits.length})` },
          { id: "PRINT", label: "Print Book Export" },
          { id: "IMPORT", label: "Excel / CSV Import" },
          { id: "ADD_MEMBER", label: "တစ်ဦးချင်း ထည့်သွင်းရန်" },
          { id: "BACKUP", label: "Backup / Restore" },
          { id: "DORMITORIES", label: `ကျောင်းဆောင် (${dormitories.length})` },
          { id: "LOGS", label: "Audit Logs" },
          { id: "SETTINGS", label: "Login အချက်အလက်" },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => selectTab(t.id as typeof tab)}
            className={`rounded-xl px-4 py-2 ${
              tab === t.id
                ? "bg-stone-900 text-white"
                : "bg-white text-stone-700 hover:bg-stone-100"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab Content: PENDING / ALL / DUPLICATES (server-filtered + paged) */}
      {(tab === "PENDING" || tab === "ALL" || tab === "DUPLICATES") && (
        <div className="space-y-4">
          <div>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="အမည် / ဖုန်း / ND-code / မွေးဇာတိမြို့ ဖြင့် ရှာရန်…"
                className="w-full rounded-xl border border-stone-300 bg-white py-2.5 pl-9 pr-9 text-sm"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => handleSearchChange("")}
                  aria-label="ရှာဖွေမှုကို ရှင်းမည်"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-stone-500 hover:bg-stone-100"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            {searchQuery.trim() && (
              <p className="mt-1.5 text-xs text-stone-500">တွေ့ရှိချက် {listTotal} ခု</p>
            )}
          </div>
          {alumniList.map(
            (item) => (
              <div
                key={item.id}
                className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-stone-100 px-2 py-0.5 font-mono text-xs font-bold">
                        {item.alumniCode}
                      </span>
                      <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900">
                        {item.profileStatus}
                      </span>
                      {item.isPotentialDuplicate && (
                        <span className="inline-flex items-center gap-1 rounded bg-red-100 px-2 py-0.5 text-xs font-bold text-red-800">
                          <AlertTriangle className="h-3 w-3" /> အမည်တူ ရှိနိုင်သည်
                        </span>
                      )}
                      {item.phoneDuplicateWith.length > 0 && (
                        <span className="inline-flex items-center gap-1 rounded bg-red-100 px-2 py-0.5 text-xs font-bold text-red-800">
                          <AlertTriangle className="h-3 w-3" /> ဖုန်းနံပါတ် တူနေသည် (
                          {item.phoneDuplicateWith.join(", ")})
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1.5 text-lg font-bold text-stone-900">
                      {item.fullName}{" "}
                      <span className="text-sm font-normal text-stone-600">
                        ({item.batchYearDisplay})
                      </span>
                    </h3>
                    {(item.degreeName || item.birthplace) && (
                      <p className="text-sm font-medium text-amber-900">
                        {item.degreeName}
                        {item.degreeName && item.birthplace ? " · " : ""}
                        {item.birthplace ? `မွေးဇာတိ: ${item.birthplace}` : ""}
                      </p>
                    )}
                    <p className="text-sm text-stone-700">
                      {item.dormitory}
                      {item.currentMonastery ? ` · ${item.currentMonastery}` : ""} ·{" "}
                      {item.currentRoleOrMonastery}
                    </p>
                    <p className="text-xs text-stone-500">
                      {item.countryName} {item.region ? `· ${item.region}` : ""} · {item.city} · ဖုန်း:{" "}
                      <span className="latin-nums">{item.phonePrimary}</span>
                    </p>
                    {(item.referrerName || item.bestContactTime || item.adminNote) && (
                      <div className="mt-2 rounded-lg bg-stone-50 p-2 text-xs text-stone-600">
                        {item.referrerName && <span>ဆက်သွယ်ပေးသူ: {item.referrerName} · </span>}
                        {item.bestContactTime && <span>ဆက်သွယ်ချိန်: {item.bestContactTime} · </span>}
                        {item.adminNote && <span>မှတ်ချက်: {item.adminNote}</span>}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => openEdit(item)}
                      className="inline-flex items-center gap-1 rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-stone-700"
                    >
                      <Pencil className="h-3.5 w-3.5" /> ပြင်ဆင်မည်
                    </button>
                    {item.profileStatus !== "VERIFIED" && (
                      <button
                        onClick={() => runAlumniAction({ action: "APPROVE", alumniId: item.id })}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
                      >
                        <Check className="h-3.5 w-3.5" /> Approve
                      </button>
                    )}
                    {item.profileStatus !== "REJECTED" && (
                      <button
                        onClick={() => runAlumniAction({ action: "REJECT", alumniId: item.id })}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-300 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50"
                      >
                        <X className="h-3.5 w-3.5" /> Reject
                      </button>
                    )}
                    {item.userId && (
                      <button
                        onClick={() =>
                          runAlumniAction({ action: "GENERATE_MAGIC_LINK", userId: item.userId })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-700 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-50"
                      >
                        <KeyRound className="h-3.5 w-3.5" /> Magic Link
                      </button>
                    )}
                    <button
                      onClick={() => handleDeleteAlumni(item)}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-300 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> ဖျက်မည်
                    </button>
                  </div>
                </div>
              </div>
            )
          )}
          {listTotal > pageSize && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-4 text-sm">
              <span className="text-stone-600">
                {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, listTotal)} / {listTotal}
              </span>
              <div className="flex gap-2">
                <button
                  onClick={() => gotoPage(page - 1)}
                  disabled={page <= 1}
                  className="rounded-lg border border-stone-300 px-3 py-1.5 font-bold disabled:opacity-40"
                >
                  ← ရှေ့
                </button>
                <button
                  onClick={() => gotoPage(page + 1)}
                  disabled={page >= Math.ceil(listTotal / pageSize)}
                  className="rounded-lg border border-stone-300 px-3 py-1.5 font-bold disabled:opacity-40"
                >
                  နောက် →
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab Content: CORRECTIONS */}
      {tab === "CORRECTIONS" && (
        <div className="space-y-3">
          {corrections.length === 0 && (
            <p className="rounded-2xl bg-white p-6 text-center text-sm text-stone-500">
              ပြင်ဆင်ရန် တောင်းဆိုချက် မရှိသေးပါ။
            </p>
          )}
          {corrections.map((c) => (
            <div key={c.id} className="rounded-2xl border border-stone-200 bg-white p-5">
              <p className="font-bold text-stone-900">
                [{c.alumni.alumniCode}] {c.alumni.fullName}
              </p>
              <pre className="mt-2 overflow-x-auto rounded-lg bg-stone-50 p-3 text-xs">
                {JSON.stringify(c.proposedData, null, 2)}
              </pre>
              {c.reason && <p className="mt-2 text-xs text-stone-600">အကြောင်းအရင်း: {c.reason}</p>}
              <div className="mt-3 flex gap-2">
                <button
                  onClick={() =>
                    runAlumniAction({ action: "APPROVE_CORRECTION", correctionId: c.id })
                  }
                  className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white"
                >
                  Approve Change
                </button>
                <button
                  onClick={() =>
                    runAlumniAction({ action: "REJECT_CORRECTION", correctionId: c.id })
                  }
                  className="rounded-lg border border-red-300 px-3 py-1.5 text-xs font-bold text-red-700"
                >
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tab Content: SELF-EDITS (members' direct Tier 1 changes) */}
      {tab === "CHANGES" && (
        <div className="space-y-3">
          <p className="rounded-2xl border border-stone-200 bg-white p-4 text-sm text-stone-600">
            အဖွဲ့ဝင်တွေ ကိုယ်တိုင် တိုက်ရိုက်ပြင်ထားတဲ့ ဆက်သွယ်ရန်နှင့် လိပ်စာ အပြောင်းအလဲများ (နောက်ဆုံး
            ၅၀)။ မှားနေတာတွေ့ရင် "ပြင်ဆင်မည်" နဲ့ Admin edit မှာ ပြန်ပြင်နိုင်ပါသည်။
          </p>
          {selfEdits.length === 0 && (
            <p className="rounded-2xl bg-white p-6 text-center text-sm text-stone-500">
              ကိုယ်တိုင် ပြင်ထားသူ မရှိသေးပါ။
            </p>
          )}
          {selfEdits.map((s) => (
            <div key={s.id} className="rounded-2xl border border-stone-200 bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="font-bold text-stone-900">
                  [{s.alumniCode}] {s.fullName}
                </p>
                <span className="text-xs text-stone-500">
                  {new Date(s.createdAt).toLocaleString()}
                </span>
              </div>
              <div className="mt-2 space-y-1 text-sm">
                {s.changes.map((c) => (
                  <p key={c.field} className="text-stone-700">
                    <span className="font-semibold">{c.label}:</span>{" "}
                    <span className="text-stone-500">{c.old || "(မရှိ)"}</span>
                    {" → "}
                    <span className="font-semibold text-stone-900">{c.new || "(မရှိ)"}</span>
                  </p>
                ))}
              </div>
              {s.alumniId && (
                <button
                  onClick={() => {
                    const item = alumniList.find((a) => a.id === s.alumniId);
                    if (item) openEdit(item);
                    else openEditById(s.alumniId as string);
                  }}
                  className="mt-3 rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-100"
                >
                  ပြင်ဆင်မည်
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Tab Content: PRINT (data lazy-loads when this tab opens) */}
      {tab === "PRINT" && !printData && (
        <div className="rounded-2xl border border-stone-200 bg-white p-6 text-center text-sm text-stone-500">
          Print စာရင်း ရယူနေပါသည်...
        </div>
      )}
      {tab === "PRINT" && printData && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-amber-200 bg-white p-6">
            <div className="flex items-center gap-2 text-amber-900">
              <BookOpen className="h-5 w-5" />
              <h2 className="text-lg font-bold">Print Book Export & Edition Freeze</h2>
            </div>
            <p className="mt-1 text-sm text-stone-600">
              Print စာအုပ်တွင် ပါဝင်ရန် သဘောတူထားသော Verified ဗဟန်း-ညောင်တုန်းနွယ်ဖွား{" "}
              <strong>{printData.eligibleCount}</strong> ဦး (ပြည်တွင်း {printData.domesticCount} · ပြည်ပ{" "}
              {printData.internationalCount})
            </p>

            <div className="mt-4 flex flex-wrap gap-3">
              <button
                onClick={() => exportCsv(null)}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800"
              >
                <FileSpreadsheet className="h-4 w-4" /> Excel/CSV (အားလုံး)
              </button>
              <button
                onClick={() => exportCsv(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold hover:bg-stone-50"
              >
                <Download className="h-4 w-4" /> ပြည်တွင်း သီးသန့် CSV
              </button>
              <button
                onClick={() => exportCsv(false)}
                className="inline-flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold hover:bg-stone-50"
              >
                <Download className="h-4 w-4" /> ပြည်ပ သီးသန့် CSV
              </button>
              <Link
                href="/admin/print"
                className="inline-flex items-center gap-2 rounded-xl bg-amber-800 px-4 py-2.5 text-sm font-bold text-white hover:bg-amber-900"
              >
                <Printer className="h-4 w-4" /> Print-Ready PDF View ဖွင့်ရန်
              </Link>
              <a
                href="/api/admin/print-docx"
                download
                className="inline-flex items-center gap-2 rounded-xl border border-amber-800 bg-white px-4 py-2.5 text-sm font-bold text-amber-900 hover:bg-amber-50"
              >
                <Download className="h-4 w-4" /> Word (.docx) Download
              </a>
            </div>

            <div className="mt-6 border-t border-stone-200 pt-5">
              <h3 className="text-sm font-bold text-stone-800">
                Publication Snapshot သိမ်းဆည်းရန် (PRINT-FINAL Freeze)
              </h3>
              <div className="mt-2 flex flex-wrap gap-2">
                <input
                  type="text"
                  value={editionTitle}
                  onChange={(e) => setEditionTitle(e.target.value)}
                  className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
                <button
                  onClick={freezePublication}
                  className="rounded-xl bg-stone-900 px-4 py-2 text-sm font-bold text-white"
                >
                  Freeze Snapshot
                </button>
              </div>
              {printData.publications.length > 0 && (
                <ul className="mt-3 space-y-1 text-xs text-stone-600">
                  {printData.publications.map((pub) => (
                    <li key={pub.id}>
                      • <strong>{pub.title}</strong> — {pub.snapshotCount} ဦး (Frozen:{" "}
                      {new Date(pub.frozenAt).toLocaleString()})
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab Content: ADD SINGLE MEMBER */}
      {tab === "ADD_MEMBER" && (
        <div className="space-y-4">
          <AdminAddMember onAdded={() => loadDashboard()} />
        </div>
      )}

      {/* Tab Content: BATCH IMPORT */}
      {tab === "IMPORT" && (
        <div className="space-y-4">
          <ExcelImport />
          <div className="rounded-2xl border border-stone-200 bg-white p-6">
          <div className="flex items-center gap-2">
            <Upload className="h-5 w-5 text-amber-800" />
            <h2 className="text-lg font-bold text-stone-900">
              Batch ကိုယ်စားလှယ်များထံမှ CSV Import လုပ်ရန်
            </h2>
          </div>
          <p className="mt-1 text-xs text-stone-600">
            တစ်ကြောင်းလျှင် တစ်ဦးနှုန်းဖြင့်{" "}
            <code>အမည်, ဘွဲ့ရနှစ်, ကျောင်းဆောင်, မြို့, ဖုန်းနံပါတ်, လက်ရှိတာဝန်, မွေးဇာတိမြို့ (ရွေးချယ်)</code> ပုံစံအတိုင်း ထည့်ပါ (Zawgyi ဖြစ်ပါက Unicode သို့ အလိုအလျောက် ပြောင်းပေးပါမည်)။ မွေးဇာတိမြို့ မပါတဲ့ အဟောင်း ၆ ကော်လံ ပုံစံလည်း ဆက်သုံးလို့ ရပါတယ်။
          </p>
          <textarea
            rows={6}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder="အရှင်ကုသလ, ၁၃၆၅, ကျောင်းဆောင်အမည်, ရန်ကုန်, 09790001122, စာချ, အရာတော်၊ မုံရွာ"
            className="mt-3 w-full rounded-xl border border-stone-300 p-3 font-mono text-xs"
          />
          <button
            onClick={handleImportCsv}
            className="mt-3 rounded-xl bg-amber-800 px-5 py-2.5 text-sm font-bold text-white hover:bg-amber-900"
          >
            Import as Pending
          </button>
          </div>
        </div>
      )}

      {/* Tab Content: BACKUP / RESTORE */}
      {tab === "REVIEW" && <DuplicateReview />}
      {tab === "BACKUP" && <AdminBackup />}

      {/* Tab Content: DORMITORIES */}
      {tab === "DORMITORIES" && (
        <div className="rounded-2xl border border-stone-200 bg-white p-6">
          <h2 className="text-lg font-bold text-stone-900">ကျောင်းဆောင်စာရင်း စီမံခန့်ခွဲရန်</h2>
          <p className="mt-1 text-sm text-stone-600">
            စာရင်းသွင်းဖောင်နှင့် Directory ရှာဖွေမှုတွင် ပြမည့် ကျောင်းဆောင်အမည်များ။ စာရင်း ဗလာဖြစ်နေလည်း
            ရပါသည် — ထိုအခါ &ldquo;အခြား&rdquo; ဖြင့် အမည်ကို ကိုယ်တိုင် ရေးထည့်နိုင်သည်။ အမည်ပြင်လိုက်လျှင် ထို
            ကျောင်းဆောင်တွင် နေခဲ့ဖူးသော ဗဟန်း-ညောင်တုန်းနွယ်ဖွားအားလုံး၏ မှတ်တမ်းပါ အမည်သစ်ဖြင့် လိုက်ပြောင်းပေးမည်။
            ဖျောက်ထားခြင်း / ဖျက်ခြင်းသည် ကျောင်းသားမှတ်တမ်းကို လုံးဝ မထိခိုက်ပါ။
          </p>

          <div className="mt-4 flex flex-wrap gap-2">
            <input
              type="text"
              value={newDormName}
              onChange={(e) => setNewDormName(e.target.value)}
              placeholder="ကျောင်းဆောင်အမည် အသစ် ရေးပါ"
              className="min-w-64 flex-1 rounded-xl border border-stone-300 px-3 py-2 text-sm"
            />
            <button
              onClick={() => {
                if (!newDormName.trim()) return;
                runDormitoryAction("POST", { action: "CREATE", name: newDormName });
                setNewDormName("");
              }}
              className="rounded-xl bg-stone-900 px-4 py-2 text-sm font-bold text-white"
            >
              အသစ်ထည့်မည်
            </button>
          </div>

          {dormitories.length === 0 && (
            <p className="mt-4 rounded-xl bg-stone-50 p-4 text-center text-sm text-stone-500">
              ကျောင်းဆောင်စာရင်း ဗလာဖြစ်နေပါသည်။ အထက်မှ အမည်အသစ် ထည့်သွင်းပါ။
            </p>
          )}

          <div className="mt-4 space-y-2">
            {dormitories.map((d, index) => {
              const inUse = dormitoryUsage[d.name] ?? 0;
              return (
                <div
                  key={d.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 p-3"
                >
                  <div>
                    {renamingDorm?.id === d.id ? (
                      <span className="flex flex-wrap gap-2">
                        <input
                          type="text"
                          value={renamingDorm.name}
                          onChange={(e) =>
                            setRenamingDorm({ id: d.id, name: e.target.value })
                          }
                          className="rounded-lg border border-stone-300 px-2 py-1 text-sm"
                        />
                        <button
                          onClick={() => {
                            runDormitoryAction("PATCH", {
                              action: "RENAME",
                              id: d.id,
                              name: renamingDorm.name,
                            });
                            setRenamingDorm(null);
                          }}
                          className="rounded-lg bg-emerald-700 px-3 py-1 text-xs font-bold text-white"
                        >
                          သိမ်းမည်
                        </button>
                        <button
                          onClick={() => setRenamingDorm(null)}
                          className="rounded-lg border border-stone-300 px-3 py-1 text-xs font-bold"
                        >
                          မလုပ်တော့
                        </button>
                      </span>
                    ) : (
                      <span className="font-bold text-stone-900">
                        {d.name}
                        {!d.isActive && (
                          <span className="ml-2 rounded bg-stone-200 px-2 py-0.5 text-xs font-bold text-stone-600">
                            ဖျောက်ထားသည်
                          </span>
                        )}
                      </span>
                    )}
                    <span className="ml-3 text-xs text-stone-500">သုံးနေသူ {inUse} ဦး</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => setRenamingDorm({ id: d.id, name: d.name })}
                      className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-bold hover:bg-stone-50"
                    >
                      အမည်ပြင်မည်
                    </button>
                    <button
                      onClick={() => {
                        const next = [...dormitories];
                        const target = index - 1;
                        if (target < 0) return;
                        [next[index], next[target]] = [next[target], next[index]];
                        runDormitoryAction("PATCH", {
                          action: "REORDER",
                          orderedIds: next.map((x) => x.id),
                        });
                      }}
                      disabled={index === 0}
                      className="rounded-lg border border-stone-300 px-2 py-1.5 text-xs font-bold hover:bg-stone-50 disabled:opacity-40"
                    >
                      ↑
                    </button>
                    <button
                      onClick={() => {
                        const next = [...dormitories];
                        const target = index + 1;
                        if (target >= next.length) return;
                        [next[index], next[target]] = [next[target], next[index]];
                        runDormitoryAction("PATCH", {
                          action: "REORDER",
                          orderedIds: next.map((x) => x.id),
                        });
                      }}
                      disabled={index === dormitories.length - 1}
                      className="rounded-lg border border-stone-300 px-2 py-1.5 text-xs font-bold hover:bg-stone-50 disabled:opacity-40"
                    >
                      ↓
                    </button>
                    <button
                      onClick={() =>
                        runDormitoryAction("PATCH", {
                          action: "SET_ACTIVE",
                          id: d.id,
                          isActive: !d.isActive,
                        })
                      }
                      className="rounded-lg border border-amber-700 px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-50"
                    >
                      {d.isActive ? "ဖျောက်ထားမည်" : "ပြန်ဖော်မည်"}
                    </button>
                    <button
                      onClick={() => {
                        if (
                          window.confirm(
                            `“${d.name}” ကို စာရင်းမှ ဖျက်မည်လား။ ကျောင်းသားမှတ်တမ်းများမပျက်ပါ။`
                          )
                        ) {
                          runDormitoryAction("DELETE", { id: d.id });
                        }
                      }}
                      className="rounded-lg border border-red-300 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50"
                    >
                      ဖျက်မည်
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tab Content: AUDIT LOGS */}
      {tab === "LOGS" && (
        <div className="rounded-2xl border border-stone-200 bg-white p-6">
          <h2 className="text-lg font-bold text-stone-900">Recent Audit Logs</h2>
          <div className="mt-3 space-y-2 text-xs">
            {auditLogs.map((l) => (
              <div key={l.id} className="flex justify-between border-b border-stone-100 py-1.5">
                <span className="font-mono font-semibold text-stone-800">
                  {l.action} ({l.targetType})
                </span>
                <span className="text-stone-500">{new Date(l.createdAt).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab Content: SETTINGS (admin login credentials) */}
      {tab === "SETTINGS" && (
        <div className="rounded-2xl border border-stone-200 bg-white p-6">
          <div className="flex items-center gap-2 text-stone-900">
            <KeyRound className="h-5 w-5 text-amber-800" />
            <h2 className="text-lg font-bold">Admin Login အချက်အလက် ပြောင်းလဲရန်</h2>
          </div>
          <p className="mt-1 text-sm text-stone-600">
            လက်ရှိ Login အီးမေးလ် (username) နှင့် စကားဝှက်ကို ပြောင်းလဲနိုင်ပါသည်။ လက်ရှိ စကားဝှက်ကို
            အမြဲတမ်း ထည့်ရပါမည်။ ပြောင်းလဲလိုသော အကွက်ကိုသာ ဖြည့်ပါ — စကားဝှက်အသစ်သည် အနည်းဆုံး စာလုံး
            ၆ လုံး ရှိရပါမည်။
          </p>
          <form onSubmit={submitCredentials} className="mt-4 grid max-w-2xl gap-3">
            <div>
              <label className="block text-sm font-semibold text-stone-800">
                Login အီးမေးလ် (username)
              </label>
              <input
                type="email"
                value={credEmail}
                onChange={(e) => setCredEmail(e.target.value)}
                className="mt-1 w-full rounded-xl border border-stone-300 px-4 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-stone-800">လက်ရှိ စကားဝှက် *</label>
              <input
                type="password"
                value={credCurrent}
                onChange={(e) => setCredCurrent(e.target.value)}
                className="latin-nums mt-1 w-full rounded-xl border border-stone-300 px-4 py-2.5 text-sm"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-sm font-semibold text-stone-800">စကားဝှက်အသစ်</label>
                <input
                  type="password"
                  value={credPassword}
                  onChange={(e) => setCredPassword(e.target.value)}
                  placeholder="မပြောင်းလိုလျှင် ဗလာထားပါ"
                  className="latin-nums mt-1 w-full rounded-xl border border-stone-300 px-4 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-stone-800">
                  စကားဝှက်အသစ် (ထပ်ရိုက်ပါ)
                </label>
                <input
                  type="password"
                  value={credConfirm}
                  onChange={(e) => setCredConfirm(e.target.value)}
                  className="latin-nums mt-1 w-full rounded-xl border border-stone-300 px-4 py-2.5 text-sm"
                />
              </div>
            </div>
            <div>
              <button
                type="submit"
                disabled={credSaving}
                className="rounded-xl bg-stone-900 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50"
              >
                {credSaving ? "ပြောင်းလဲနေပါသည်..." : "ပြောင်းလဲသိမ်းဆည်းမည်"}
              </button>
            </div>
          </form>
          {credError && (
            <p className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-800">
              {credError}
            </p>
          )}
          {credSuccess && (
            <p className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">
              {credSuccess}
            </p>
          )}
        </div>
      )}

      {/* Admin Edit modal */}
      {editTarget && editForm && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4">
          <div className="my-8 w-full max-w-3xl rounded-3xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-stone-900">
                  ပြင်ဆင်မည် — [{editTarget.alumniCode}] {editTarget.fullName}
                </h2>
                <p className="mt-1 text-xs text-stone-600">
                  အခြေအနေ ({editTarget.profileStatus}) ကို မထိခိုက်ပါ — PENDING ဖြစ်နေလျှင် ပြင်ပြီးလည်း
                  PENDING အတိုင်းပဲ ကျန်မည်။ Approve ကို သပ်သပ် လုပ်ရမည်။
                </p>
              </div>
              <button
                onClick={() => {
                  setEditTarget(null);
                  setEditForm(null);
                }}
                className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            {editError && (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-800">
                {editError}
              </div>
            )}

            <div className="mt-5 space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className={lbl}>ရဟန်း / လူ</label>
                  <select
                    value={editForm.monkOrLay}
                    onChange={(e) => setEdit({ monkOrLay: e.target.value })}
                    className={inp}
                  >
                    <option value="MONK">ရဟန်း</option>
                    <option value="LAY">လူ</option>
                  </select>
                </div>
                <div>
                  <label className={lbl}>အမည် *</label>
                  <input
                    value={editForm.fullName}
                    onChange={(e) => setEdit({ fullName: e.target.value })}
                    className={inp}
                  />
                </div>
                <div>
                  <label className={lbl}>ယခင်အမည်</label>
                  <input
                    value={editForm.formerName}
                    onChange={(e) => setEdit({ formerName: e.target.value })}
                    className={inp}
                  />
                </div>
                <div>
                  <label className={lbl}>မွေးဇာတိမြို့</label>
                  <input
                    value={editForm.birthplace}
                    onChange={(e) => setEdit({ birthplace: e.target.value })}
                    placeholder="ဥပမာ - အရာတော်၊ မုံရွာ"
                    className={inp}
                  />
                </div>
                <div>
                  <label className={lbl}>အမြင့်ဆုံးအတန်း</label>
                  <input
                    value={editForm.degreeName}
                    onChange={(e) => setEdit({ degreeName: e.target.value })}
                    className={inp}
                  />
                </div>
                <div>
                  <label className={lbl}>ဘွဲ့ရနှစ် (မြန်မာသက္ကရာဇ်)</label>
                  <input
                    value={editForm.batchYearDisplay}
                    onChange={(e) => setEdit({ batchYearDisplay: e.target.value })}
                    className={inp}
                  />
                  <label className="mt-2 flex items-center gap-2 text-xs text-stone-600">
                    <input
                      type="checkbox"
                      checked={editForm.batchYearApprox}
                      onChange={(e) => setEdit({ batchYearApprox: e.target.checked })}
                      className="h-4 w-4 accent-amber-800"
                    />
                    ခန့်မှန်းနှစ် ဖြစ်ပါသည်
                  </label>
                </div>
                <div>
                  <label className={lbl}>နေခဲ့သော ကျောင်းဆောင် *</label>
                  <select
                    value={editForm.dormitory}
                    onChange={(e) => setEdit({ dormitory: e.target.value })}
                    className={inp}
                  >
                    {[...activeDormitoryNames, DORMITORY_OTHER].map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                  {editForm.dormitory === DORMITORY_OTHER && (
                    <input
                      value={editForm.dormitoryOther}
                      onChange={(e) => setEdit({ dormitoryOther: e.target.value })}
                      placeholder="ကျောင်းဆောင်အမည် ရေးပါ"
                      className={`${inp} mt-2`}
                    />
                  )}
                </div>
                <div>
                  <label className={lbl}>ကျောင်းတွင် နေခဲ့သော ခုနှစ် (မှ — အထိ)</label>
                  <input
                    value={editForm.stayPeriod}
                    onChange={(e) => setEdit({ stayPeriod: e.target.value })}
                    className={inp}
                  />
                </div>
                <div>
                  <label className={lbl}>လက်ရှိကျောင်းတိုက်-ကျောင်းဆောင်</label>
                  <input
                    value={editForm.currentMonastery}
                    onChange={(e) => setEdit({ currentMonastery: e.target.value })}
                    className={inp}
                  />
                </div>
                <div>
                  <label className={lbl}>အလုပ်/တာဝန် *</label>
                  <input
                    value={editForm.currentRoleOrMonastery}
                    onChange={(e) => setEdit({ currentRoleOrMonastery: e.target.value })}
                    className={inp}
                  />
                </div>
                <div>
                  <label className={lbl}>နိုင်ငံ</label>
                  <select
                    value={editForm.countryCode}
                    onChange={(e) => {
                      const code = e.target.value;
                      const found = COUNTRIES.find((c) => c.code === code);
                      setEdit({
                        countryCode: code,
                        countryName: code === "OTHER" ? editForm.countryName : found?.nameMm || "",
                      });
                    }}
                    className={inp}
                  >
                    {COUNTRIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.nameMm}
                      </option>
                    ))}
                  </select>
                  {editForm.countryCode === "OTHER" && (
                    <input
                      value={editForm.countryOther || editForm.countryName}
                      onChange={(e) =>
                        setEdit({ countryOther: e.target.value, countryName: e.target.value })
                      }
                      placeholder="နိုင်ငံအမည် ရေးပါ"
                      className={`${inp} mt-2`}
                    />
                  )}
                </div>
                <div>
                  <label className={lbl}>တိုင်းဒေသကြီး / ပြည်နယ်</label>
                  <input
                    value={editForm.region}
                    onChange={(e) => setEdit({ region: e.target.value })}
                    className={inp}
                  />
                </div>
                <div>
                  <label className={lbl}>မြို့နယ်</label>
                  <input
                    value={editForm.township}
                    onChange={(e) => setEdit({ township: e.target.value })}
                    className={inp}
                  />
                </div>
                <div>
                  <label className={lbl}>မြို့ *</label>
                  <input
                    value={editForm.city}
                    onChange={(e) => setEdit({ city: e.target.value })}
                    className={inp}
                  />
                </div>
                <div>
                  <label className={lbl}>ရွာ / ရပ်ကွက်</label>
                  <input
                    value={editForm.wardOrVillage}
                    onChange={(e) => setEdit({ wardOrVillage: e.target.value })}
                    className={inp}
                  />
                </div>
                <div>
                  <label className={lbl}>ဖုန်း (အဓိက) *</label>
                  <input
                    value={editForm.phonePrimary}
                    onChange={(e) => setEdit({ phonePrimary: toPhoneDigits(e.target.value) })}
                    className={`${inp} latin-nums`}
                  />
                </div>
                <div>
                  <label className={lbl}>ဖုန်း (ဒုတိယ)</label>
                  <input
                    value={editForm.phoneSecondary}
                    onChange={(e) => setEdit({ phoneSecondary: toPhoneDigits(e.target.value) })}
                    className={`${inp} latin-nums`}
                  />
                </div>
                <div>
                  <label className={lbl}>Viber</label>
                  <input
                    value={editForm.viber}
                    onChange={(e) => setEdit({ viber: toWesternDigits(e.target.value) })}
                    className={`${inp} latin-nums`}
                  />
                </div>
                <div>
                  <label className={lbl}>Telegram</label>
                  <input
                    value={editForm.telegram}
                    onChange={(e) => setEdit({ telegram: toWesternDigits(e.target.value) })}
                    className={`${inp} latin-nums`}
                  />
                </div>
                <div>
                  <label className={lbl}>Email</label>
                  <input
                    value={editForm.email}
                    onChange={(e) => setEdit({ email: toWesternDigits(e.target.value) })}
                    className={`${inp} latin-nums`}
                  />
                </div>
                <div>
                  <label className={lbl}>Facebook</label>
                  <input
                    value={editForm.facebook}
                    onChange={(e) => setEdit({ facebook: toWesternDigits(e.target.value) })}
                    className={`${inp} latin-nums`}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={lbl}>ဗဟန်း-ညောင်တုန်းနွယ်ဖွားထံ ပေးလိုသော စကား</label>
                  <textarea
                    rows={2}
                    value={editForm.messageToAlumni}
                    onChange={(e) => setEdit({ messageToAlumni: e.target.value })}
                    className={inp}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={lbl}>Admin မှတ်ချက် (Admin သာ မြင်ရမည်)</label>
                  <textarea
                    rows={2}
                    value={editForm.adminNote}
                    onChange={(e) => setEdit({ adminNote: e.target.value })}
                    className={inp}
                  />
                </div>
              </div>

              <div>
                <p className="text-sm font-bold text-stone-800">မြင်နိုင်ခွင့် ရွေးချယ်မှု</p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {(
                    [
                      ["hideContactsWeb", "ဆက်သွယ်ရန်အချက်အလက်များကို Web မှာ ဖုံးထားမည်"],
                      ["showWardWeb", "ရွာ / ရပ်ကွက် — Web မှာ ပြမည်"],
                      ["showPhonePrint", "ဖုန်း — Print စာအုပ်မှာ ပြမည်"],
                      ["showWardPrint", "ရွာ / ရပ်ကွက် — Print စာအုပ်မှာ ပြမည်"],
                    ] as Array<[keyof EditFormState, string]>
                  ).map(([key, label]) => (
                    <label key={key} className="flex items-center gap-2 text-sm text-stone-700">
                      <input
                        type="checkbox"
                        checked={Boolean(editForm[key])}
                        onChange={(e) => setEdit({ [key]: e.target.checked } as Partial<EditFormState>)}
                        className="h-4 w-4 accent-amber-800"
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  onClick={saveEdit}
                  disabled={editSaving}
                  className="rounded-xl bg-stone-900 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50"
                >
                  {editSaving ? "သိမ်းနေပါသည်…" : "သိမ်းဆည်းမည်"}
                </button>
                <button
                  onClick={() => {
                    setEditTarget(null);
                    setEditForm(null);
                  }}
                  className="rounded-xl border border-stone-300 px-5 py-2.5 text-sm font-bold"
                >
                  မလုပ်တော့
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
