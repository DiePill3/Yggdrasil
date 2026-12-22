// PNG-Export der Gefechtskarte (aus Gefechtskarte.tsx gelöst, P20; Verhalten unverändert):
// Export-SVG kopieren, hochgeladene Bilder als data:-URL einbetten, auf ein Canvas zeichnen (doppelte Auflösung),
// Maßstab unten links ergänzen und als Datei anbieten.
import { api } from '../api';
import { FT_PRO_FELD } from '../hex';
import type { GefechtsDaten } from '../gefechtskarte';
import { FELD_PX, kartenPixel } from '../gefechtskarte';

async function alsDataUrlVon(url: string): Promise<string> {
  const blob = await (await fetch(url)).blob();
  return new Promise((ok, fehler) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => fehler(r.error);
    r.readAsDataURL(blob);
  });
}

export async function gefechtskartePng(o: {
  d: GefechtsDaten;
  welt: string;
  dateiname: string;
  /** zeichnet die Export-SVG mit diesen Daten und liefert eine Kopie */
  svgFuer: (d: GefechtsDaten) => SVGSVGElement;
  onFehler: (e: unknown) => void;
}) {
  const { d } = o;
  // Hochgeladene Stempel als data:-URL, sonst fehlen sie im Bild
  const urls = new Map<string, string>();
  try {
    const dateien = new Set([...d.eigene.map((e) => e.bild), ...d.figuren.flatMap((f) => (f.bild ? [f.bild] : []))]);
    for (const b of dateien) urls.set(b, await alsDataUrlVon(api.bildUrl(o.welt, b)));
  } catch (err) {
    o.onFehler(err);
  }
  const kopie = o.svgFuer(d);
  kopie.querySelectorAll('image').forEach((img) => {
    const datei = [...urls.keys()].find((b) => img.getAttribute('href') === api.bildUrl(o.welt, b));
    if (datei && urls.has(datei)) img.setAttribute('href', urls.get(datei)!);
  });
  const faktor = 2;
  const { b, h } = kartenPixel(d);
  kopie.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  kopie.setAttribute('width', String(Math.round(b * faktor)));
  kopie.setAttribute('height', String(Math.round(h * faktor)));
  kopie.removeAttribute('class');
  kopie.removeAttribute('style');
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(kopie)], { type: 'image/svg+xml' }));
  const c = document.createElement('canvas');
  c.width = Math.round(b * faktor);
  c.height = Math.round(h * faktor);
  const ctx = c.getContext('2d')!;
  try {
    const bild = new Image();
    await new Promise((ok, fehler) => {
      bild.onload = ok;
      bild.onerror = fehler;
      bild.src = url;
    });
    ctx.drawImage(bild, 0, 0);
  } catch (err) {
    return o.onFehler(err);
  } finally {
    URL.revokeObjectURL(url);
  }
  // Maßstab unten links: 4 Felder = 20 ft
  const lang = 4 * FELD_PX * faktor;
  ctx.fillStyle = '#fffdf9dd';
  ctx.fillRect(12, c.height - 46, lang + 20, 36);
  ctx.fillStyle = '#2e261f';
  ctx.fillRect(22, c.height - 20, lang, 5);
  ctx.font = `${12 * faktor * 0.75}px Georgia, serif`;
  ctx.fillText(`${4 * FT_PRO_FELD} ft (1 Feld = ${FT_PRO_FELD} ft)`, 22, c.height - 26);
  const blob: Blob | null = await new Promise((ok) => c.toBlob(ok, 'image/png'));
  if (!blob) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = o.dateiname;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
