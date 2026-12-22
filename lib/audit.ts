import "server-only";
import { db, schema } from "./db";
import { clientInfo } from "./http";

export async function audit(userId: string | null, action: string, detail?: Record<string, unknown>) {
  try {
    const { ip } = await clientInfo();
    await db.insert(schema.auditLogs).values({ userId, action, detail: detail ?? null, ip });
  } catch (e) {
    console.error("audit failed", e);
  }
}
