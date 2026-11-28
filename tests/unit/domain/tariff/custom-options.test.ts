import { describe, expect, it } from "vitest";
import { customPricer } from "@/domain/tariff/custom";
import { priceIntervals } from "@/domain/tariff/engine";
import { isFrenchHoliday } from "@/domain/tariff/holidays";
import { parseContractInput } from "@/domain/tariff/schema";
import { simulationSavings } from "@/domain/roi/simulate";
import type { CustomContract, PriceableInterval, PricingContext } from "@/domain/tariff/types";

// Options des contrats sur mesure (T83, SPEC §7.12) : jours fériés, jours rouges Tempo,
// prix du marché EPEX ajouté à la grille.

const WEEK = [1, 2, 3, 4, 5, 6, 7];
const ALL_DAY = [{ from: "00:00", to: "24:00" }];
const ctx: PricingContext = {
  timezone: "Europe/Paris",
  period: { from: "2000-01-01", to: "2000-01-01" },
};
/** Heure locale d'hiver (UTC+1). */
const hour = (day: string, h: number, kwh = 1): PriceableInterval => ({
  granularity: "hour",
  start: new Date(Date.parse(`${day}T00:00:00Z`) + (h - 1) * 3_600_000),
  kwh,
});
const cents = (c: CustomContract, i: PriceableInterval[], extra: Partial<PricingContext> = {}) =>
  priceIntervals(i, c, { ...ctx, ...extra }).energyCents;

describe("jours fériés français", () => {
  it.each(["2026-01-01", "2026-04-06", "2026-05-14", "2026-05-25", "2026-11-11", "2027-03-29"])(
    "%s est férié",
    (d) => expect(isFrenchHoliday(d)).toBe(true),
  );
  it.each(["2026-04-05", "2026-11-12", "2026-12-24"])("%s ne l'est pas", (d) =>
    expect(isFrenchHoliday(d)).toBe(false),
  );
});

const weekend: CustomContract = {
  kind: "custom",
  subscriptionEurYear: 0,
  rules: [
    { label: "Week-end", days: [6, 7], ranges: ALL_DAY, price: 0.1 },
    { label: "Semaine", days: [1, 2, 3, 4, 5], ranges: ALL_DAY, price: 0.3 },
  ],
};

describe("jours fériés au tarif du dimanche", () => {
  const holidays = { ...weekend, holidaysAsSunday: true as const };
  const wednesday = [hour("2026-11-11", 12)];

  it("un férié en semaine prend le prix du dimanche, seulement avec l'option", () => {
    expect(cents(weekend, wednesday)).toBe(30);
    expect(cents(holidays, wednesday)).toBe(10);
  });

  it("vaut aussi pour un total journalier", () => {
    expect(cents(holidays, [{ granularity: "day", date: "2026-11-11", slot: null, kwh: 1 }])).toBe(
      10,
    );
  });
});

const red: CustomContract = {
  kind: "custom",
  subscriptionEurYear: 0,
  dayStartHour: 6,
  rules: [
    { label: "Rouge", days: WEEK, ranges: ALL_DAY, price: 0.6, onlyTempoRed: true },
    { label: "Autres", days: WEEK, ranges: ALL_DAY, price: 0.2 },
  ],
};

describe("jours rouges Tempo", () => {
  const colors: Partial<PricingContext> = {
    tempoColor: (d) => (d === "2026-01-07" ? "rouge" : "bleu"),
  };

  it("le prix rouge ne vaut que ces jours-là, de 6 h à 6 h", () => {
    expect(cents(red, [hour("2026-01-07", 12)], colors)).toBe(60);
    expect(cents(red, [hour("2026-01-08", 3)], colors)).toBe(60);
    expect(cents(red, [hour("2026-01-07", 3)], colors)).toBe(20);
    expect(cents(red, [hour("2026-01-08", 12)], colors)).toBe(20);
  });

  it("couleur inconnue : pas rouge, et comptée", () => {
    const r = priceIntervals([hour("2026-01-07", 12), hour("2026-01-07", 13)], red, ctx);
    expect(r.energyCents).toBe(40);
    expect(r.assumedTempoDays).toBe(1);
  });

  it("les autres règles doivent couvrir seules toute la semaine", () => {
    const only = { ...red, rules: red.rules.slice(0, 1) };
    expect(() => customPricer(only, ctx)).toThrow(/aucune règle/);
  });
});

const indexed: CustomContract = {
  kind: "custom",
  subscriptionEurYear: 0,
  spotIndex: { vat: 0.2 },
  rules: [{ label: "Fixe", days: WEEK, ranges: ALL_DAY, price: 0.1 }],
};

describe("prix du marché ajouté à la grille", () => {
  const at = (h: number) => hour("2026-01-07", h).granularity === "hour" && hour("2026-01-07", h);
  const spot: Partial<PricingContext> = {
    // 100 €/MWh à midi, rien de connu ailleurs.
    spotPrice: (start) =>
      at(12) && start.getTime() === (at(12) as { start: Date }).start.getTime() ? 100 : undefined,
    spotFallback: 50,
  };

  it("prix de la grille + cours de l'heure, TVA comprise", () => {
    expect(cents(indexed, [hour("2026-01-07", 12, 100)], spot)).toBe(2200);
  });

  it("heure sans cours : cours moyen, comptée", () => {
    const r = priceIntervals([hour("2026-01-07", 13, 100)], indexed, { ...ctx, ...spot });
    expect(r.energyCents).toBe(1600);
    expect(r.assumedSpotHours).toBe(1);
  });

  it("total journalier : cours moyen du jour, approximatif", () => {
    const r = priceIntervals(
      [{ granularity: "day", date: "2026-01-07", slot: null, kwh: 100 }],
      indexed,
      { ...ctx, ...spot },
    );
    expect(r.energyCents).toBe(2200);
    expect(r.approximatedKwh).toBe(100);
  });

  it("compte dans l'économie d'une simulation (Rentabilité)", () => {
    const start = (hour("2026-01-07", 12) as { start: Date }).start;
    const saving = simulationSavings(
      [{ start, gridImport: 10, gridExport: 0 } as never],
      [{ start, gridImport: 0, gridExport: 0 } as never],
      {
        contract: indexed,
        timezone: "Europe/Paris",
        spotPrice: () => 100,
        exportPriceEurKwh: null,
      },
    );
    expect(saving).toBe(220);
  });
});

describe("validation à la saisie", () => {
  it("garde les trois options", () => {
    const contract = {
      ...red,
      holidaysAsSunday: true,
      spotIndex: { vat: 0.2 },
    };
    const r = parseContractInput({ name: "Essai", contract });
    expect(r.success && r.data.contract).toEqual(contract);
  });
});
