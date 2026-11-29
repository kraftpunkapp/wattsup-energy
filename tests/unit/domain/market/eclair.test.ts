import { describe, expect, it } from "vitest";
import {
  describeOffer,
  parseEclairCalendar,
  toContract,
  type SourceTariff,
} from "@/domain/market/offer";
import { priceIntervals } from "@/domain/tariff/engine";
import { parseContractInput } from "@/domain/tariff/schema";
import type { CustomContract, PriceableInterval, PricingContext } from "@/domain/tariff/types";

// Jours Éclair TotalEnergies (T84, SPEC §7.12) : calendrier de la source, règles propres à ces
// jours et conversion de l'offre.

const WEEK = [1, 2, 3, 4, 5, 6, 7];

describe("calendrier de la source", () => {
  const src = `// généré
defineCalendar("total-eclair", {
  "eclair": {
    "numberOfDays": 20,
    "days": ["2025/12/19", "2026/01/05"],
    "coverage": [["2026/01/04", "2026/01/06"]]
  }
});`;

  it("chaque jour connu, Éclair ou normal ; un jour Éclair hors couverture est connu", () => {
    expect(parseEclairCalendar(src)).toEqual([
      { date: "2025-12-19", special: true },
      { date: "2026-01-04", special: false },
      { date: "2026-01-05", special: true },
      { date: "2026-01-06", special: false },
    ]);
  });

  it.each([
    ["autre chose", /introuvable/],
    [`defineCalendar("total-eclair", { "eclair": { "days": ["demain"] } });`, /date invalide/],
    [
      `defineCalendar("total-eclair", { "eclair": { "days": [], "coverage": [["2026/01/01", "2099/01/01"]] } });`,
      /période invalide/,
    ],
  ])("refusé : %s", (text, error) => {
    expect(() => parseEclairCalendar(text)).toThrow(error);
  });
});

const offer: SourceTariff = {
  name: "TotalEnergie - Heures Eco+ - Jours Éclair",
  offer_type: "Marché",
  lastUpdate: "2026-11-01",
  subscriptions: { "9": 20 },
  dayTypes: {
    bleu: { HP: 20, HC: 15 },
    eclair: { HP: 20, HC: 15 },
    vigilance: { HP: 64, HC: 64 },
  },
  dayRule: {
    type: "calendar",
    calendar: "total-eclair",
    default: "bleu",
    hourSubTypes: {
      eclair: [
        { fromHour: 7, toHour: 15, dayType: "vigilance" },
        { fromHour: 18, toHour: 20, dayType: "vigilance" },
      ],
    },
  },
  hcRanges: "custom",
};
const contract = () => toContract(offer, 9, null)?.contract as CustomContract;

describe("conversion", () => {
  it("comparée, avec les plages creuses du foyer", () => {
    expect(describeOffer(offer, "2026-11-29").support).toMatchObject({
      status: "compared",
      kind: "custom",
      householdOffPeak: true,
      spot: false,
    });
  });

  it("les heures chères des jours Éclair passent avant les autres", () => {
    const windows = contract().rules[0];
    expect(windows).toEqual({
      label: "Jours Éclair, heures de pointe",
      days: WEEK,
      ranges: [
        { from: "07:00", to: "15:00" },
        { from: "18:00", to: "20:00" },
      ],
      price: 0.64,
      onlyEclairDays: true,
    });
    expect(parseContractInput({ name: "x", contract: contract() }).success).toBe(true);
  });
});

describe("prix", () => {
  const ctx: PricingContext = {
    timezone: "Europe/Paris",
    period: { from: "2000-01-01", to: "2000-01-01" },
    eclairDay: (d) => (d === "2026-01-05" ? true : d === "2026-01-06" ? false : undefined),
  };
  const hour = (day: string, h: number): PriceableInterval => ({
    granularity: "hour",
    start: new Date(Date.parse(`${day}T00:00:00Z`) + (h - 1) * 3_600_000),
    kwh: 1,
  });
  const cents = (i: PriceableInterval) => priceIntervals([i], contract(), ctx).energyCents;

  it("prix de pointe seulement pendant ses fenêtres, les jours Éclair", () => {
    expect(cents(hour("2026-01-05", 12))).toBe(64);
    expect(cents(hour("2026-01-05", 16))).toBe(20);
    expect(cents(hour("2026-01-05", 23))).toBe(15);
    expect(cents(hour("2026-01-06", 12))).toBe(20);
  });

  it("jour absent du calendrier : normal, et compté une fois", () => {
    const r = priceIntervals(
      [hour("2026-01-07", 12), hour("2026-01-07", 13), hour("2026-01-06", 12)],
      contract(),
      ctx,
    );
    expect(r.energyCents).toBe(60);
    expect(r.assumedEclairDays).toBe(1);
  });
});
