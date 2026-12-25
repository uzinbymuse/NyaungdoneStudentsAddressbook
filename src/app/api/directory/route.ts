import { NextRequest, NextResponse } from "next/server";
import { requireVerifiedMember } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { searchDirectory } from "@/lib/directory-query";

export async function GET(req: NextRequest) {
  const session = await requireVerifiedMember();
  if (!session) {
    return NextResponse.json(
      { error: "အတည်ပြုပြီးသော ဗဟန်း-ညောင်တုန်းနွယ်ဖွားသာ ဝင်ရောက်ကြည့်ရှုနိုင်ပါသည်။" },
      { status: 403 }
    );
  }

  try {
    const rl = checkRateLimit(`dir:${session.userId}`, 30, 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `ရှာဖွေမှု အကြိမ်ရေ များနေပါသည်။ ${rl.retryAfterSeconds} စက္ကန့်အကြာမှ ထပ်မံရှာဖွေပါ။` },
        { status: 429 }
      );
    }

    const sp = req.nextUrl.searchParams;
    const { results, total, page, pageSize } = await searchDirectory({
      q: sp.get("q")?.trim() || "",
      batch: sp.get("batch")?.trim() || "",
      dormitory: sp.get("dormitory")?.trim() || "",
      scope: sp.get("scope")?.trim() || "",
      region: sp.get("region")?.trim() || "",
      sort: sp.get("sort")?.trim() || "",
      page: parseInt(sp.get("page") || "1", 10) || 1,
    });

    return NextResponse.json({ results, total, page, pageSize });
  } catch (err) {
    console.error("Directory error:", err);
    return NextResponse.json(
      { error: "စာရင်းရှာဖွေရာတွင် အမှားအယွင်း ဖြစ်ပွားပါသည်။" },
      { status: 500 }
    );
  }
}
