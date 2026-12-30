"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Check, Trash2 } from "lucide-react";
import type { DuplicatePair, PairProfile } from "@/lib/duplicate-pairs";

// Admin review tab: same person possibly filled twice. Pairs are
// shown side by side; the admin deletes one side, marks the pair as
// two different people (never shown again), or skips for now.

const FIELDS: Array<[keyof PairProfile, string]> = [
  ["birthplace", "မွေးဇာတိ"],
  ["dormitory", "ကျောင်းဆောင်"],
  ["batchYearDisplay", "ရောက်နှစ်"],
  ["currentMonastery", "လက်ရှိကျောင်း"],
  ["township", "မြို့နယ်/မြို့"],
  ["region", "တိုင်း/ပြည်နယ်"],
  ["phone", "ဖုန်း"],
];

function ProfileCard({
  p,
  sameFields,
  onDelete,
  busy,
}: {
  p: PairProfile;
  sameFields: string[];
  onDelete: () => void;
  busy: boolean;
}) {
  const same = new Set(sameFields);
  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded bg-stone-100 px-2 py-0.5 font-mono text-xs font-bold">
          {p.alumniCode}
        </span>
        <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900">
          {p.profileStatus}
        </span>
        <span className="text-xs text-stone-500">
          {new Date(p.createdAt).toLocaleDateString("en-GB")}
        </span>
      </div>
      <h3
        className={`mt-2 text-lg font-bold text-stone-900 ${
          same.has("fullName") ? "rounded bg-amber-100 px-1" : ""
        }`}
      >
        {p.fullName}
      </h3>
      <dl className="mt-2 space-y-1 text-sm">
        {FIELDS.map(([key, label]) => {
          const value =
            key === "township" ? p.township || p.city : p[key];
          if (!value) return null;
          const highlight =
            same.has(key) || (key === "phone" && same.has("phone"));
          return (
            <div key={key} className="flex gap-2">
              <dt className="w-28 shrink-0 text-stone-500">{label}</dt>
              <dd
                className={`font-medium text-stone-800 ${
                  key === "phone" ? "latin-nums" : ""
                } ${highlight ? "rounded bg-amber-100 px-1" : ""}`}
              >
                {String(value)}
              </dd>
            </div>
          );
        })}
      </dl>
      {p.adminNote && (
        <p className="mt-2 rounded-xl bg-stone-50 p-2 text-xs text-stone-600">
          မှတ်ချက်: {p.adminNote}
        </p>
      )}
      <button
        onClick={onDelete}
        disabled={busy}
        className="mt-3 inline-flex items-center gap-1 rounded-xl bg-red-600 px-3 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50"
      >
        <Trash2 className="h-4 w-4" /> ဤတစ်ခုဖျက်မည်
      </button>
    </div>
  );
}

export default function DuplicateReview() {
  const [pairs, setPairs] = useState<DuplicatePair[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [tableReady, setTableReady] = useState(true);
  const [tierFilter, setTierFilter] = useState<
    "all" | "high" | "medium" | "low"
  >("medium");

  async function load() {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/duplicate-review");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "ဖွင့်လို့မရပါ");
      setPairs(data.pairs || []);
      if (data.autoRejected?.length) {
        setNotice(
          "အလိုအလျောက် ပယ်ထားသည်: " +
            data.autoRejected
              .map(
                (r: { alumniCode: string; fullName: string; keptCode: string }) =>
                  `[${r.alumniCode}] ${r.fullName} (${r.keptCode} နဲ့ တစ်ဦးတည်း)`
              )
              .join("၊ ")
        );
      }
      setTableReady(data.reviewTableReady !== false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "ဖွင့်လို့မရပါ");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const tierCounts = {
    all: pairs.length,
    high: pairs.filter((pr) => pr.tier === "high").length,
    medium: pairs.filter((pr) => pr.tier === "medium").length,
    low: pairs.filter((pr) => pr.tier === "low").length,
  };
  const visible = pairs.filter(
    (pr) =>
      !skipped.has(`${pr.a.id}|${pr.b.id}`) &&
      (tierFilter === "all" || pr.tier === tierFilter)
  );

  async function deleteOne(pair: DuplicatePair, target: PairProfile) {
    if (
      !window.confirm(
        `[${target.alumniCode}] ${target.fullName} ကို အပြီးဖျက်မှာ သေချာပါသလား?`
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/alumni", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "DELETE_ALUMNI", alumniId: target.id }),
      });
      const data = await res.json();
      if (res.status === 404) {
        // Already gone (deleted via another pair/tab) — drop the
        // stale pairs instead of showing an error.
        setNotice(
          `[${target.alumniCode}] ${target.fullName} က ဖျက်ပြီးသား ဖြစ်နေပါသည်။`
        );
        setPairs((prev) =>
          prev.filter((pr) => pr.a.id !== target.id && pr.b.id !== target.id)
        );
        return;
      }
      if (!res.ok) throw new Error(data.error || "ဖျက်လို့မရပါ");
      setNotice(`[${target.alumniCode}] ${target.fullName} ကို ဖျက်ပြီးပါပြီ။`);
      setPairs((prev) =>
        prev.filter((pr) => pr.a.id !== target.id && pr.b.id !== target.id)
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "ဖျက်လို့မရပါ");
    } finally {
      setBusy(false);
    }
  }

  async function markDifferent(pair: DuplicatePair) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/duplicate-review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "MARK_DIFFERENT",
          aId: pair.a.id,
          bId: pair.b.id,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "မှတ်လို့မရပါ");
      setNotice("လူနှစ်ယောက်အဖြစ် မှတ်ထားပြီးပါပြီ — ထပ်မပြတော့ပါ။");
      setPairs((prev) =>
        prev.filter(
          (pr) => !(pr.a.id === pair.a.id && pr.b.id === pair.b.id)
        )
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "မှတ်လို့မရပါ");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <p className="text-sm text-stone-600">စစ်ဆေးရန် အတွဲများ ရှာနေပါသည်…</p>;

  return (
    <div className="space-y-4">
      <p className="text-sm text-stone-600">
        တစ်ဦးတည်းက နှစ်နေရာဖြည့်ထားနိုင်တဲ့ အတွဲများ —{" "}
        <strong>{visible.length} တွဲ</strong>။ တူတဲ့အချက်တွေကို
        အဝါရောင်နဲ့ မှတ်ပြထားတယ်။
      </p>
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["medium", `🟠 တူတာများ (${tierCounts.medium})`],
            ["high", `🔴 အရမ်းတူ (${tierCounts.high})`],
            ["low", `🟡 အမည်တူ (${tierCounts.low})`],
            ["all", `အားလုံး (${tierCounts.all})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTierFilter(id)}
            className={`rounded-xl px-3 py-2 text-sm font-bold ${
              tierFilter === id
                ? "bg-stone-900 text-white"
                : "bg-white text-stone-700 ring-1 ring-stone-200 hover:bg-stone-100"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {!tableReady && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-900">
          "မတူဘူး" မှတ်ထားဖို့ PC မှာ npx prisma db push အရင် run ပေးပါ။
        </p>
      )}
      {notice && (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-900">
          {notice}
        </p>
      )}
      {error && (
        <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-900">
          {error}
        </p>
      )}
      {visible.length === 0 && (
        <p className="rounded-2xl border border-stone-200 bg-white p-6 text-center text-sm font-semibold text-stone-700">
          စစ်ဆေးရန် အတွဲ မရှိတော့ပါ။ 🎉
        </p>
      )}
      {visible.map((pair) => (
        <div
          key={`${pair.a.id}|${pair.b.id}`}
          className="rounded-2xl border border-stone-200 bg-stone-50 p-4"
        >
          <p className="mb-3 inline-flex items-center gap-1 rounded bg-red-100 px-2 py-1 text-xs font-bold text-red-800">
            <AlertTriangle className="h-3 w-3" />
            {pair.reasons.join(" · ")}
          </p>
          <div className="grid gap-3 md:grid-cols-2">
            <ProfileCard
              p={pair.a}
              sameFields={pair.sameFields}
              busy={busy}
              onDelete={() => deleteOne(pair, pair.a)}
            />
            <ProfileCard
              p={pair.b}
              sameFields={pair.sameFields}
              busy={busy}
              onDelete={() => deleteOne(pair, pair.b)}
            />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              onClick={() => markDifferent(pair)}
              disabled={busy}
              className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <Check className="h-4 w-4" /> ဒီအတိုင်းထားမည် (လူနှစ်ယောက်)
            </button>
            <button
              onClick={() =>
                setSkipped((prev) =>
                  new Set(prev).add(`${pair.a.id}|${pair.b.id}`)
                )
              }
              disabled={busy}
              className="rounded-xl bg-white px-3 py-2 text-sm font-bold text-stone-700 ring-1 ring-stone-200 hover:bg-stone-100 disabled:opacity-50"
            >
              နောက်မှ စစ်မယ်
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
