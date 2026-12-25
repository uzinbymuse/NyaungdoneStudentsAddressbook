"use client";

import { useState } from "react";
import { MYANMAR_REGIONS } from "@/lib/mimu-locations";
import { dedupeAddressParts } from "@/lib/myanmar-utils";
import type { DirectoryItem } from "@/lib/directory-query";
import { Mail, MapPin, Phone, Search, UserCheck, AlertCircle } from "lucide-react";

// Client part of /directory: filters + result cards. The server page
// renders the first results with the HTML, so there is no loading
// spinner on arrival — this state only changes on a new search.
export default function DirectoryClient({
  initialResults,
  initialTotal = 0,
  initialDormitoryOptions,
  initialError = "",
}: {
  initialResults: DirectoryItem[];
  initialTotal?: number;
  initialDormitoryOptions: string[];
  initialError?: string;
}) {
  const [results, setResults] = useState<DirectoryItem[]>(initialResults);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(initialError);
  const [q, setQ] = useState("");
  const [batch, setBatch] = useState("");
  const [dormitory, setDormitory] = useState("");
  const [scope, setScope] = useState("");
  const [region, setRegion] = useState("");
  const [sort, setSort] = useState("name");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(initialTotal);
  const [pageSize, setPageSize] = useState(50);

  // Dormitory filter options come from the database (admin-managed),
  // loaded once by the server page. An empty list is fine — the filter
  // then offers only "အားလုံး".
  const dormitoryOptions = initialDormitoryOptions;

  async function fetchDirectory(pageArg = 1) {
    setLoading(true);
    setError("");
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (batch) params.set("batch", batch);
    if (dormitory) params.set("dormitory", dormitory);
    if (scope) params.set("scope", scope);
    if (region) params.set("region", region);
    if (sort !== "name") params.set("sort", sort);
    if (pageArg > 1) params.set("page", String(pageArg));

    try {
      const res = await fetch(`/api/directory?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "ဝင်ရောက်ကြည့်ရှုခွင့် မရှိပါ။");
        setResults([]);
        setTotal(0);
      } else {
        setResults(data.results || []);
        setTotal(data.total ?? (data.results || []).length);
        setPage(data.page ?? pageArg);
        setPageSize(data.pageSize ?? 50);
      }
    } catch {
      setError("ချိတ်ဆက်မှု အမှားအယွင်း ဖြစ်ပွားပါသည်။");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-stone-900">ဗဟန်း-ညောင်တုန်းနွယ်ဖွား ရှာဖွေရန်</h1>
            <p className="mt-1 text-sm text-stone-600">
              အတည်ပြုပြီးသား ဗဟန်း-ညောင်တုန်းနွယ်ဖွားသာ ကြည့်နိုင်သော စာရင်း (နာမည် အက္ခရာစဉ်ဖြင့် တစ်မျက်နှာ ၅၀ ဦး)
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
            <UserCheck className="h-4 w-4" />
            <span>Verified Members Only</span>
          </div>
        </div>

        {/* Search Filters */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            fetchDirectory();
          }}
          className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-6"
        >
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="အမည် / ဘွဲ့ / ID (ND-...)"
            className="rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm lg:col-span-2"
          />
          <input
            type="text"
            value={batch}
            onChange={(e) => setBatch(e.target.value)}
            placeholder="ခုနှစ် (ဥပမာ ၁၃၆၈)"
            className="rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm"
          />
          <select
            value={dormitory}
            onChange={(e) => setDormitory(e.target.value)}
            className="rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm"
          >
            <option value="">ကျောင်းဆောင်အားလုံး</option>
            {dormitoryOptions.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <select
            value={scope}
            onChange={(e) => {
              setScope(e.target.value);
              // The region filter only applies to domestic members.
              if (e.target.value !== "domestic") setRegion("");
            }}
            className="rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm"
          >
            <option value="">အားလုံး</option>
            <option value="domestic">ပြည်တွင်း</option>
            <option value="international">ပြည်ပ</option>
          </select>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-800 px-4 py-2.5 text-sm font-bold text-white hover:bg-amber-900"
          >
            <Search className="h-4 w-4" />
            <span>ရှာမည်</span>
          </button>
        </form>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
            aria-label="စဉ်ပုံစံ"
          >
            <option value="name">နာမည် အက္ခရာစဉ်</option>
            <option value="dormitory">ကျောင်းဆောင်အလိုက်</option>
            <option value="year">ကျောင်းရောက်နှစ် အစဉ်</option>
          </select>
          {scope === "domestic" && (
            <select
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">တိုင်းဒေသကြီး / ပြည်နယ်အားလုံး</option>
              {Object.keys(MYANMAR_REGIONS).map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {error && (
        <div className="mt-6 flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-6 text-amber-900">
          <AlertCircle className="mt-0.5 h-6 w-6 shrink-0" />
          <div>
            <p className="font-bold">{error}</p>
            <p className="mt-1 text-sm">
              သင့်အကောင့်ကို Admin မှ စစ်ဆေးအတည်ပြုပြီးမှသာ Directory ကို ဝင်ရောက်ကြည့်ရှုနိုင်ပါမည်။
            </p>
          </div>
        </div>
      )}

      {loading ? (
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs"
            >
              <div className="flex items-start justify-between">
                <div className="space-y-2">
                  <div className="h-4 w-20 animate-pulse rounded bg-stone-200" />
                  <div className="h-6 w-48 animate-pulse rounded bg-stone-200" />
                  <div className="h-4 w-32 animate-pulse rounded bg-stone-100" />
                </div>
                <div className="h-6 w-14 animate-pulse rounded-full bg-amber-100" />
              </div>
              <div className="mt-5 space-y-2">
                <div className="h-4 w-3/4 animate-pulse rounded bg-stone-100" />
                <div className="h-4 w-2/3 animate-pulse rounded bg-stone-100" />
                <div className="h-4 w-1/2 animate-pulse rounded bg-stone-100" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {results.map((item) => (
            <div
              key={item.id}
              className="flex flex-col justify-between rounded-2xl border border-stone-200 bg-white p-6 shadow-xs"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-block rounded-md bg-stone-100 px-2 py-0.5 text-xs font-mono font-semibold text-stone-600">
                      {item.alumniCode}
                    </span>
                    <h2 className="mt-1 text-lg font-bold text-stone-900">{item.fullName}</h2>
                    {item.formerName && (
                      <p className="text-xs text-stone-500">ယခင်အမည်: {item.formerName}</p>
                    )}
                    {(item.degreeName || item.birthplace) && (
                      <p className="text-sm font-medium text-amber-900">
                        {item.degreeName}
                        {item.degreeName && item.birthplace ? " · " : ""}
                        {item.birthplace ? `မွေးဇာတိ: ${item.birthplace}` : ""}
                      </p>
                    )}
                  </div>
                  <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">
                    {item.batchYearDisplay}
                  </span>
                </div>

                <div className="mt-4 space-y-1.5 text-sm text-stone-700">
                  <p>
                    <strong>ကျောင်းဆောင်:</strong> {item.dormitory}
                    {item.stayPeriod ? ` (${item.stayPeriod})` : ""}
                  </p>
                  {item.currentMonastery ? (
                    <p>
                      <strong>လက်ရှိကျောင်းတိုက်:</strong> {item.currentMonastery}
                    </p>
                  ) : null}
                  <p>
                    <strong>အလုပ်/တာဝန်:</strong> {item.currentRoleOrMonastery}
                  </p>
                  <p className="flex items-start gap-1.5">
                    <MapPin className="mt-1 h-4 w-4 shrink-0 text-stone-500" />
                    <span>
                      {dedupeAddressParts([
                        item.countryName,
                        item.region,
                        item.township,
                        item.city,
                        item.wardOrVillage,
                      ]).join(" · ")}
                    </span>
                  </p>

                  {item.phoneDisplay && (
                    <p className="flex items-center gap-1.5">
                      <Phone className="h-4 w-4 shrink-0 text-stone-500" />
                      <span className="latin-nums">{item.phoneDisplay}</span>
                    </p>
                  )}

                  {(item.viber || item.telegram) && (
                    <p className="text-xs text-stone-600 latin-nums">
                      {item.viber ? `Viber: ${item.viber}` : ""}{" "}
                      {item.telegram ? `Telegram: ${item.telegram}` : ""}
                    </p>
                  )}

                  {item.email && (
                    <p className="flex items-center gap-1.5 text-xs text-stone-600 latin-nums">
                      <Mail className="h-3.5 w-3.5" />
                      <span>{item.email}</span>
                    </p>
                  )}

                  {item.messageToAlumni && (
                    <p className="mt-2 rounded-xl bg-stone-50 p-3 text-xs italic text-stone-600">
                      “{item.messageToAlumni}”
                    </p>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && !error && total > pageSize && (
        <div className="mt-6 flex items-center justify-center gap-3">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => fetchDirectory(page - 1)}
            className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-40"
          >
            ← အရင်မျက်နှာ
          </button>
          <span className="text-sm text-stone-600">
            မျက်နှာ <span className="latin-nums">{page}</span> /{" "}
            <span className="latin-nums">{Math.ceil(total / pageSize)}</span> (စုစုပေါင်း{" "}
            <span className="latin-nums">{total}</span> ဦး)
          </span>
          <button
            type="button"
            disabled={page >= Math.ceil(total / pageSize)}
            onClick={() => fetchDirectory(page + 1)}
            className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-40"
          >
            နောက်မျက်နှာ →
          </button>
        </div>
      )}

      {!loading && !error && results.length === 0 && (
        <div className="mt-8 rounded-2xl border border-stone-200 bg-white p-8 text-center text-stone-500">
          ရှာဖွေမှုနှင့် ကိုက်ညီသော ဗဟန်း-ညောင်တုန်းနွယ်ဖွား မတွေ့ရှိပါ။
        </div>
      )}

      <p className="mt-8 text-center text-sm text-stone-600">
        Web / Print လိပ်စာစာအုပ်အတွက် အကြံပေးရန်၊ လိုအပ်ချက် အသိပေးရန် ရှိပါက Admin Telegram:{" "}
        <a
          href="https://t.me/upanna"
          target="_blank"
          rel="noreferrer"
          className="font-bold text-amber-800 underline"
        >
          @upanna
        </a>{" "}
        သို့ ဆက်သွယ်ပေးပါ။
      </p>
    </div>
  );
}
