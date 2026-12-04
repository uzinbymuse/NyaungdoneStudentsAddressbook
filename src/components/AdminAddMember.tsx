// Admin adds ONE member directly (for alumni who cannot fill the form
// themselves). The member is created VERIFIED at once — no separate
// approval step — and the login PIN is automatic: the last 3 digits of
// their phone number, twice (e.g. phone ...456 -> PIN 456456). The admin
// tells the person that one rule; the member logs in with phone + that
// PIN. No expiry and no forced PIN change — the member can keep this PIN
// indefinitely, and can change it voluntarily on the Profile page.
//
// The visible fields mirror the register form's must-fill section
// (name, birthplace, country, region/township, dormitory, current
// monastery, phone); monk/lay, degree, batch year, role and the other
// contacts live in the optional section. Server validation follows the
// register API: monk/lay defaults to MONK, batch year and role may be
// empty.
"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, UserPlus } from "lucide-react";
import { COUNTRIES, MYANMAR_REGIONS, findCountryByTypedName } from "@/lib/mimu-locations";
import { isValidPhoneNumber, toPhoneDigits, toWesternDigits } from "@/lib/myanmar-utils";
import { DORMITORY_OTHER, fetchDormitoryNames } from "@/lib/dormitories";

const EMPTY_FORM = {
  monkOrLay: "MONK",
  fullName: "",
  birthplace: "",
  degreeName: "",
  batchYearDisplay: "",
  dormitory: DORMITORY_OTHER,
  dormitoryOther: "",
  countryCode: "MM",
  countryOther: "",
  region: "ရန်ကုန်တိုင်းဒေသကြီး",
  township: "ကမာရွတ်",
  townshipOther: "",
  city: "",
  wardOrVillage: "",
  currentMonastery: "",
  currentRoleOrMonastery: "",
  phonePrimary: "",
  phoneSecondary: "",
  viber: "",
  telegram: "",
  email: "",
  facebook: "",
};

interface AddResult {
  alumniCode: string;
  fullName: string;
  tempPin: string;
}

export default function AdminAddMember({ onAdded }: { onAdded?: () => void }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [dormitoryOptions, setDormitoryOptions] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [result, setResult] = useState<AddResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [showOptional, setShowOptional] = useState(false);

  useEffect(() => {
    fetchDormitoryNames().then((names) => {
      setDormitoryOptions(names);
      if (names.length > 0) {
        setForm((prev) =>
          prev.dormitory === DORMITORY_OTHER && !prev.dormitoryOther
            ? { ...prev, dormitory: names[0] }
            : prev
        );
      }
    });
  }, []);

  const isDomestic = form.countryCode === "MM";
  const otherCountryMatch =
    form.countryCode === "OTHER" ? findCountryByTypedName(form.countryOther) : undefined;
  const townships = MYANMAR_REGIONS[form.region] || [];

  // Live preview of the automatic PIN: last 3 digits of the phone, twice.
  const phoneDigits = toPhoneDigits(form.phonePrimary).replace(/\D/g, "");
  const autoPin =
    phoneDigits.length >= 3 ? phoneDigits.slice(-3) + phoneDigits.slice(-3) : "";

  function handleRegionChange(newRegion: string) {
    const nextTownships = MYANMAR_REGIONS[newRegion] || [];
    setForm((prev) => ({ ...prev, region: newRegion, township: nextTownships[0] || "", townshipOther: "" }));
  }

  function handleCountryChange(code: string) {
    if (code === "MM") {
      const first = MYANMAR_REGIONS["ရန်ကုန်တိုင်းဒေသကြီး"]?.[0] || "";
      setForm((prev) => ({
        ...prev,
        countryCode: code,
        region: "ရန်ကုန်တိုင်းဒေသကြီး",
        township: first,
        townshipOther: "",
        city: "",
      }));
    } else {
      setForm((prev) => ({ ...prev, countryCode: code, region: "", township: "", townshipOther: "" }));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setResult(null);

    if (!isValidPhoneNumber(form.phonePrimary)) {
      setError("ဖုန်းနံပါတ် (အဓိက) မှာ ဂဏန်းများသာ ထည့်သွင်းပါ။ ဥပမာ - 09...");
      return;
    }
    if (form.phoneSecondary.trim() && !isValidPhoneNumber(form.phoneSecondary)) {
      setError("ဖုန်း (အရန်) မှာ ဂဏန်းများသာ ထည့်သွင်းပါ။");
      return;
    }

    const finalDorm = form.dormitory === DORMITORY_OTHER ? form.dormitoryOther : form.dormitory;
    // "အခြား" township is stored as the typed name, never the word itself.
    const finalTownship =
      form.township === "အခြား" ? form.townshipOther.trim() : form.township;

    setBusy(true);
    try {
      const res = await fetch("/api/admin/add-member", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: form.fullName,
          monkOrLay: form.monkOrLay,
          degreeName: form.degreeName,
          batchYearDisplay: form.batchYearDisplay,
          dormitory: finalDorm,
          birthplace: form.birthplace,
          countryCode: form.countryCode,
          countryOther: form.countryOther,
          region: form.region,
          townshipOrCity: isDomestic ? finalTownship : form.city,
          wardOrVillage: form.wardOrVillage,
          currentMonastery: form.currentMonastery,
          currentRoleOrMonastery: form.currentRoleOrMonastery,
          phonePrimary: form.phonePrimary,
          phoneSecondary: form.phoneSecondary,
          viber: form.viber,
          telegram: form.telegram,
          email: form.email,
          facebook: form.facebook,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "ထည့်သွင်းရာတွင် အမှားအယွင်း ဖြစ်ပွားပါသည်။");
        return;
      }
      setResult(data as AddResult);
      setForm(EMPTY_FORM);
      onAdded?.();
    } catch {
      setError("ချိတ်ဆက်မှု အမှားအယွင်း ဖြစ်ပွားပါသည်။");
    } finally {
      setBusy(false);
    }
  }

  const inputCls =
    "mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm";
  const labelCls = "block text-sm font-semibold text-stone-800";
  const req = <span className="text-red-600">*</span>;

  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-6">
      <div className="flex items-center gap-2">
        <UserPlus className="h-5 w-5 text-amber-800" />
        <h2 className="text-lg font-bold text-stone-900">တစ်ဦးချင်း ထည့်သွင်းရန်</h2>
      </div>
      <p className="mt-1 text-xs leading-relaxed text-stone-600">
        ကိုယ်တိုင် စာရင်းမဖြည့်တတ်တဲ့သူကို Admin က တစ်ခါတည်း ဖြည့်ပေးရန်။
        ဖြည့်ပြီးတာနဲ့ <strong>VERIFIED</strong> အတိုင်း တိုက်ရိုက်ရောက်မယ် —
        သပ်သပ် approve လုပ်စရာ မလိုပါ။ Login PIN က ဖုန်းနံပါတ်ရဲ့{" "}
        <strong>နောက်ဆုံး ၃ လုံး နှစ်ကြိမ်</strong> အလိုအလျောက် ဖြစ်မယ်
        (ဥပမာ - ဖုန်း ...456 ဆို PIN 456456)။ သူ့ကို ဖုန်းနံပါတ် + ဒီ PIN နဲ့
        Login ဝင်လို့ ရကြောင်း ပြောပေးပါ — <strong>သက်တမ်း မရှိပါ</strong>,
        PIN အသစ် ပြောင်းစရာ မလိုဘဲ ဒီ PIN နဲ့ပဲ ဆက်သုံးနိုင်ပါတယ် (ပြောင်းချင်ရင်
        သူ့ဘာသာ Profile စာမျက်နှာမှာ ပြောင်းနိုင်ပါတယ်)။
      </p>

      {error && (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800">
          {error}
        </div>
      )}

      {result && (
        <div className="mt-4 rounded-xl border border-green-200 bg-green-50 p-4 text-sm">
          <p className="font-bold text-green-900">
            {result.fullName} ({result.alumniCode}) ထည့်ပြီးပါပြီ — VERIFIED
            ဖြစ်ပြီးသားပါ။
          </p>
          <p className="mt-2 text-stone-700">
            Login PIN:{" "}
            <strong className="latin-nums text-base text-stone-900">
              {result.tempPin}
            </strong>{" "}
            — သူ့ကို ဒီ PIN နဲ့ Login ဝင်ခိုင်းပါ။ သက်တမ်း မရှိပါ — PIN အသစ်
            ပြောင်းစရာ မလိုဘဲ ဒီ PIN နဲ့ပဲ ဆက်သုံးနိုင်ပါတယ်။
          </p>
          <button
            onClick={() => setResult(null)}
            className="mt-3 rounded-xl bg-stone-900 px-4 py-2 text-sm font-bold text-white hover:bg-stone-800"
          >
            နောက်တစ်ဦး ထည့်ရန်
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={labelCls}>အမည် {req}</label>
            <input
              type="text"
              required
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              placeholder="အမည် (ဘွဲ့အမည် / လက်ရှိ အခေါ်အမည်)"
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>မွေးဇာတိမြို့ {req}</label>
            <input
              type="text"
              required
              value={form.birthplace}
              onChange={(e) => setForm({ ...form, birthplace: e.target.value })}
              placeholder="ဥပမာ - အရာတော်၊ မုံရွာ"
              className={inputCls}
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={labelCls}>လက်ရှိ နေထိုင်သော နိုင်ငံ {req}</label>
            <select
              value={form.countryCode}
              onChange={(e) => handleCountryChange(e.target.value)}
              className={inputCls}
            >
              {COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.nameMm} ({c.nameEn})
                </option>
              ))}
            </select>
            {form.countryCode === "OTHER" && (
              <>
                <input
                  type="text"
                  required
                  value={form.countryOther}
                  onChange={(e) => setForm({ ...form, countryOther: e.target.value })}
                  placeholder="နိုင်ငံအမည် ရေးပါ"
                  className={`${inputCls} mt-2`}
                />
                {otherCountryMatch && otherCountryMatch.code !== "OTHER" && (
                  <p className="mt-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                    {otherCountryMatch.nameMm} က စာရင်းထဲမှာ ရှိပြီးသားပါ —{" "}
                    {otherCountryMatch.nameMm} အဖြစ် မှတ်သားပါမယ်။ အပေါ်က
                    စာရင်းကနေ ရွေးလိုက်ပါ။
                  </p>
                )}
              </>
            )}
          </div>
          {isDomestic ? (
            <>
              <div>
                <label className={labelCls}>တိုင်းဒေသကြီး / ပြည်နယ် {req}</label>
                <select
                  value={form.region}
                  onChange={(e) => handleRegionChange(e.target.value)}
                  className={inputCls}
                >
                  {Object.keys(MYANMAR_REGIONS).map((reg) => (
                    <option key={reg} value={reg}>
                      {reg}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>မြို့နယ်/မြို့ {req}</label>
                <select
                  value={form.township}
                  onChange={(e) => setForm({ ...form, township: e.target.value })}
                  className={inputCls}
                >
                  {townships.map((ts) => (
                    <option key={ts} value={ts}>
                      {ts}
                    </option>
                  ))}
                </select>
                {form.township === "အခြား" && (
                  <input
                    type="text"
                    required
                    value={form.townshipOther}
                    onChange={(e) => setForm({ ...form, townshipOther: e.target.value })}
                    placeholder="မြို့နယ်/မြို့ အမည် ရေးပါ"
                    className={`${inputCls} mt-2`}
                  />
                )}
              </div>
            </>
          ) : (
            <>
              <div>
                <label className={labelCls}>တိုင်းဒေသကြီး / ပြည်နယ်</label>
                <input
                  type="text"
                  value={form.region}
                  onChange={(e) => setForm({ ...form, region: e.target.value })}
                  placeholder="ဥပမာ - Bangkok / California"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>မြို့နယ်/မြို့ {req}</label>
                <input
                  type="text"
                  required
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  placeholder="လက်ရှိ နေထိုင်သော မြို့နယ် / မြို့"
                  className={inputCls}
                />
              </div>
            </>
          )}
          <div>
            <label className={labelCls}>နေခဲ့ဖူးသည့် ကျောင်းဆောင် {req}</label>
            <select
              value={form.dormitory}
              onChange={(e) => setForm({ ...form, dormitory: e.target.value })}
              className={inputCls}
            >
              {[...dormitoryOptions, DORMITORY_OTHER].map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            {form.dormitory === DORMITORY_OTHER && (
              <input
                type="text"
                required
                value={form.dormitoryOther}
                onChange={(e) => setForm({ ...form, dormitoryOther: e.target.value })}
                placeholder="ကျောင်းဆောင်အမည် ရေးပါ"
                className={`${inputCls} mt-2`}
              />
            )}
          </div>
          <div>
            <label className={labelCls}>သီတင်းသုံးရာကျောင်း {req}</label>
            <input
              type="text"
              required
              value={form.currentMonastery}
              onChange={(e) => setForm({ ...form, currentMonastery: e.target.value })}
              placeholder="လက်ရှိ သီတင်းသုံးနေသော ကျောင်းတိုက် (သို့) နေရာ"
              className={inputCls}
            />
          </div>
        </div>

        <div>
          <label className={labelCls}>ဖုန်းနံပါတ် (အဓိက) {req}</label>
          <input
            type="tel"
            inputMode="tel"
            required
            value={form.phonePrimary}
            onChange={(e) => setForm({ ...form, phonePrimary: toPhoneDigits(e.target.value) })}
            placeholder="ဥပမာ - 09..."
            className={`${inputCls} latin-nums`}
          />
          {autoPin && (
            <p className="mt-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
              ယာယီ PIN (အလိုအလျောက်):{" "}
              <span className="latin-nums text-sm">{autoPin}</span> — ဖုန်းနံပါတ်ရဲ့
              နောက်ဆုံး ၃ လုံး နှစ်ကြိမ်
            </p>
          )}
        </div>

        {/* Collapsible Optional Section — same as the register form:
            only the must-fill fields stay visible above; everything
            optional lives here, collapsed by default. */}
        <section className="rounded-2xl border border-stone-200 bg-stone-50">
          <button
            type="button"
            onClick={() => setShowOptional(!showOptional)}
            className="flex w-full items-center justify-between px-4 py-3 text-left"
            aria-expanded={showOptional}
          >
            <div>
              <div className="text-sm font-bold text-stone-900">
                ဖြည့်စွက်လိုက ဖြည့်ရန် (ရွေးချယ်)
              </div>
              <div className="text-xs text-stone-600">
                ရဟန်း/လူ၊ အတန်း၊ ကျောင်းသို့ရောက်သည့် ခုနှစ်၊ အလုပ်/တာဝန်၊
                ရွာ/ရပ်ကွက်၊ ဖုန်း (အရန်)၊ Viber/Telegram/အီးမေးလ်/Facebook
              </div>
            </div>
            <span className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 shadow-xs">
              {showOptional ? (
                <>
                  <span>ခေါက်သိမ်းမည်</span>
                  <ChevronUp className="h-4 w-4" />
                </>
              ) : (
                <>
                  <span>ဖွင့်ကြည့်မည်</span>
                  <ChevronDown className="h-4 w-4" />
                </>
              )}
            </span>
          </button>

          {showOptional && (
            <div className="grid gap-4 rounded-b-2xl border-t border-stone-200 bg-white p-4 sm:grid-cols-2">
              <div>
                <label className={labelCls}>ရဟန်း/လူ</label>
                <select
                  value={form.monkOrLay}
                  onChange={(e) => setForm({ ...form, monkOrLay: e.target.value })}
                  className={inputCls}
                >
                  <option value="MONK">ရဟန်း</option>
                  <option value="LAY">လူ</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>အမြင့်ဆုံး သင်ယူ/အောင်ခဲ့သည့် အတန်း</label>
                <input
                  type="text"
                  value={form.degreeName}
                  onChange={(e) => setForm({ ...form, degreeName: e.target.value })}
                  placeholder="ဥပမာ - ကျမ်းပြီး၊ ကျမ်းစွဲ၊ အကြီးတန်း"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>ကျောင်းသို့ရောက်သည့် ခုနှစ်</label>
                <input
                  type="text"
                  value={form.batchYearDisplay}
                  onChange={(e) => setForm({ ...form, batchYearDisplay: e.target.value })}
                  placeholder="ဥပမာ - ၁၃၆၅ (သို့) မမှတ်မိ"
                  className={`${inputCls} latin-nums`}
                />
              </div>
              <div>
                <label className={labelCls}>အလုပ်/တာဝန်</label>
                <input
                  type="text"
                  value={form.currentRoleOrMonastery}
                  onChange={(e) => setForm({ ...form, currentRoleOrMonastery: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>ရွာ/ရပ်ကွက်</label>
                <input
                  type="text"
                  value={form.wardOrVillage}
                  onChange={(e) => setForm({ ...form, wardOrVillage: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>ဖုန်း (အရန်)</label>
                <input
                  type="tel"
                  inputMode="tel"
                  value={form.phoneSecondary}
                  onChange={(e) => setForm({ ...form, phoneSecondary: toPhoneDigits(e.target.value) })}
                  className={`${inputCls} latin-nums`}
                />
              </div>
              <div>
                <label className={labelCls}>Viber</label>
                <input
                  type="text"
                  value={form.viber}
                  onChange={(e) => setForm({ ...form, viber: toWesternDigits(e.target.value) })}
                  className={`${inputCls} latin-nums`}
                />
              </div>
              <div>
                <label className={labelCls}>Telegram</label>
                <input
                  type="text"
                  value={form.telegram}
                  onChange={(e) => setForm({ ...form, telegram: toWesternDigits(e.target.value) })}
                  className={`${inputCls} latin-nums`}
                />
              </div>
              <div>
                <label className={labelCls}>အီးမေးလ်</label>
                <input
                  type="text"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: toWesternDigits(e.target.value) })}
                  className={`${inputCls} latin-nums`}
                />
              </div>
              <div>
                <label className={labelCls}>Facebook</label>
                <input
                  type="text"
                  value={form.facebook}
                  onChange={(e) => setForm({ ...form, facebook: toWesternDigits(e.target.value) })}
                  className={`${inputCls} latin-nums`}
                />
              </div>
            </div>
          )}
        </section>

        <button
          type="submit"
          disabled={busy}
          className="rounded-xl bg-amber-800 px-5 py-2.5 text-sm font-bold text-white hover:bg-amber-900 disabled:opacity-50"
        >
          {busy ? "ထည့်သွင်းနေပါသည်…" : "ထည့်သွင်းမည် (VERIFIED အတိုင်း)"}
        </button>
      </form>
    </div>
  );
}
