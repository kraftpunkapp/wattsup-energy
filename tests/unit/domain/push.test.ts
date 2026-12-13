import { describe, expect, it } from "vitest";
import type { Alert } from "@/domain/alerts";
import { alertsPush, deviceLabel, isPushEndpoint } from "@/domain/push";

describe("deviceLabel", () => {
  it("navigateur et système", () => {
    expect(
      deviceLabel(
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Mobile Safari/537.36",
      ),
    ).toBe("Chrome sur Android");
    expect(
      deviceLabel(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
      ),
    ).toBe("Safari sur iPhone");
    expect(
      deviceLabel(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:131.0) Gecko/20100101 Firefox/131.0",
      ),
    ).toBe("Firefox sur Windows");
    expect(deviceLabel(null)).toBe("Appareil inconnu");
  });
});

const alert = (key: string, title: string): Alert => ({
  key,
  kind: "budget",
  level: 1,
  title,
  text: `${title} : détail`,
  href: "/?p=2026-10",
  action: "Voir",
  nav: "overview",
});

describe("alertsPush", () => {
  it("une alerte : son titre, son texte et sa page ; plusieurs : leur nombre", () => {
    expect(alertsPush([alert("a", "Dépense en hausse")])).toEqual({
      title: "Dépense en hausse",
      body: "Dépense en hausse : détail",
      url: "/?p=2026-10",
      tag: "wattsup-alertes",
    });
    expect(alertsPush([alert("a", "A"), alert("b", "B")])).toMatchObject({
      title: "2 alertes WattsUp",
      body: "A · B",
      url: "/",
    });
    expect(alertsPush([])).toBeNull();
  });
});

describe("isPushEndpoint", () => {
  it.each([
    "https://fcm.googleapis.com/fcm/send/abc:def",
    "https://updates.push.services.mozilla.com/wpush/v2/abc",
    "https://web.push.apple.com/QGoDe",
    "https://wns2-par02p.notify.windows.com/w/?token=abc",
  ])("accepte %s", (endpoint) => {
    expect(isPushEndpoint(endpoint)).toBe(true);
  });

  it.each([
    "http://fcm.googleapis.com/fcm/send/abc",
    "https://exemple.fr/fcm/send/abc",
    "https://fcm.googleapis.com.exemple.fr/abc",
    "https://fcm.googleapis.com:8443/abc",
    "https://user:mdp@fcm.googleapis.com/abc",
    "https://notify.windows.com.exemple.fr/abc",
    "https://localhost/abc",
    "https://169.254.169.254/latest/meta-data",
    "pas une adresse",
    // web-push se connecte avec `url.parse`, qui ne découpe pas l'hôte comme `new URL` :
    // ces adresses joindraient 127.0.0.1, postgres-partage et evil.example.
    "https://127.0.0.1%61.notify.windows.com/x",
    "https://postgres-partage;.notify.windows.com/x",
    "https://evil.example%61.notify.windows.com/x",
    // Au-delà de 255 caractères, `url.parse` rend un hôte vide : la requête irait à localhost.
    `https://${"a".repeat(260)}.notify.windows.com/x`,
  ])("refuse %s", (endpoint) => {
    expect(isPushEndpoint(endpoint)).toBe(false);
  });
});
