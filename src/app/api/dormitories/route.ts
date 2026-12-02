import { NextResponse } from "next/server";
import { getActiveDormitories } from "@/lib/dormitory-list";

/**
 * Public list of active dormitories, in admin-defined order.
 * Cached for 60s for instant form & filter rendering.
 */
export async function GET() {
  const rows = await getActiveDormitories();
  return NextResponse.json(
    { dormitories: rows },
    {
      headers: {
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
      },
    }
  );
}
