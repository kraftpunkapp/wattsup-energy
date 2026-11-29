import { asc, count, desc, max, sql } from "drizzle-orm";
import { db } from "@/db";
import { calendarDay, marketImport, marketOffer, marketSync, sobrietyDay } from "@/db/schema";
import { describeOffer, type OfferInfo } from "@/domain/market/offer";
import { localParts } from "@/lib/time";
import { requireAdmin } from "../admin";
import type { HouseholdContext } from "../context";

// Lecture du catalogue d'offres pour Administration › Offres du marché (SPEC §7.12). Le
// statut de chaque offre (comparée ou non, et pourquoi) est recalculé à la lecture.

export interface CatalogOffer extends OfferInfo {
  name: string;
  priceUrl: string | null;
  subscriptionUrl: string | null;
  firstSeenAt: Date;
}

export async function getMarketCatalog(ctx: HouseholdContext) {
  requireAdmin(ctx);
  const [[state], rows, imports, [sobriety], [eclair]] = await Promise.all([
    db.select().from(marketSync),
    db.select().from(marketOffer).orderBy(asc(marketOffer.name)),
    db.select().from(marketImport).orderBy(desc(marketImport.at)),
    db.select({ days: count(), last: max(sobrietyDay.date) }).from(sobrietyDay),
    db
      .select({
        days: sql<number>`count(*) filter (where ${calendarDay.special})`.mapWith(Number),
        last: max(calendarDay.date),
      })
      .from(calendarDay),
  ]);
  const today = localParts(new Date(), "Europe/Paris").date;
  const offers: CatalogOffer[] = rows.map((r) => ({
    name: r.name,
    ...describeOffer(r.definition, today),
    priceUrl: r.definition.price_url || null,
    subscriptionUrl: r.definition.subscription_url || null,
    firstSeenAt: r.firstSeenAt,
  }));
  return {
    state: state ?? null,
    offers,
    imports,
    /** Calendrier Zen Flex importé : nombre de jours de sobriété et le plus récent. */
    sobriety: { days: sobriety?.days ?? 0, last: sobriety?.last ?? null },
    /** Calendrier Éclair : nombre de jours Éclair et dernier jour connu. */
    eclair: { days: eclair?.days ?? 0, last: eclair?.last ?? null },
  };
}
