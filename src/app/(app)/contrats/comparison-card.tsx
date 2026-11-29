"use client";

import { callAction } from "@/lib/action";
import { useState, useTransition, type ReactNode } from "react";
import { Badge, button, DeltaChip, Icon, Notice, StatusChip } from "@/components/ui";
import { METER_POWERS } from "@/domain/market/compare";
import { DAY_NAMES } from "@/domain/market/offer";
import { addMarketOfferAction, saveMeterPowerAction } from "@/server/actions/market";

// Comparaison des offres (T18, T55) : un seul classement pour le contrat en cours, les offres
// simulées du foyer, ses anciens contrats (masqués par défaut) et les offres du marché, chacune
// rejouée aux prix d'aujourd'hui sur la consommation des 12 derniers mois. Chaque ligne dit
// d'où vient l'offre ; tout ce qui coûte moins cher que le contrat actuel est en vert.

export type RowOrigin = "current" | "simulated" | "upcoming" | "past" | "market";

export interface ComparedRow {
  key: string;
  origin: RowOrigin;
  name: string;
  /** Fournisseur (offre du marché). */
  provider: string | null;
  /** Précision sur l'origine : « jusqu'au 7 oct. 2026 », « à partir du… ». */
  originDetail: string | null;
  kind: string;
  regulated: boolean;
  annualCents: number;
  /** Écart annuel avec le contrat actuel (négatif = économie) ; null sans contrat actuel. */
  deltaAnnualCents: number | null;
  approximate: boolean;
  assumedTempoDays: number;
  assumedEclairDays: number;
  /** Heures sans prix spot connu, estimées au prix moyen. */
  assumedSpotHours: number;
  assumedOffPeak: boolean;
  /** Offre du marché : nom chez la source, grille, lien officiel. */
  market: {
    name: string;
    gridDate: string;
    oldGrid: boolean;
    priceUrl: string | null;
    /** Offre à jour choisi : le jour le moins cher pour le foyer (ISO). */
    chosenDay: number | null;
  } | null;
}

export type MarketState =
  | { status: "none" }
  | { status: "no-power" }
  | {
      status: "ok";
      kva: number;
      pending: { name: string; reason: string }[];
      unavailable: number;
    };

/** Hausse annuelle à partir de laquelle l'écart se signale en couleur (5 €). */

/** En dessous d'un euro par an, deux offres coûtent la même chose. */
const SAME_CENTS = 100;
const SHOWN = 3;
const COMMON_POWERS = [6, 9, 12] as const;
const eur = (cents: number) => `${Math.round(cents / 100).toLocaleString("fr-FR")} €`;
const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

const ORIGIN_LABELS: Record<Exclude<RowOrigin, "current" | "market">, string> = {
  simulated: "Offre simulée",
  upcoming: "Contrat à venir",
  past: "Ancien contrat",
};

function usePower() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const save = (kva: number) =>
    startTransition(async () => {
      const res = await callAction(() => saveMeterPowerAction(kva));
      setError(res.ok ? null : (res.errors[0] ?? "enregistrement impossible"));
    });
  return { pending, error, save };
}

function PowerSelect({
  value,
  onChange,
  disabled,
}: {
  value: number | null;
  onChange: (kva: number) => void;
  disabled: boolean;
}) {
  return (
    <label className="flex items-center gap-2 text-sm text-ink-soft">
      Compteur
      <select
        value={value ?? ""}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-11 rounded-control border border-border-strong bg-surface px-2.5 text-sm text-ink tabular-nums outline-none focus:border-ink disabled:opacity-60"
      >
        {value === null && <option value="">Autre…</option>}
        {METER_POWERS.map((p) => (
          <option key={p} value={p}>
            {p} kVA
          </option>
        ))}
      </select>
    </label>
  );
}

function AddButton({ name, chosenDay }: { name: string; chosenDay: number | null }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const res = await callAction(() => addMarketOfferAction(name, chosenDay));
            setError(res.ok ? null : (res.errors[0] ?? "ajout impossible"));
          })
        }
        className={`${button.link} inline-flex items-center gap-1 font-medium text-ink-soft`}
      >
        <Icon name="plus" size={12} />
        {pending ? "Ajout…" : "Ajouter à mes offres"}
      </button>
      {error && (
        <span role="alert" className="text-negative">
          {error}
        </span>
      )}
    </>
  );
}

function Delta({ row }: { row: ComparedRow }) {
  if (row.origin === "current") return <span className="text-[11px] text-subtle">référence</span>;
  const d = row.deltaAnnualCents;
  if (d === null) return null;
  if (Math.abs(d) < SAME_CENTS) {
    return <span className="text-xs font-medium text-muted">≈ même coût</span>;
  }
  return (
    <DeltaChip tone={d < 0 ? "gain" : "cost"}>
      {d < 0 ? "−" : "+"}
      {eur(Math.abs(d))} par an
    </DeltaChip>
  );
}

/** Détails d'une offre : origine du prix, lien officiel, ajout à mes offres, réserves du calcul. */
function Extras({ row }: { row: ComparedRow }) {
  return (
    <>
      {row.market && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-subtle">
          <span className="flex items-center gap-1.5 tabular-nums">
            Offre du marché · grille du {row.market.gridDate}
            {row.market.oldGrid && <Badge tone="warning">Ancienne</Badge>}
          </span>
          {row.market.priceUrl && (
            <a
              href={row.market.priceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`${button.link} inline-flex items-center gap-1`}
            >
              Grille officielle
              <Icon name="external" size={12} />
            </a>
          )}
          <AddButton name={row.market.name} chosenDay={row.market.chosenDay} />
        </div>
      )}
      {row.market?.chosenDay && (
        <span className="text-[11px] text-subtle text-pretty">
          Jour choisi au prix du week-end : le {DAY_NAMES[row.market.chosenDay - 1]}, le moins cher
          pour votre consommation.
        </span>
      )}
      {(row.assumedOffPeak ||
        row.approximate ||
        row.assumedTempoDays > 0 ||
        row.assumedEclairDays > 0 ||
        row.assumedSpotHours > 0) && (
        <span className="text-[11px] text-warning-ink text-pretty">
          {row.assumedOffPeak &&
            "Heures creuses supposées de 22 h à 6 h (celles de votre compteur sont inconnues). "}
          {row.approximate &&
            "Simulation approximative : passez en envoi horaire pour plus de précision. "}
          {row.assumedTempoDays > 0 &&
            `${plural(row.assumedTempoDays, "jour", "jours")} de couleur inconnue, supposé${row.assumedTempoDays > 1 ? "s" : ""} bleu${row.assumedTempoDays > 1 ? "s" : ""}. `}
          {row.assumedEclairDays > 0 &&
            `${plural(row.assumedEclairDays, "jour", "jours")} hors du calendrier Éclair, supposé${row.assumedEclairDays > 1 ? "s normaux" : " normal"} : le coût peut être sous-estimé. `}
          {row.assumedSpotHours > 0 &&
            `${plural(row.assumedSpotHours, "heure", "heures")} sans prix spot connu, estimée${row.assumedSpotHours > 1 ? "s" : ""} au prix moyen.`}
        </span>
      )}
    </>
  );
}

function Line({ row, max }: { row: ComparedRow; max: number }) {
  const cheaper = row.deltaAnnualCents !== null && row.deltaAnnualCents <= -SAME_CENTS;
  const bar = row.origin === "current" ? "bg-ink" : cheaper ? "bg-positive" : "bg-dash";
  const origin =
    row.origin === "market"
      ? row.provider
      : row.origin === "current"
        ? null
        : [ORIGIN_LABELS[row.origin], row.originDetail].filter(Boolean).join(" · ");
  return (
    <li className={`flex flex-col gap-1.5 ${row.origin === "past" ? "opacity-70" : ""}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-sm font-semibold">{row.name}</span>
          {origin && <span className="text-xs text-muted">{origin}</span>}
          <Badge>{row.kind}</Badge>
          {row.regulated && <Badge tone="soft">Tarif réglementé</Badge>}
          {row.origin === "current" && <StatusChip tone="ok">En cours</StatusChip>}
        </span>
        <span className="flex flex-none flex-col items-end">
          <span className="text-sm font-semibold whitespace-nowrap tabular-nums">
            {eur(row.annualCents)}/an
          </span>
          <Delta row={row} />
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-track">
        <div
          className={`h-1.5 rounded-full ${bar}`}
          style={{ width: `${(row.annualCents / max) * 100}%` }}
        />
      </div>
      <Extras row={row} />
    </li>
  );
}

/** Une offre proche du contrat actuel : nom, fournisseur, écart annuel et coût. */
function OfferRow({ row }: { row: ComparedRow }) {
  const sub = [
    row.origin === "market"
      ? row.provider
      : ORIGIN_LABELS[row.origin as keyof typeof ORIGIN_LABELS],
    row.kind,
    row.market ? `grille du ${row.market.gridDate}` : row.originDetail,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <li className="flex flex-col gap-1.5 border-b border-track py-3 last:border-b-0">
      <div className="flex items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col">
          <strong className="text-[15px] text-pretty">{row.name}</strong>
          <span className="text-sm text-muted text-pretty">{sub}</span>
        </div>
        <div className="flex flex-none flex-col items-end">
          <Delta row={row} />
          <span className="text-[13px] whitespace-nowrap text-muted tabular-nums">
            {eur(row.annualCents)}
          </span>
        </div>
      </div>
      <Extras row={row} />
    </li>
  );
}

function NoPowerNotice() {
  const power = usePower();
  return (
    <>
      <Notice
        tone="info"
        title="Comparez aussi les offres du marché :"
        action={
          <>
            {COMMON_POWERS.map((p) => (
              <button
                key={p}
                type="button"
                disabled={power.pending}
                onClick={() => power.save(p)}
                className={button.secondary}
              >
                {p} kVA
              </button>
            ))}
            <PowerSelect value={null} onChange={power.save} disabled={power.pending} />
          </>
        }
      >
        indiquez la puissance de votre compteur (en kVA, sur votre facture ou votre contrat).
      </Notice>
      {power.error && (
        <p role="alert" className="text-xs text-negative">
          {power.error}
        </p>
      )}
    </>
  );
}

export function ComparisonCard({
  rows,
  paid,
  market,
  note,
}: {
  /** Toutes les offres, de la moins chère à la plus chère. */
  rows: ComparedRow[];
  /** Coût réellement payé sur la période ; null sans contrat souscrit. */
  paid: { annualCents: number; unknownContractDays: number; partial: boolean } | null;
  market: MarketState;
  /** Mentions des offres du marché (avertissement et source), rendues par le serveur. */
  note: ReactNode;
}) {
  const power = usePower();
  const [all, setAll] = useState(false);
  const [showPast, setShowPast] = useState(false);

  // Les moins chères (`rows` est déjà classé) : celle que cite le diagnostic est la première.
  const candidates = rows.filter((r) => r.origin !== "current" && r.origin !== "past");
  const cheapest = candidates.slice(0, SHOWN);
  const past = rows.filter((r) => r.origin === "past").length;
  const shown = rows.filter((r) => r.origin !== "past" || showPast);
  const max = Math.max(...shown.map((r) => r.annualCents), 1);
  const current = rows.find((r) => r.origin === "current");
  const hasCurrent = current !== undefined;
  const rest = candidates.length - cheapest.length;

  return (
    <section
      id="offres"
      aria-labelledby="offres-titre"
      className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6 sm:p-7"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 id="offres-titre" className="text-[15px] font-bold">
          {all ? "Toutes les offres comparées" : "Les offres les moins chères"}
        </h2>
        {market.status === "ok" && (
          <PowerSelect value={market.kva} onChange={power.save} disabled={power.pending} />
        )}
      </div>
      {power.error && (
        <p role="alert" className="text-xs text-negative">
          {power.error}
        </p>
      )}
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="text-[13px] text-muted text-pretty">
          Aux prix d&apos;aujourd&apos;hui, sur votre consommation des 12 derniers mois
          {hasCurrent ? " ; écart avec votre contrat actuel." : "."}
        </p>
      </div>

      {(paid || current) && (
        <div className="flex flex-col gap-1.5 rounded-control bg-bg px-3.5 py-3">
          {current && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold">Coût attendu · {current.name}</span>
              <span className="text-sm font-semibold whitespace-nowrap tabular-nums">
                {eur(current.annualCents)}/an
              </span>
            </div>
          )}
          {paid && (
            <div className="flex items-center justify-between gap-2 text-muted">
              <span className="text-xs text-pretty">
                Payé sur {paid.partial ? "la période" : "12 mois"}, avec vos contrats successifs
                {paid.unknownContractDays > 0 &&
                  ` · ${paid.unknownContractDays} j sans contrat, estimés au tarif actuel`}
              </span>
              <span className="text-sm whitespace-nowrap tabular-nums">
                {eur(paid.annualCents)}/an
              </span>
            </div>
          )}
        </div>
      )}

      {all ? (
        <ul className={`flex flex-col gap-3 ${power.pending ? "opacity-50" : ""}`}>
          {shown.map((r) => (
            <Line key={r.key} row={r} max={max} />
          ))}
        </ul>
      ) : (
        <ul className={`flex flex-col ${power.pending ? "opacity-50" : ""}`}>
          {cheapest.map((r) => (
            <OfferRow key={r.key} row={r} />
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-x-4">
        {(rest > 0 || all) && (
          <button
            type="button"
            onClick={() => setAll(!all)}
            aria-expanded={all}
            className="inline-flex min-h-11 items-center text-sm font-semibold"
          >
            {all ? "Revenir aux offres les moins chères" : `Voir les ${rest} autres offres`}
            <span aria-hidden className="ml-1.5">
              →
            </span>
          </button>
        )}
        {all && past > 0 && (
          <button
            type="button"
            onClick={() => setShowPast(!showPast)}
            aria-expanded={showPast}
            className="inline-flex min-h-11 items-center text-sm font-semibold"
          >
            {showPast
              ? "Masquer les anciens contrats"
              : `Voir ${past > 1 ? `vos ${past} anciens contrats` : "votre ancien contrat"}`}
          </button>
        )}
      </div>

      {market.status === "no-power" && <NoPowerNotice />}

      {market.status === "ok" && (market.pending.length > 0 || market.unavailable > 0) && (
        <div className="flex flex-col gap-1 border-t border-track pt-3 text-xs text-muted">
          {market.unavailable > 0 && (
            <p>
              {plural(
                market.unavailable,
                "offre du marché non proposée",
                "offres du marché non proposées",
              )}{" "}
              en {market.kva} kVA.
            </p>
          )}
          {market.pending.length > 0 && (
            <details>
              <summary className="cursor-pointer hover:text-ink">
                {plural(
                  market.pending.length,
                  "offre du marché pas encore comparable",
                  "offres du marché pas encore comparables",
                )}
              </summary>
              <ul className="mt-1.5 flex flex-col gap-0.5">
                {market.pending.map((p) => (
                  <li key={p.name}>
                    <span className="text-ink-soft">{p.name}</span> : {p.reason}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
      {market.status === "ok" && <div className="border-t border-track pt-3">{note}</div>}
    </section>
  );
}
