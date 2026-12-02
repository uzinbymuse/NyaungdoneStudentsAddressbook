import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";

// Active dormitories in admin-defined order, cached 60s. Shared by the
// public /api/dormitories route and by server-rendered pages (directory
// filter), so both read the same list without an extra fetch round-trip.
export const getActiveDormitories = unstable_cache(
  async () => {
    return prisma.dormitory.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true },
    });
  },
  ["public-dormitories"],
  { revalidate: 60 }
);

export async function getActiveDormitoryNames(): Promise<string[]> {
  const rows = await getActiveDormitories();
  return rows.map((r) => r.name);
}
