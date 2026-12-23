import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { checkRateLimit } from "@/lib/rate-limit";
import { buildBackupData } from "@/lib/backup";
import { encryptBackupFile } from "@/lib/backup-crypto";

/**
 * Automated daily backup download for Muse (no browser session).
 *
 * Auth: header `x-backup-token` must equal the BACKUP_TOKEN env var
 * (long random secret set by the admin in Vercel; Muse holds the same
 * token in its Secure Vault and never sees it in chat). When the env
 * var is unset the endpoint is disabled (404).
 *
 * The file is encrypted with the token itself as the passphrase
 * (scrypt + AES-256-GCM, same envelope as manual backups). Restore
 * accepts it through the normal Backup / Restore tab: if the typed
 * admin password does not open the file, the server retries with
 * BACKUP_TOKEN (restore already requires an admin session).
 */
export async function POST(req: NextRequest) {
  const expected = process.env.BACKUP_TOKEN || "";
  if (expected.length < 32) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const rl = checkRateLimit("backup-auto", 10, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const given = req.headers.get("x-backup-token") || "";
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const data = await buildBackupData(prisma, { includeSecrets: true });
  const envelope = encryptBackupFile(JSON.stringify(data), expected);
  await logAudit({
    actorId: null,
    action: "BACKUP_AUTO_EXPORTED",
    targetType: "Backup",
    details: { counts: data.counts, encrypted: true, automated: true },
  });
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  return new NextResponse(JSON.stringify(envelope, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="ndaddbook-backup-${stamp}.enc.json"`,
    },
  });
}
