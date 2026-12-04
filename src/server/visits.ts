import { and, eq, isNull, lt, or } from "drizzle-orm";
import { db } from "@/db";
import { user } from "@/db/schema";

/** Écart minimal entre deux écritures : la date n'est affichée qu'à ce grain. */
const MIN_GAP_MS = 60 * 60 * 1000;

/**
 * Note la dernière visite du compte (administration, SPEC §9) : une requête de l'interface
 * avec une session. Les envois Home Assistant (token) ne comptent pas.
 */
export async function recordVisit(userId: string, now = new Date()): Promise<void> {
  await db
    .update(user)
    // updatedAt inchangé : une visite ne modifie pas le compte.
    .set({ lastSeenAt: now, updatedAt: user.updatedAt })
    .where(
      and(
        eq(user.id, userId),
        or(isNull(user.lastSeenAt), lt(user.lastSeenAt, new Date(now.getTime() - MIN_GAP_MS))),
      ),
    );
}
