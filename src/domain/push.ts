import type { Alert } from "./alerts";

// Notifications push (SPEC §9, T49) : nom lisible d'un appareil, adresses d'abonnement
// acceptées et contenu d'une notification d'alertes. Pur.

/** « Chrome sur Android », « Safari sur iPhone »… d'après l'en-tête User-Agent. */
export function deviceLabel(userAgent: string | null): string {
  const ua = userAgent ?? "";
  const os = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Mac OS X|Macintosh/.test(ua)
          ? "Mac"
          : /Windows/.test(ua)
            ? "Windows"
            : /Linux/.test(ua)
              ? "Linux"
              : null;
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Firefox\/|FxiOS/.test(ua)
      ? "Firefox"
      : /SamsungBrowser/.test(ua)
        ? "Samsung Internet"
        : /Chrome\/|CriOS/.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : null;
  if (browser && os) return `${browser} sur ${os}`;
  return browser ?? os ?? "Appareil inconnu";
}

/** Services push des navigateurs : Chrome et dérivés, Firefox, Safari, Edge. */
const PUSH_HOSTS = [
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
  "web.push.apple.com",
];
const PUSH_HOST_SUFFIXES = [".notify.windows.com"];
// web-push se connecte avec `url.parse`, qui ne découpe pas l'hôte comme `new URL` : seuls ces
// caractères, jusqu'à la première barre, sont lus pareil par les deux.
const PLAIN_ORIGIN = /^https:\/\/[a-z0-9.-]+\//i;
/** Longueur maximale d'un nom DNS ; au-delà de 255, `url.parse` rend un hôte vide. */
const MAX_HOST = 253;

/**
 * Adresse d'abonnement acceptable : https vers un service push connu, sans port ni
 * identifiants. Le serveur y envoie des requêtes : une adresse libre le ferait appeler un
 * service interne (SSRF).
 */
export function isPushEndpoint(endpoint: string): boolean {
  if (!PLAIN_ORIGIN.test(endpoint)) return false;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port !== "" || url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  if (host.length > MAX_HOST) return false;
  return PUSH_HOSTS.includes(host) || PUSH_HOST_SUFFIXES.some((s) => host.endsWith(s));
}

export interface PushPayload {
  title: string;
  body: string;
  /** Page ouverte au clic (chemin de l'appli). */
  url: string;
  /** Même tag : une nouvelle notification remplace la précédente au lieu de s'empiler. */
  tag: string;
}

/** Une notification pour les alertes nouvelles ou aggravées d'un passage. */
export function alertsPush(alerts: readonly Alert[]): PushPayload | null {
  const [first] = alerts;
  if (!first) return null;
  if (alerts.length === 1) {
    return { title: first.title, body: first.text, url: first.href, tag: "wattsup-alertes" };
  }
  return {
    title: `${alerts.length} alertes WattsUp`,
    body: alerts.map((a) => a.title).join(" · "),
    url: "/",
    tag: "wattsup-alertes",
  };
}
