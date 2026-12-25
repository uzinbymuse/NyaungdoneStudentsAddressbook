export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <div className="rounded-3xl border border-stone-200 bg-white p-8 shadow-sm sm:p-10">
        <h1 className="text-2xl font-bold text-stone-900 sm:text-3xl">
          ကိုယ်ရေးအချက်အလက် လုံခြုံရေးနှင့် အသုံးပြုမှု မူဝါဒ
        </h1>
        <p className="mt-2 text-sm text-stone-500">Policy Version: v1.2 — ပါဠိတက္ကသိုလ် ညောင်တုန်းကျောင်းတိုက် ဗဟန်း-ညောင်တုန်းနွယ်ဖွား မှတ်တမ်းစနစ်</p>

        <div className="mt-6 space-y-5 text-base text-stone-700">
          <section>
            <h2 className="text-lg font-bold text-stone-900">၁။ ဘယ်သူ မြင်နိုင်လဲ</h2>
            <p className="mt-1">
              ဗဟန်း-ညောင်တုန်းနွယ်ဖွားပဲ မြင်နိုင်ပါတယ်။ အများပြည်သူ မမြင်ရသလို Google မှာလည်း ပေါ်မှာ မဟုတ်ပါဘူး။ Admin က အတည်ပြုပြီးသူတွေပဲ Login ဝင်ပြီး ကြည့်နိုင်ပါတယ်။
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-stone-900">၂။ ဘာအတွက် သုံးလဲ</h2>
            <p className="mt-1">
              ဗဟန်း-ညောင်တုန်းနွယ်ဖွား အချင်းချင်း ဆက်သွယ်ဖို့နဲ့ လိပ်စာစာအုပ် ထုတ်ဖို့ပဲ သုံးပါတယ်။ ကြော်ငြာ၊ ရောင်းချတာ၊ ပြင်ပကို ပေးတာမျိုး လုံးဝ မလုပ်ပါ။ စာရင်းသွင်းလိုက်တာနဲ့ ဒီမူဝါဒကို သဘောတူပြီးသား ဖြစ်ပါတယ်။
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-stone-900">၃။ စာအုပ်ထဲမှာ ဘာပါလဲ</h2>
            <p className="mt-1">
              ဘွဲ့၊ မွေးဇာတိမြို့၊ လိပ်စာ၊ နေခဲ့တဲ့ ကျောင်းဆောင်နဲ့ ဖုန်းနံပါတ်တို့ ပါပါမယ်။ ဖုန်းနံပါတ် မပါစေချင်ရင် Admin ကို ပြောပါ။ စာအုပ် ရိုက်နှိပ်ပြီးရင် ပြန်ပြင်လို့ မရတော့ပါ။
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-stone-900">၄။ ဖုန်းနံပါတ် ဘယ်လို ကာကွယ်ထားလဲ</h2>
            <p className="mt-1">
              Web စာရင်းမှာ Login ဝင်ထားတဲ့ ဗဟန်း-ညောင်တုန်းနွယ်ဖွားတွေက တစ်ယောက်ရဲ့ ဖုန်းနံပါတ်နဲ့ ဆက်သွယ်ရန် အချက်တွေကို အပြည့်မြင်နိုင်ပါတယ်။ အပြင်လူ (Login မဝင်ထားသူ) ကတော့ မြင်လို့မရပါဘူး။ ကိုယ့်ဆက်သွယ်ရန် အချက်တွေကို Web မှာ မပြစေချင်ရင် Admin ကို ပြောပါ။ ကိုယ့်အချက်အလက် စာရင်းထဲ ပါပြီးလား စစ်တဲ့အခါ ရိုက်ထည့်တဲ့ ဖုန်းနံပါတ်ကို ဘယ်မှာမှ သိမ်းမထားပါဘူး။ Login က ကိုယ့်ဖုန်းနံပါတ်နဲ့ ကိုယ်သတ်မှတ်တဲ့ PIN နဲ့ ဝင်ရပါတယ်။ စာအုပ်ဟောင်းကနေ သွင်းထားသူတွေကတော့ ယာယီ PIN (သက်တမ်း ရက် ၆၀) နဲ့ ပထမဆုံး ဝင်ပြီး ကိုယ့် PIN အသစ် ပြောင်းရပါမယ်။ ဆက်သွယ်ရန် အချက်တွေကို စာဝှက်ပြီး သိမ်းထားပါတယ်။
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-stone-900">၅။ မှားနေရင် / ဖျက်ချင်ရင်</h2>
            <p className="mt-1">
              Profile က ပြင်ဆင်တောင်းဆိုတဲ့ ဖောင်ကနေ Admin ကို အချိန်မရွေး ပြောနိုင်ပါတယ်။ Web စာရင်းက ဖျက်ပေးဖို့ တောင်းဆိုရင် ၁၄ ရက်အတွင်း လုပ်ပေးပါမယ်။ စာအုပ် ရိုက်နှိပ်ပြီးသားဆိုရင် ပြန်ဖျက်လို့ မရပါ။
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-stone-900">၆။ အကြံပေးရန် / လိုအပ်ချက် အသိပေးရန်</h2>
            <p className="mt-1">
              Web စာရင်း (သို့) Print လိပ်စာစာအုပ်အတွက် အကြံပေးရန်၊ လိုအပ်ချက် အသိပေးရန် ရှိပါက Admin ထံ Telegram{" "}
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
          </section>

        </div>
      </div>
    </div>
  );
}
