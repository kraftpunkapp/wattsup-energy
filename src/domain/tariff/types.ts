// Contrats et entrées du moteur tarifaire (SPEC §7.1). Prix TTC en €/kWh,
// abonnement TTC en €/an.

export type Slot = "hp" | "hc";

/** Plage horaire locale "HH:MM"–"HH:MM", fin exclue ; peut passer minuit. */
export interface TimeRange {
  from: string;
  to: string;
}

export interface BaseContract {
  kind: "base";
  subscriptionEurYear: number;
  priceEurKwh: number;
}

/** Heures creuses d'un compteur (T81). */
export interface OffPeakHours {
  /** Plages creuses : toute l'année, ou de novembre à mars si l'été en a d'autres. */
  hcRanges: TimeRange[];
  /** Plages d'avril à octobre, quand elles diffèrent. */
  summerHcRanges?: TimeRange[];
}

export interface HphcContract extends OffPeakHours {
  kind: "hphc";
  subscriptionEurYear: number;
  prices: Record<Slot, number>;
}

export type TempoColor = "bleu" | "blanc" | "rouge";

/** Tempo : 6 prix (couleur × créneau). Heures creuses fixes de 22 h à 6 h. */
export interface TempoContract {
  kind: "tempo";
  subscriptionEurYear: number;
  prices: Record<TempoColor, Record<Slot, number>>;
}

/** Règle d'un contrat sur mesure : jours ISO (1 = lundi … 7 = dimanche) et plages. */
export interface CustomRule {
  /** Libellé unique, utilisé comme clé de ventilation (ex. « Week-end »). */
  label: string;
  days: number[];
  ranges: TimeRange[];
  price: number;
  /** Mois (1 = janvier … 12) où la règle s'applique (T56, saisons) ; absent : toute l'année. */
  months?: number[];
  /**
   * Règle des seuls jours de sobriété EDF Zen Flex (T57) : prioritaire ces jours-là,
   * ignorée les autres jours (qui doivent être couverts par les autres règles).
   */
  onlySobrietyDays?: true;
  /** Règle des seuls jours rouges Tempo (T83) : même priorité que les jours de sobriété. */
  onlyTempoRed?: true;
  /** Règle des seuls jours Éclair TotalEnergies (T84). */
  onlyEclairDays?: true;
}

/** Contrat sur mesure : la première règle qui couvre une minute s'applique. */
export interface CustomContract {
  kind: "custom";
  subscriptionEurYear: number;
  rules: CustomRule[];
  /**
   * Heure où commence la journée pour les jours et les mois des règles (T56) : avec 6, une
   * heure avant 6 h compte pour la veille (nuit du dimanche au lundi en week-end, saison de
   * la veille). Absent ou 0 : minuit.
   */
  dayStartHour?: 0 | 6;
  /** Un jour férié est facturé comme un dimanche (T83). */
  holidaysAsSunday?: true;
  /**
   * Prix indexé (T83) : le cours spot EPEX France de l'heure, TVA comprise (`vat` 0,2 pour
   * 20 %), s'ajoute au prix de la règle.
   */
  spotIndex?: { vat: number };
}

/**
 * Composantes d'un prix indexé sur le marché spot (T58), HT en €/kWh : prix du kWh d'une
 * heure = (min(spot + acheminement + accise, plafond) + frais) × (1 + TVA). Hiver : de
 * novembre à mars (saisons de l'acheminement).
 */
export interface SpotFormula {
  /** Acheminement variable (TURPE), par saison. */
  network: { winter: number; summer: number };
  excise: number;
  /** Plafond du prix spot + acheminement + accise, par saison ; null : sans plafond. */
  cap: { winter: number; summer: number } | null;
  /** Frais du fournisseur ajoutés après le plafond (marge, garanties, prime). */
  fees: number;
  /** Taux de TVA (0,2 pour 20 %). */
  vat: number;
}

/** Contrat au prix spot EPEX France (T58) : chaque heure à son prix de marché. */
export interface SpotContract {
  kind: "spot";
  subscriptionEurYear: number;
  formula: SpotFormula;
}

export type Contract = BaseContract | HphcContract | TempoContract | CustomContract | SpotContract;

export type PriceableInterval =
  | { granularity: "hour"; start: Date; kwh: number }
  | { granularity: "day"; date: string; slot: Slot | null; kwh: number };

export interface PricingContext {
  timezone: string;
  /** Période d'abonnement, jours locaux [from, to). */
  period: { from: string; to: string };
  /** Couleur d'un jour Tempo (AAAA-MM-JJ) ; undefined si inconnue. Requis pour Tempo. */
  tempoColor?: (day: string) => TempoColor | undefined;
  /** Jour de sobriété EDF Zen Flex (AAAA-MM-JJ) ; absent : aucun (T57). */
  sobrietyDay?: (day: string) => boolean;
  /** Jour Éclair TotalEnergies (T84) ; undefined : jour absent du calendrier. */
  eclairDay?: (day: string) => boolean | undefined;
  /** Prix spot EPEX France de l'heure qui commence à `start`, en €/MWh (T58). */
  spotPrice?: (start: Date) => number | undefined;
  /** Prix spot moyen de la période (€/MWh), pour une heure sans prix connu. */
  spotFallback?: number;
}

export interface MonthBreakdown {
  energyCents: number;
  subscriptionCents: number;
  kwh: number;
  /** kWh du mois par créneau (mêmes clés que `bySlot` : « hp », « hc », « blue_hp »…). */
  slotKwh: Record<string, number>;
}

/** Coût d'un jour local (vue mois de la Vue d'ensemble). */
export interface DayBreakdown {
  energyCents: number;
  subscriptionCents: number;
  kwh: number;
}

export interface PricedResult {
  /** energyCents + subscriptionCents. */
  totalCents: number;
  /** Arrondi une seule fois sur la somme exacte : la somme des mois peut différer d'un centime. */
  energyCents: number;
  subscriptionCents: number;
  kwh: number;
  /** Clé AAAA-MM (mois local). */
  byMonth: Record<string, MonthBreakdown>;
  /** Clé AAAA-MM-JJ (jour local) ; arrondi par jour. */
  byDay: Record<string, DayBreakdown>;
  /** Clés : "base", "hp", "hc", puis les créneaux propres à chaque type de contrat. */
  bySlot: Record<string, { kwh: number; energyCents: number }>;
  /** kWh dont la ventilation a dû être supposée (total journalier sans créneau). */
  approximatedKwh: number;
  /** Jours Tempo de couleur inconnue, facturés en bleu. */
  assumedTempoDays: number;
  /** Jours absents du calendrier Éclair, supposés normaux (T84). */
  assumedEclairDays: number;
  /** Heures sans prix spot connu, facturées au prix spot moyen de la période (T58). */
  assumedSpotHours: number;
}
