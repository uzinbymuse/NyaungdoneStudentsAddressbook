"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { COUNTRIES, MYANMAR_REGIONS, findCountryByTypedName } from "@/lib/mimu-locations";
import { isValidPhoneNumber, toPhoneDigits, toWesternDigits } from "@/lib/myanmar-utils";
import { DORMITORY_OTHER, fetchDormitoryNames } from "@/lib/dormitories";
import { BookOpen, CheckCircle2, ChevronDown, ChevronUp, Eye, EyeOff, Lock } from "lucide-react";

export default function RegisterPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showOptional, setShowOptional] = useState(false);
  // "မိတ်ဆွေအတွက် ဖြည့်ပေးရန်" mode (?for=friend): no password field —
  // the PIN is auto-set to the phone's last 3 digits twice, and login
  // opens only after admin approval (2026-12-27).
  const [forFriend, setForFriend] = useState(false);
  const [success, setSuccess] = useState(false);
  useEffect(() => {
    setForFriend(new URLSearchParams(window.location.search).get("for") === "friend");
  }, []);
  const [phoneAlreadyRegistered, setPhoneAlreadyRegistered] = useState(false);

  // When the main phone is filled: if this number already has a form
  // (VERIFIED / PENDING / NEEDS_CORRECTION), warn that there is no need
  // to fill the form again. Warning only — the server still rejects a
  // duplicate phone at submit. Reuses the public membership check,
  // which already answers exactly this question.
  async function checkPhoneAlreadyRegistered() {
    const phone = form.phonePrimary;
    if (!isValidPhoneNumber(phone)) {
      setPhoneAlreadyRegistered(false);
      return;
    }
    try {
      const res = await fetch("/api/check-membership", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      });
      const data = await res.json();
      setPhoneAlreadyRegistered(res.ok && data.status && data.status !== "NOT_FOUND");
    } catch {
      setPhoneAlreadyRegistered(false);
    }
  }

  const [form, setForm] = useState({
    monkOrLay: "MONK",
    fullName: "",
    formerName: "",
    birthplace: "",
    degreeName: "",
    batchYearDisplay: "",
    batchYearApprox: false,
    dormitory: DORMITORY_OTHER,
    dormitoryOther: "",
    stayPeriod: "",
    countryCode: "MM",
    countryOther: "",
    region: "ရန်ကုန်တိုင်းဒေသကြီး",
    township: "ကမာရွတ်",
    townshipOther: "",
    city: "",
    wardOrVillage: "",
    currentRoleOrMonastery: "",
    currentMonastery: "",
    messageToAlumni: "",
    phonePrimary: "",
    phoneSecondary: "",
    viber: "",
    telegram: "",
    email: "",
    facebook: "",
    password: "",
    adminNote: "",
  });

  const isDomestic = form.countryCode === "MM";
  // A known country typed into the "အခြား" box (e.g. မြန်မာ / Myanmar):
  // warn now, and the submit + server both store it under its real code.
  const otherCountryMatch =
    form.countryCode === "OTHER" ? findCountryByTypedName(form.countryOther) : undefined;
  const townships = MYANMAR_REGIONS[form.region] || [];

  const [dormitoryOptions, setDormitoryOptions] = useState<string[]>([]);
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

  function handleRegionChange(newRegion: string) {
    const nextTownships = MYANMAR_REGIONS[newRegion] || [];
    setForm((prev) => ({
      ...prev,
      region: newRegion,
      township: nextTownships[0] || "",
      townshipOther: "",
    }));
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
      setForm((prev) => ({
        ...prev,
        countryCode: code,
        region: "",
        township: "",
        townshipOther: "",
      }));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (phoneAlreadyRegistered) {
      setError(
        "ဤဖုန်းနံပါတ်ဖြင့် ဖြည့်သွင်းပြီးသား ဖြစ်ပါသည်။ ထပ်ဖြည့်စရာ မလိုပါ။"
      );
      return;
    }

    // Phone boxes hold numbers only: reject text before anything is sent
    // (the server enforces the same rule).
    if (!isValidPhoneNumber(form.phonePrimary)) {
      setError("ဖုန်းနံပါတ် (အဓိက) မှာ ဂဏန်းများသာ ထည့်သွင်းပါ။ ဥပမာ - 09...");
      return;
    }
    if (form.phoneSecondary.trim() && !isValidPhoneNumber(form.phoneSecondary)) {
      setError("ဖုန်း (အရန်) မှာ ဂဏန်းများသာ ထည့်သွင်းပါ။");
      return;
    }

    // A known country typed into the "အခြား" box is sent under its real
    // code, so it can never be stored as a stray "other" record.
    const otherMatch =
      form.countryCode === "OTHER" ? findCountryByTypedName(form.countryOther) : undefined;
    const resolvedCountryCode =
      otherMatch && otherMatch.code !== "OTHER" ? otherMatch.code : form.countryCode;

    setLoading(true);

    const finalDorm = form.dormitory === DORMITORY_OTHER ? form.dormitoryOther : form.dormitory;
    // "အခြား" township is stored as the typed name, never the word itself.
    const finalTownship =
      form.township === "အခြား" ? form.townshipOther.trim() : form.township;

    try {
      const res = await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          forFriend,
          password: forFriend ? "" : form.password,
          countryCode: resolvedCountryCode,
          countryOther: otherMatch && otherMatch.code !== "OTHER" ? "" : form.countryOther,
          dormitory: finalDorm || "",
          township: finalTownship,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "စာရင်းသွင်းရာတွင် အမှားအယွင်း ဖြစ်ပွားပါသည်။");
        setLoading(false);
        return;
      }
      // No auto-login: PENDING members log in only after admin
      // approval. Show the confirmation panel instead.
      setSuccess(true);
      setLoading(false);
      window.scrollTo({ top: 0 });
    } catch {
      setError("ချိတ်ဆက်မှု အမှားအယွင်း ဖြစ်ပွားပါသည်။");
      setLoading(false);
    }
  }

  if (success) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        <div className="rounded-3xl border border-emerald-200 bg-white p-6 text-center shadow-sm sm:p-10">
          <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-600" />
          <h1 className="mt-4 text-2xl font-bold text-stone-900">
            စာရင်းသွင်းပြီးပါပြီ
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-base leading-relaxed text-stone-700">
            {forFriend
              ? "မိတ်ဆွေ၏ အချက်အလက်များကို လက်ခံရရှိပါပြီ။ Admin အတည်ပြုပြီးမှ မိတ်ဆွေ Login ဝင်နိုင်ပါမည်။ Login PIN မှာ ဖုန်းနံပါတ်၏ နောက်ဆုံး ၃ လုံးကို နှစ်ကြိမ် ဖြစ်ကြောင်း မိတ်ဆွေကို အသိပေးပါ။"
              : "အချက်အလက်များကို လက်ခံရရှိပါပြီ။ Admin အတည်ပြုပြီးမှ Login ဝင်နိုင်ပါမည်။"}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <a
              href="/"
              className="inline-flex items-center justify-center rounded-xl bg-amber-800 px-6 py-3 text-base font-bold text-white hover:bg-amber-900"
            >
              မူလစာမျက်နှာသို့
            </a>
            {forFriend && (
              <a
                href="/register?for=friend"
                className="inline-flex items-center justify-center rounded-xl border-2 border-amber-800 bg-white px-6 py-3 text-base font-bold text-amber-900 hover:bg-amber-50"
              >
                နောက်တစ်ဦး ဖြည့်ပေးရန်
              </a>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <div className="rounded-3xl border border-amber-200 bg-white p-6 shadow-sm sm:p-10">
        <img
          src="/logo.png"
          alt="ပါဠိတက္ကသိုလ် ညောင်တုန်းကျောင်းတိုက် လိုဂို"
          className="h-24 w-auto object-contain"
        />
        <h1 className="mt-4 text-2xl font-bold text-stone-900 sm:text-3xl">
          {forFriend
            ? "မိတ်ဆွေအတွက် ဖြည့်ပေးရန် ဖောင်"
            : "ဗဟန်း-ညောင်တုန်းနွယ်ဖွား စာရင်းသွင်းရန် ဖောင်"}
        </h1>
        {forFriend && (
          <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-900">
            မိတ်ဆွေ၏ အချက်အလက်များကို ဖြည့်ပေးပါ။ Login PIN ကို ဖုန်းနံပါတ်၏
            နောက်ဆုံး ၃ လုံးကို နှစ်ကြိမ် (ဥပမာ - 456456) အလိုအလျောက်
            သတ်မှတ်ပေးပါမည်။ Admin အတည်ပြုပြီးမှ မိတ်ဆွေ Login
            ဝင်နိုင်ပါမည်။
          </p>
        )}
        <p className="mt-2 text-base text-stone-600">
          ပါဠိတက္ကသိုလ် ညောင်တုန်းကျောင်းတိုက် ဗဟန်း-ညောင်တုန်းနွယ်ဖွား အချင်းချင်း ဆက်သွယ်နိုင်ရန်နှင့် လိပ်စာစာအုပ် ထုတ်ဝေနိုင်ရန် ဖြည့်သွင်းပေးပါ။
        </p>

        <p className="mt-2 text-sm font-semibold text-red-700">
          (*) သင်္ကေတ ပြထားသော အကွက်များကိုသာ မဖြစ်မနေ ဖြည့်ပေးပါဘုရား
        </p>

        <div className="mt-4 flex items-start gap-3 rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900">
          <BookOpen className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            ဘွဲ့၊ မွေးဇာတိမြို့၊ လိပ်စာ၊ သီတင်းသုံးရာကျောင်း၊ ဖုန်းနံပါတ် များကိုသာ Print AddressBook (လိပ်စာစာအုပ်) တွင် ထည့်သွင်းပါမည်။
          </div>
        </div>

        {error && (
          <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-8 space-y-8">
          {/* Mandatory Section */}
          <section className="space-y-4 rounded-2xl border border-amber-200 bg-amber-50/30 p-5 sm:p-6">
            <h2 className="border-b border-amber-200 pb-2 text-xl font-bold text-amber-900">
              မဖြစ်မနေ ဖြည့်သွင်းရမည့် အချက်အလက်များ
            </h2>

            <div>
              <label className="block text-base font-semibold text-stone-800">
                အမည် (ဘွဲ့အမည် / လက်ရှိ အခေါ်အမည်) <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                required
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                placeholder="ဥပမာ - အရှင်ဥတ္တမ (သို့မဟုတ်) ဦးဥတ္တမ"
                className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-base"
              />
            </div>

            <div>
              <label className="block text-base font-semibold text-stone-800">
                မွေးဇာတိမြို့ <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                required
                value={form.birthplace}
                onChange={(e) => setForm({ ...form, birthplace: e.target.value })}
                placeholder="ဥပမာ - အရာတော်၊ မုံရွာ"
                className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-base"
              />
            </div>

            <div>
              <label className="block text-base font-semibold text-stone-800">
                လက်ရှိ နေထိုင်သော နိုင်ငံ <span className="text-red-600">*</span>
              </label>
              <select
                value={form.countryCode}
                onChange={(e) => handleCountryChange(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-base"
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
                    className="mt-2 w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-base"
                  />
                  {otherCountryMatch && otherCountryMatch.code !== "OTHER" && (
                    <p className="mt-1.5 rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">
                      {otherCountryMatch.nameMm} က စာရင်းထဲမှာ ရှိပြီးသားပါ — စာရင်းသွင်းတဲ့အခါ{" "}
                      {otherCountryMatch.nameMm} အဖြစ် မှတ်သားပါမယ်။ အပေါ်က စာရင်းကနေ ရွေးလိုက်ပါ။
                    </p>
                  )}
                </>              )}
            </div>

            {isDomestic ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-base font-semibold text-stone-800">
                    တိုင်းဒေသကြီး / ပြည်နယ် <span className="text-red-600">*</span>
                  </label>
                  <select
                    value={form.region}
                    onChange={(e) => handleRegionChange(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-base"
                  >
                    {Object.keys(MYANMAR_REGIONS).map((reg) => (
                      <option key={reg} value={reg}>
                        {reg}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-base font-semibold text-stone-800">
                    မြို့နယ်/မြို့ <span className="text-red-600">*</span>
                  </label>
                  <select
                    value={form.township}
                    onChange={(e) => setForm({ ...form, township: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-base"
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
                      className="mt-2 w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-base"
                    />
                  )}
                </div>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-base font-semibold text-stone-800">
                    တိုင်းဒေသကြီး / ပြည်နယ် <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.region}
                    onChange={(e) => setForm({ ...form, region: e.target.value })}
                    placeholder="ဥပမာ - Bangkok / California"
                    className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-base"
                  />
                </div>
                <div>
                  <label className="block text-base font-semibold text-stone-800">
                    မြို့နယ်/မြို့ <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                    placeholder="လက်ရှိ နေထိုင်သော မြို့နယ် / မြို့"
                    className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-base"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-base font-semibold text-stone-800">
                နေခဲ့ဖူးသည့် ကျောင်းဆောင် <span className="text-red-600">*</span>
              </label>
              <select
                value={form.dormitory}
                onChange={(e) => setForm({ ...form, dormitory: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-base"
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
                  className="mt-2 w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-base"
                />
              )}
            </div>

            <div>
              <label className="block text-base font-semibold text-stone-800">
                သီတင်းသုံးရာကျောင်း <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                required
                value={form.currentMonastery}
                onChange={(e) => setForm({ ...form, currentMonastery: e.target.value })}
                placeholder="လက်ရှိ သီတင်းသုံးနေသော ကျောင်းတိုက် (သို့) နေရာ"
                className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-base"
              />
            </div>

            <div>
              <label className="block text-base font-semibold text-stone-800">
                ဖုန်းနံပါတ် (အဓိက) <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                required
                inputMode="tel"
                value={form.phonePrimary}
                onChange={(e) => {
                  setForm({ ...form, phonePrimary: toPhoneDigits(e.target.value) });
                  setPhoneAlreadyRegistered(false);
                }}
                onBlur={checkPhoneAlreadyRegistered}
                placeholder="09... (သို့) +66..."
                className="latin-nums mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-base"
              />
              {phoneAlreadyRegistered && (
                <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-900">
                  ဤဖုန်းနံပါတ်ဖြင့် ဖြည့်သွင်းပြီးသား ဖြစ်ပါသည်။ ထပ်ဖြည့်စရာ မလိုပါ။ —{" "}
                  <a href="/login" className="underline">
                    Login ဝင်ရန်
                  </a>
                </p>
              )}
            </div>

            {!forFriend && (
            <div className="rounded-2xl border border-stone-200 bg-white p-4">              <label className="block text-base font-semibold text-stone-800">
                နောင် Login ဝင်ရန် စကားဝှက် (သို့မဟုတ်) ဂဏန်း ၆ လုံး PIN <span className="text-red-600">*</span>
              </label>
              <p className="mt-1 text-xs text-stone-600">
                မိမိမှတ်မိလွယ်သော ဂဏန်း ၆ လုံး (သို့မဟုတ်) စကားဝှက် အနည်းဆုံး ၆ လုံး သတ်မှတ်ပါ။
              </p>
              <div className="relative mt-2">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={6}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder="အနည်းဆုံး ၆ လုံး"
                  className="latin-nums w-full rounded-xl border border-stone-300 bg-white px-4 py-3 pr-12 text-base"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-stone-500"
                >
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </div>
            )}
          </section>

          {/* Collapsible Optional Section */}
          <section className="rounded-2xl border border-stone-200 bg-stone-50">
            <button
              type="button"
              onClick={() => setShowOptional(!showOptional)}
              className="flex w-full items-center justify-between px-5 py-4 text-left"
              aria-expanded={showOptional}
            >
              <div>
                <div className="text-lg font-bold text-stone-900">
                  ဖြည့်စွက်လိုက ဖြည့်ရန် (ရွေးချယ်)
                </div>
                <div className="text-xs text-stone-600">
                  ရဟန်း/လူ၊ ယခင်အမည်၊ ကျောင်းဆောင်၊ ခုနှစ်၊ အလုပ်/တာဝန်၊ Viber/Telegram နှင့် Admin မှတ်ချက်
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
              <div className="space-y-5 border-t border-stone-200 bg-white p-5 sm:p-6 rounded-b-2xl">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-base font-semibold text-stone-800">
                      ရဟန်း / လူ ခွဲခြားမှု
                    </label>
                    <select
                      value={form.monkOrLay}
                      onChange={(e) => setForm({ ...form, monkOrLay: e.target.value })}
                      className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-base"
                    >
                      <option value="MONK">ရဟန်း / သာမဏေ</option>
                      <option value="LAY">လူဝတ်လဲပြီး (လူပုဂ္ဂိုလ်)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-base font-semibold text-stone-800">
                      ယခင် အမည် (ပြောင်းခဲ့လျှင်)
                    </label>
                    <input
                      type="text"
                      value={form.formerName}
                      onChange={(e) => setForm({ ...form, formerName: e.target.value })}
                      placeholder="သူငယ်ချင်းများ မှတ်မိစေရန်"
                      className="mt-1.5 w-full rounded-xl border border-stone-300 px-4 py-3 text-base"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-base font-semibold text-stone-800">
                      အမြင့်ဆုံး သင်ယူ/အောင်ခဲ့သည့် အတန်း
                    </label>
                    <input
                      type="text"
                      value={form.degreeName}
                      onChange={(e) => setForm({ ...form, degreeName: e.target.value })}
                      placeholder="ဥပမာ - ကျမ်းပြီး၊ ကျမ်းစွဲ၊ အကြီးတန်း"
                      className="mt-1.5 w-full rounded-xl border border-stone-300 px-4 py-3 text-base"
                    />
                  </div>

                  <div>
                    <label className="block text-base font-semibold text-stone-800">
                      ကျောင်းသို့ရောက်သည့် ခုနှစ်
                    </label>
                    <input
                      type="text"
                      value={form.batchYearDisplay}
                      onChange={(e) => setForm({ ...form, batchYearDisplay: e.target.value })}
                      placeholder="ဥပမာ - ၁၃၆၅ (သို့) မမှတ်မိ"
                      className="latin-nums mt-1.5 w-full rounded-xl border border-stone-300 px-4 py-3 text-base"
                    />
                    <label className="mt-2 inline-flex items-center gap-2 text-sm text-stone-600">
                      <input
                        type="checkbox"
                        checked={form.batchYearApprox}
                        onChange={(e) => setForm({ ...form, batchYearApprox: e.target.checked })}
                        className="h-4 w-4 rounded accent-amber-800"
                      />
                      <span>ခန့်မှန်းနှစ် ဖြစ်ပါသည်</span>
                    </label>
                  </div>
                </div>

                <div>
                  <label className="block text-base font-semibold text-stone-800">
                    ကျောင်းတွင် နေခဲ့သော ခုနှစ် (မှ — အထိ)
                  </label>
                  <input
                    type="text"
                    value={form.stayPeriod}
                    onChange={(e) => setForm({ ...form, stayPeriod: e.target.value })}
                    placeholder="ဥပမာ - ၁၃၆၀ မှ ၁၃၆၅ ထိ"
                    className="latin-nums mt-1.5 w-full rounded-xl border border-stone-300 px-4 py-3 text-base"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-base font-semibold text-stone-800">
                      ရွာ / ရပ်ကွက် (အိမ်အမှတ် မရေးပါနှင့်)
                    </label>
                    <input
                      type="text"
                      value={form.wardOrVillage}
                      onChange={(e) => setForm({ ...form, wardOrVillage: e.target.value })}
                      placeholder="ရွာ သို့မဟုတ် ရပ်ကွက် အဆင့်သာ"
                      className="mt-1.5 w-full rounded-xl border border-stone-300 px-4 py-3 text-base"
                    />
                  </div>

                  <div>
                    <label className="block text-base font-semibold text-stone-800">
                      အလုပ်/တာဝန်
                    </label>
                    <input
                      type="text"
                      value={form.currentRoleOrMonastery}
                      onChange={(e) => setForm({ ...form, currentRoleOrMonastery: e.target.value })}
                      placeholder="ဥပမာ - ကျောင်းထိုင် / စာချ / အလုပ်အကိုင်"
                      className="mt-1.5 w-full rounded-xl border border-stone-300 px-4 py-3 text-base"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-base font-semibold text-stone-800">
                    ဗဟန်း-ညောင်တုန်းနွယ်ဖွားထံ ပြောလိုသော စကား (အတို)
                  </label>
                  <textarea
                    rows={2}
                    value={form.messageToAlumni}
                    onChange={(e) => setForm({ ...form, messageToAlumni: e.target.value })}
                    placeholder="သူငယ်ချင်းများ မြင်ရမည့် မှတ်ချက်"
                    className="mt-1.5 w-full rounded-xl border border-stone-300 px-4 py-3 text-base"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-base font-semibold text-stone-800">
                      ဖုန်းနံပါတ် (အရံ)
                    </label>
                    <input
                      type="text"
                      inputMode="tel"
                      value={form.phoneSecondary}
                      onChange={(e) =>
                        setForm({ ...form, phoneSecondary: toPhoneDigits(e.target.value) })
                      }
                      placeholder="ရွေးချယ်"
                      className="latin-nums mt-1.5 w-full rounded-xl border border-stone-300 px-4 py-3 text-base"
                    />
                  </div>
                  <div>
                    <label className="block text-base font-semibold text-stone-800">Viber နံပါတ်</label>
                    <input
                      type="text"
                      value={form.viber}
                      onChange={(e) => setForm({ ...form, viber: toWesternDigits(e.target.value) })}
                      className="latin-nums mt-1.5 w-full rounded-xl border border-stone-300 px-4 py-3 text-base"
                    />
                  </div>
                  <div>
                    <label className="block text-base font-semibold text-stone-800">Telegram ID</label>
                    <input
                      type="text"
                      value={form.telegram}
                      onChange={(e) => setForm({ ...form, telegram: toWesternDigits(e.target.value) })}
                      placeholder="@username"
                      className="latin-nums mt-1.5 w-full rounded-xl border border-stone-300 px-4 py-3 text-base"
                    />
                  </div>
                  <div>
                    <label className="block text-base font-semibold text-stone-800">အီးမေးလ်</label>
                    <input
                      type="email"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: toWesternDigits(e.target.value) })}
                      className="latin-nums mt-1.5 w-full rounded-xl border border-stone-300 px-4 py-3 text-base"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-base font-semibold text-stone-800">
                      Facebook အမည်/လင့်ခ်
                    </label>
                    <input
                      type="text"
                      value={form.facebook}
                      onChange={(e) => setForm({ ...form, facebook: toWesternDigits(e.target.value) })}
                      className="latin-nums mt-1.5 w-full rounded-xl border border-stone-300 px-4 py-3 text-base"
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-stone-200 bg-stone-50 p-4">
                  <div className="flex items-center gap-2 text-stone-900">
                    <Lock className="h-4 w-4 text-amber-800" />
                    <label className="text-sm font-semibold">
                      Admin ထံ သိစေလိုသော အကြံပေးချက် (Admin သာ မြင်ရမည်)
                    </label>
                  </div>
                  <textarea
                    rows={2}
                    value={form.adminNote}
                    onChange={(e) => setForm({ ...form, adminNote: e.target.value })}
                    className="mt-2 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
              </div>
            )}
          </section>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-800 px-8 py-4 text-lg font-bold text-white shadow-md hover:bg-amber-900 disabled:opacity-60"
          >
            <CheckCircle2 className="h-6 w-6" />
            <span>{loading ? "ပေးပို့နေပါသည်..." : "စာရင်းတင်သွင်းမည်"}</span>
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-stone-600">
          အကြံပြုလိုပါက Admin ကို Telegram မှာ ဆက်သွယ်နိုင်ပါသည် —{" "}
          <a
            href="https://t.me/upanna"
            target="_blank"
            rel="noreferrer"
            className="font-bold text-amber-800 underline"
          >
            @upanna
          </a>
        </p>
      </div>
    </div>
  );
}
