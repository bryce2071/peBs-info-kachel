/**
 * Info-Kachel – frei einstellbare Kacheln für Home-Assistant-Dashboards (mit visuellem Editor).
 *
 * custom:info-kachel       eine Kachel: Kopfzeile (Icon + Titel), großer Hauptwert (Schrift automatisch
 *                          oder fest), beliebig viele Zeilen darunter (Zustand oder Attribut beliebiger
 *                          Entitäten), Ampelfarbe links nach Grenzen oder Zuständen, Aktion beim Antippen.
 *                          In einer Abschnitts-Ansicht ist jede Kachel eine eigene Karte – frei verschiebbar,
 *                          auch in andere Abschnitte („Zeilen“).
 * custom:info-kachel-container  eine Karte mit einer oder mehreren Reihen, jede mit Überschrift und beliebig vielen
 *                          Kacheln (Raster, Spalten automatisch oder fest). Im Editor Kacheln ziehen oder mit den
 *                          Pfeilen verschieben – innerhalb der Reihe und in andere Reihen; kopieren, ausschneiden
 *                          und in einer anderen Karte wieder einfügen.
 *
 * Werte: Zustand oder Attribut (auch verschachtelt, z. B. „transmitter.wechsel_am“). Formate: automatisch,
 * Zahl, Text, Datum, Datum + Uhrzeit, Uhrzeit, relativ („in 3 T 4 h“), Tage bis dahin.
 * Ampel: Grundfarbe + „ab Wert → Farbe“ (Zahlen; bei Datum/Zeit die Tage bis dahin) oder „Zustand → Farbe“ –
 * als Streifen links, als ganze Kachel (kräftig, Schriftfarbe passt sich an) oder leicht getönt.
 * Farben: Hintergrund für Karte und Kacheln, Farbwähler mit Standardfarben und eigenen, gespeicherten Farben.
 * Container: Titel bzw. Überschrift wahlweise links als erstes Feld der Reihe; Reihen automatisch sortieren
 * (z. B. nächster Termin zuerst).
 *
 * Quelle: https://github.com/bryce2071/peBs-ha-infokachel-card (MIT-Lizenz)
 */

const IK_VERSION = "1.6.1";
const NB = String.fromCharCode(160); // geschütztes Leerzeichen
const WT = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const ZUSTAND = "@zustand";
export const FARBEN = {
  gruen: "var(--success-color, #43a047)",
  orange: "#f0a020",
  rot: "var(--error-color, #db4437)",
  blau: "var(--info-color, #2a78d6)",
  lila: "#8e5bd0",
  grau: "var(--disabled-text-color, #9e9e9e)",
  gelb: "#fbc02d",
  weiss: "#ffffff",
  schwarz: "#212121",
  durchsichtig: "transparent",
};
const FARB_NAMEN = { gruen: "Grün", orange: "Orange", rot: "Rot", blau: "Blau", lila: "Lila", grau: "Grau", gelb: "Gelb", weiss: "Weiß", schwarz: "Schwarz", durchsichtig: "durchsichtig" };
const AMPEL_STILE = ["streifen", "voll", "leicht"];
const SORTIERUNGEN = [
  ["keine", "keine – wie im Editor angeordnet"],
  ["wert_auf", "nach Wert – kleinster bzw. nächster Termin zuerst"],
  ["wert_ab", "nach Wert – größter bzw. spätester zuerst"],
  ["ampel_auf", "nach Ampel-Wert – kleinster zuerst"],
  ["ampel_ab", "nach Ampel-Wert – größter zuerst"],
  ["titel", "nach Titel (A–Z)"],
];
const FORMATE = [
  ["auto", "automatisch"],
  ["zahl", "Zahl"],
  ["text", "Text"],
  ["datum", "Datum"],
  ["datum_zeit", "Datum und Uhrzeit"],
  ["zeit", "Uhrzeit"],
  ["relativ", "relativ (in 3 T 4 h)"],
  ["tage", "Tage bis dahin"],
];

// ---------- reine Hilfsfunktionen (ohne DOM, in Node testbar) ----------

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function pad(n) {
  return String(n).padStart(2, "0");
}

export function pfadWert(obj, pfad) {
  let v = obj;
  for (const k of String(pfad).split(".")) {
    if (v === null || v === undefined) return undefined;
    v = Array.isArray(v) && /^[0-9]+$/.test(k) ? v[Number(k)] : v[k];
  }
  return v;
}

/** Wert einer Entität: Zustand oder (verschachteltes) Attribut. */
export function wertHolen(hass, entity, attribut) {
  const st = hass && hass.states ? hass.states[entity] : null;
  if (!st) return { fehlt: true, entity };
  if (!attribut) return { wert: st.state, st, attr: null, entity };
  return { wert: pfadWert(st.attributes || {}, attribut), st, attr: attribut, entity };
}

const DATUM_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}(?:[T ][0-9]{2}:[0-9]{2}(?::[0-9]{2}(?:[.][0-9]+)?)?(?:Z|[+-][0-9]{2}:?[0-9]{2})?)?$/;

export function istDatum(v) {
  return typeof v === "string" && DATUM_RE.test(v.trim());
}

function nurDatum(v) {
  return typeof v === "string" && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(v.trim());
}

function zeitstempel(v) {
  if (nurDatum(v)) {
    const [j, m, t] = v.trim().split("-").map(Number);
    return new Date(j, m - 1, t, 12, 0, 0).getTime();
  }
  return Date.parse(v);
}

/** Zahl aus einem Wert; bei Datum/Zeit die Tage bis dahin (negativ = vorbei). */
export function zahlWert(v, jetzt = Date.now()) {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (s === "") return null;
  if (istDatum(s)) {
    const t = zeitstempel(s);
    return Number.isNaN(t) ? null : (t - jetzt) / 86400000;
  }
  const n = Number(s.replace(",", "."));
  return Number.isFinite(n) && /^[+-]?([0-9]+([.,][0-9]*)?|[.,][0-9]+)(e[+-]?[0-9]+)?$/i.test(s) ? n : null;
}

function teile(ms, tz) {
  const d = new Date(ms);
  try {
    const p = {};
    const f = new Intl.DateTimeFormat("en-GB", { timeZone: tz || undefined, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" });
    for (const x of f.formatToParts(d)) p[x.type] = x.value;
    const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday);
    return { j: p.year, m: p.month, t: p.day, h: p.hour === "24" ? "00" : p.hour, min: p.minute, wd };
  } catch (e) {
    return { j: String(d.getFullYear()), m: pad(d.getMonth() + 1), t: pad(d.getDate()), h: pad(d.getHours()), min: pad(d.getMinutes()), wd: d.getDay() };
  }
}

function kalenderTage(ms, jetzt, tz) {
  const a = teile(ms, tz);
  const h = teile(jetzt, tz);
  return Math.round((Date.UTC(+a.j, +a.m - 1, +a.t) - Date.UTC(+h.j, +h.m - 1, +h.t)) / 86400000);
}

function tagName(ms, jetzt, tz) {
  const a = teile(ms, tz);
  const h = teile(jetzt, tz);
  const diff = kalenderTage(ms, jetzt, tz);
  if (diff === 0) return "heute";
  if (diff === 1) return "morgen";
  if (diff === -1) return "gestern";
  return `${WT[a.wd]} ${a.t}.${a.m}.` + (a.j !== h.j ? a.j.slice(2) : "");
}

export function relativText(ms, jetzt) {
  let diff = ms - jetzt;
  const vorbei = diff < 0;
  diff = Math.abs(diff);
  const min = Math.round(diff / 60000);
  const t = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  let s;
  if (t > 0) s = `${t}${NB}T${h ? ` ${h}${NB}h` : ""}`;
  else if (h > 0) s = `${h}${NB}h${min % 60 ? ` ${min % 60}${NB}min` : ""}`;
  else s = `${min}${NB}min`;
  return vorbei ? `vor ${s}` : `in ${s}`;
}

function zahlText(n, nk, sprache) {
  const opt = nk === null || nk === undefined || nk === "" ? { maximumFractionDigits: Math.abs(n) >= 100 ? 0 : Math.abs(n) >= 10 ? 1 : 2 } : { minimumFractionDigits: Number(nk), maximumFractionDigits: Number(nk) };
  try {
    return n.toLocaleString(sprache || "de", opt);
  } catch (e) {
    return String(n);
  }
}

function kurzText(v) {
  if (Array.isArray(v)) return v.map((x) => (x !== null && typeof x === "object" ? JSON.stringify(x) : String(x))).join(", ");
  if (v !== null && typeof v === "object") return Object.entries(v).map(([k, x]) => `${k}: ${x !== null && typeof x === "object" ? JSON.stringify(x) : x}`).join(", ");
  return String(v);
}

/** Text und Einheit eines Werts. opt: format, nachkommastellen, einheit, tz, sprache. */
export function formatiere(hass, roh, opt = {}, jetzt = Date.now()) {
  if (!roh || roh.fehlt) return { text: "–", einheit: "", leer: true };
  const v = roh.wert;
  if (v === null || v === undefined || v === "" || v === "unknown" || v === "unavailable") return { text: "–", einheit: "", leer: true };
  const tz = opt.tz;
  const sprache = opt.sprache || "de";
  const st = roh.st || { attributes: {} };
  const autoEinheit = !roh.attr ? st.attributes.unit_of_measurement || "" : "";
  const einheit = opt.einheit !== undefined && opt.einheit !== null && opt.einheit !== "" ? String(opt.einheit) : autoEinheit;
  let f = opt.format || "auto";
  const datum = istDatum(typeof v === "string" ? v : "") || (!roh.attr && st.attributes.device_class === "timestamp");
  if (f === "auto") {
    if (datum && istDatum(String(v))) f = nurDatum(String(v)) ? "datum" : "datum_zeit";
    // Attribute als Text gespeichert (LOT, Seriennummer, PLZ …) bleiben Text; Zustände sind immer Text
    else if (zahlWert(v) !== null && typeof v !== "boolean" && !(roh.attr && typeof v === "string")) f = "zahl";
    else f = "text";
  }
  if (["datum", "datum_zeit", "zeit", "relativ", "tage"].includes(f)) {
    const ms = typeof v === "number" ? (v > 1e12 ? v : v * 1000) : zeitstempel(String(v));
    if (Number.isNaN(ms)) return { text: kurzText(v), einheit: "" };
    const p = teile(ms, tz);
    if (f === "datum") return { text: tagName(ms, jetzt, tz), einheit: "" };
    if (f === "datum_zeit") return { text: `${tagName(ms, jetzt, tz)} ${p.h}:${p.min}`, einheit: "" };
    if (f === "zeit") return { text: `${p.h}:${p.min}`, einheit: "" };
    if (f === "relativ") return { text: relativText(ms, jetzt), einheit: "" };
    const tage = nurDatum(String(v)) ? kalenderTage(ms, jetzt, tz) : (ms - jetzt) / 86400000;
    const nk = opt.nachkommastellen ?? 0;
    const txt = zahlText(tage, nk, sprache);
    return { text: txt, einheit: einheit || (txt === "1" || txt === "-1" ? "Tag" : "Tage") };
  }
  if (f === "zahl") {
    const n = zahlWert(v);
    if (n === null || typeof v === "boolean") return { text: kurzText(v), einheit: "" };
    let nk = opt.nachkommastellen;
    if ((nk === undefined || nk === null || nk === "") && !roh.attr && hass && hass.entities && hass.entities[roh.entity]) {
      const dp = hass.entities[roh.entity].display_precision;
      if (Number.isInteger(dp)) nk = dp;
    }
    return { text: zahlText(n, nk, sprache), einheit };
  }
  // Text: Zustände wie HA anzeigen (übersetzt), sonst roh
  if (!roh.attr && hass && typeof hass.formatEntityState === "function" && typeof v === "string") {
    try {
      const t = hass.formatEntityState(st);
      if (t && !einheit) return { text: t, einheit: "" };
    } catch (e) {
      /* egal */
    }
  }
  if (roh.attr && hass && typeof hass.formatEntityAttributeValue === "function" && !roh.attr.includes(".") && (typeof v === "string" || typeof v === "number")) {
    try {
      const t = hass.formatEntityAttributeValue(st, roh.attr);
      if (t !== undefined && t !== null && t !== "") return { text: String(t), einheit: "" };
    } catch (e) {
      /* egal */
    }
  }
  if (typeof v === "boolean") return { text: v ? "ja" : "nein", einheit: "" };
  return { text: kurzText(v), einheit };
}

/** Name einer Standardfarbe (gruen, Grün, GRÜN, Weiß …) oder null. */
export function farbName(f) {
  if (f === null || f === undefined) return null;
  const k = String(f).trim().toLowerCase().replace(/ü/g, "ue").replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ß/g, "ss");
  return Object.prototype.hasOwnProperty.call(FARBEN, k) ? k : null;
}

/** CSS-Farbe aus Name oder eigener Angabe. */
export function farbeCss(f) {
  if (f === null || f === undefined) return null;
  const t = String(f).trim();
  if (!t) return null;
  const name = farbName(t);
  if (name) return FARBEN[name];
  if (/^transparent$/i.test(t)) return "transparent";
  // eigene Farbe: #rrggbb, rgb(…), hsl(…), var(--…) – nur harmlose Zeichen
  return /^(#[0-9a-f]{3,8}|rgba?[(]|hsla?[(]|var[(])/i.test(t) && /^[#a-z0-9(),.%/ -]+$/i.test(t) ? t : null;
}

/** Anzeigename einer Farbe für Editor und Vorschau. */
export function farbText(f) {
  const n = farbName(f);
  return n ? FARB_NAMEN[n] : String(f ?? "");
}

/** Farbe als {r, g, b, a} (0–255, a 0–1) aus #hex, rgb()/rgba() oder color(srgb …); sonst null. */
export function rgbAus(s) {
  if (s === null || s === undefined) return null;
  const t = String(s).trim().toLowerCase();
  if (t === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
  let m = /^#([0-9a-f]{3,8})$/.exec(t);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = h.split("").map((x) => x + x).join("");
    if (h.length !== 6 && h.length !== 8) return null;
    const n = (i) => parseInt(h.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
  }
  // fester Hilfswert aus var(--x, #abc): der Ersatzwert zählt (die echte Farbe liest die Karte im Browser)
  m = /^var\(\s*--[a-z0-9_-]+\s*,\s*(.+)\)$/.exec(t);
  if (m) return rgbAus(m[1]);
  const zahl = (x, max) => {
    const p = String(x).trim();
    if (p.endsWith("%")) return (parseFloat(p) / 100) * max;
    return parseFloat(p);
  };
  m = /^rgba?\(([^)]*)\)$/.exec(t);
  if (m) {
    const teile = m[1].replace(/\//g, " ").split(/[\s,]+/).filter(Boolean);
    if (teile.length < 3) return null;
    const [r, g, b] = teile.slice(0, 3).map((x) => zahl(x, 255));
    const a = teile.length > 3 ? zahl(teile[3], 1) : 1;
    return [r, g, b, a].every(Number.isFinite) ? { r, g, b, a } : null;
  }
  m = /^color\(srgb\s+([^)]*)\)$/.exec(t);
  if (m) {
    const teile = m[1].replace(/\//g, " ").split(/\s+/).filter(Boolean);
    if (teile.length < 3) return null;
    const [r, g, b] = teile.slice(0, 3).map((x) => zahl(x, 1) * 255);
    const a = teile.length > 3 ? zahl(teile[3], 1) : 1;
    return [r, g, b, a].every(Number.isFinite) ? { r, g, b, a } : null;
  }
  return null;
}

/** Relative Helligkeit (0 = schwarz, 1 = weiß) nach sRGB. */
export function helligkeit(rgb) {
  const lin = (c) => {
    const x = Math.max(0, Math.min(255, c)) / 255;
    return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(rgb.r) + 0.7152 * lin(rgb.g) + 0.0722 * lin(rgb.b);
}

/** Passende Schrift auf einer Hintergrundfarbe: "hell", "dunkel" oder null (durchsichtig/unbekannt). */
export function schriftFuer(farbe) {
  const rgb = typeof farbe === "object" && farbe ? farbe : rgbAus(farbe);
  if (!rgb || rgb.a < 0.5) return null;
  return helligkeit(rgb) < 0.3 ? "hell" : "dunkel";
}

/** Ampelfarbe (CSS) einer Kachel oder null. */
export function ampelFarbe(cfg, hass, hauptRoh, jetzt = Date.now()) {
  const a = (cfg && cfg.ampel) || {};
  if (!a.modus || a.modus === "aus") return null;
  // eigene Entität, sonst ein Attribut der Kachel-Entität, sonst der Hauptwert
  const roh = a.entity ? wertHolen(hass, a.entity, a.attribut) : a.attribut ? wertHolen(hass, cfg.entity, a.attribut) : hauptRoh;
  if (!roh || roh.fehlt) return null;
  if (a.modus === "zustaende") {
    const w = String(roh.wert ?? "").trim().toLowerCase();
    const anzeige = formatiere(hass, roh, {}, jetzt).text.trim().toLowerCase();
    const z = (a.zustaende || []).find((x) => {
      const s = String(x.wert ?? "").trim().toLowerCase();
      return s !== "" && (s === w || s === anzeige);
    });
    return farbeCss(z ? z.farbe : a.sonst);
  }
  const x = zahlWert(roh.wert, jetzt);
  if (x === null) return farbeCss(a.sonst);
  let farbe = a.grund;
  const grenzen = (a.grenzen || []).filter((g) => g && g.ab !== "" && g.ab !== null && g.ab !== undefined && Number.isFinite(Number(g.ab)))
    .sort((p, q) => Number(p.ab) - Number(q.ab));
  for (const g of grenzen) if (x >= Number(g.ab)) farbe = g.farbe;
  return farbeCss(farbe);
}

function standardTitel(hass, cfg) {
  if (cfg.titel) return cfg.titel;
  const st = cfg.entity && hass && hass.states ? hass.states[cfg.entity] : null;
  if (!st) return cfg.entity || "Kachel";
  const name = st.attributes.friendly_name || cfg.entity;
  if (cfg.attribut && !cfg.titel) {
    const letzter = String(cfg.attribut).split(".").pop().replace(/_/g, " ");
    return `${name} · ${letzter}`;
  }
  return name;
}

function standardIcon(hass, cfg) {
  if (cfg.icon) return cfg.icon;
  const st = cfg.entity && hass && hass.states ? hass.states[cfg.entity] : null;
  return (st && st.attributes.icon) || "mdi:information-outline";
}

function optionen(hass, x, tz) {
  return { format: x.format, nachkommastellen: x.nachkommastellen, einheit: x.einheit, tz, sprache: (hass && hass.locale && hass.locale.language) || "de" };
}

// Trendpfeil neben dem Hauptwert: Drehung (Grad, 0 = nach rechts), Stufe 0 gleich, 1 langsam, 2 schnell, 3 sehr schnell
const TREND_PFEILE = {
  "\u2192": [0, 0], "\u2197": [-45, 1], "\u2191": [-90, 2], "\u21C8": [-90, 3], "\u2198": [45, 1], "\u2193": [90, 2], "\u21CA": [90, 3],
};
// Nightscout/xDrip nennen die Richtung beim Namen (Attribut „direction“) – seit 1.6.0 gilt das wie ein Pfeilzeichen
const TREND_NAMEN = {
  flat: "\u2192", fortyfiveup: "\u2197", fortyfivedown: "\u2198", singleup: "\u2191", singledown: "\u2193", doubleup: "\u21C8", doubledown: "\u21CA",
};
const TREND_FARBEN = ["var(--success-color, #43a047)", "#ef7d00", "var(--error-color, #db4437)", "var(--error-color, #db4437)"];

/** Drehung, Stufe und Farbe zu einem Pfeilzeichen (→ ↗ ↑ ⇈ ↘ ↓ ⇊) oder einem Richtungsnamen (Flat, FortyFiveUp …), sonst null. */
export function trendAus(wert) {
  let z = String(wert ?? "").replace(/[\uFE0E\uFE0F]/g, "").trim();
  const name = z.toLowerCase().replace(/[^a-z]/g, "");
  if (Object.prototype.hasOwnProperty.call(TREND_NAMEN, name)) z = TREND_NAMEN[name];
  if (!Object.prototype.hasOwnProperty.call(TREND_PFEILE, z)) return null;
  const [grad, stufe] = TREND_PFEILE[z];
  return { grad, stufe, farbe: TREND_FARBEN[stufe] };
}

function trendHtml(cfg, hass) {
  const t = cfg.trend;
  if (!t || !(t.attribut || t.entity)) return "";
  const p = trendAus(wertHolen(hass, t.entity || cfg.entity, t.attribut).wert);
  if (!p) return "";
  const text = ["gleichbleibend", "ändert sich", "ändert sich schnell", "ändert sich sehr schnell"][p.stufe];
  const name = p.stufe === 0 ? text : text.replace("ändert sich", p.grad < 0 ? "steigt" : "fällt");
  // selbst gezeichnet: Pfeilzeichen sehen je nach Gerät verschieden aus (am Handy teils als Emoji)
  const pfade = p.stufe === 3 ? "M3 6.2h17M15.8 2l4.2 4.2-4.2 4.2M3 17.8h17M15.8 13.6l4.2 4.2-4.2 4.2" : "M3 12h17M12.5 4.5L20 12l-7.5 7.5";
  return `<span class="trend" role="img" aria-label="${name}" title="${name}" style="color:${p.farbe}"><svg viewBox="0 0 24 24" style="transform:rotate(${p.grad}deg)"><path d="${pfade}"/></svg></span>`;
}

/** HTML einer Kachel (ohne Rahmen). innen = Kachel im Container (grauer Hintergrund).
 *  vorgaben (aus dem Container): hintergrund = Hintergrund aller Kacheln, ampel_stil = Darstellung der Ampel. */
export function kachelHtml(cfg, hass, jetzt = Date.now(), innen = false, index = 0, reihe = 0, vorgaben = {}) {
  const tz = hass && hass.config ? hass.config.time_zone : undefined;
  const haupt = cfg.entity ? wertHolen(hass, cfg.entity, cfg.attribut) : { fehlt: true };
  const hw = cfg.entity ? formatiere(hass, haupt, optionen(hass, cfg, tz), jetzt) : { text: "–", einheit: "", leer: true };
  const farbe = ampelFarbe(cfg, hass, haupt, jetzt);
  const astil = farbe ? ampelStil(cfg, vorgaben && vorgaben.ampel_stil) : "streifen";
  const hg = farbeCss(cfg.hintergrund) || farbeCss(vorgaben && vorgaben.hintergrund);
  // Schriftfarbe passt sich an, wo die Karte selbst eine Fläche einfärbt (eigener Hintergrund, ganze Kachel in Ampelfarbe)
  const kontrast = !!hg || astil === "voll";
  const zeilen = (cfg.zeilen || []).map((z) => {
    let text;
    let einheit = "";
    if (z.text !== undefined && z.text !== null && z.text !== "" && !z.entity && !z.attribut) {
      text = String(z.text);
    } else {
      const roh = wertHolen(hass, z.entity || cfg.entity, z.attribut);
      const w = formatiere(hass, roh, optionen(hass, z, tz), jetzt);
      text = w.text;
      einheit = w.einheit;
    }
    return `<div class="zl">${z.label ? `<span class="zlab">${esc(z.label)}</span> ` : ""}<span class="zw">${esc(text)}${einheit ? NB + esc(einheit) : ""}</span></div>`;
  }).join("");
  const px = cfg.schrift && cfg.schrift !== "auto" && Number(cfg.schrift) > 0 ? Number(cfg.schrift) : null;
  const fehlt = cfg.entity && haupt.fehlt;
  const breite = innen && Number(cfg.breite) > 1 ? Math.min(6, Math.round(Number(cfg.breite))) : 0;
  const klickbar = cfg.aktion !== "keine" && (cfg.aktion === "seite" ? !!cfg.pfad : !!cfg.entity);
  const stil = (farbe ? `--ik-farbe:${farbe};` : "") + (hg ? `--ik-hg:${hg};` : "") + (innen && cfg.rechts ? `grid-column:${breite ? `span ${breite}` : "auto"} / -1;` : breite ? `grid-column:span ${breite};` : "");
  const klassen = (innen ? " innen" : "") + (farbe ? " farbig" : "") + (farbe && astil !== "streifen" ? " " + astil : "") + (hg ? " hg" : "")
    + (kontrast ? " kontrast" : "") + (klickbar ? " klickbar" : "");
  return `<div class="ik${klassen}" data-r="${reihe}" data-i="${index}"${stil ? ` style="${stil}"` : ""}${klickbar ? ` role="button" tabindex="0"` : ""}>
  <div class="kopf"><ha-icon icon="${esc(standardIcon(hass, cfg))}"></ha-icon><span class="titel">${esc(standardTitel(hass, cfg))}</span></div>
  ${cfg.entity ? `<div class="haupt${px ? " fest" : " auto"}"${px ? ` style="font-size:${px}px"` : ""}><span class="wert">${esc(fehlt ? "?" : hw.text)}</span>${hw.einheit && !fehlt ? `<span class="einheit">${esc(hw.einheit)}</span>` : ""}${fehlt || hw.leer ? "" : trendHtml(cfg, hass)}</div>` : ""}
  ${zeilen ? `<div class="zeilen">${zeilen}</div>` : ""}
  ${fehlt ? `<div class="zl warn">Entität ${esc(cfg.entity)} fehlt</div>` : ""}
</div>`;
}

/** Reihen des Containers; Kurzform „kacheln:“ ohne Reihen = eine Reihe. */
export function reihenVon(cfg) {
  if (cfg && Array.isArray(cfg.reihen)) {
    return cfg.reihen.filter((r) => r && typeof r === "object").map((r) => ({ ...r, kacheln: Array.isArray(r.kacheln) ? r.kacheln : [] }));
  }
  if (cfg && Array.isArray(cfg.kacheln)) return [{ kacheln: cfg.kacheln, sortierung: cfg.sortierung }];
  return [];
}

const LEER_WERTE = ["", "unknown", "unavailable", "none", "null"];

/** Sortierschlüssel einer Kachel: rang 0 = Zahl/Datum (n), 1 = Text (s), 2 = kein Wert (immer ans Ende). */
export function sortierSchluessel(k, art, hass, jetzt = Date.now()) {
  if (art === "titel") return { rang: 1, s: String(standardTitel(hass, k) || "") };
  let roh;
  let zahlNach = "wert";
  const a = (k && k.ampel) || {};
  if (art === "ampel" && a.modus && a.modus !== "aus") {
    roh = a.entity ? wertHolen(hass, a.entity, a.attribut) : a.attribut ? wertHolen(hass, k.entity, a.attribut) : wertHolen(hass, k.entity, k.attribut);
    zahlNach = a.modus === "zustaende" ? "text" : "ampel";
  } else {
    roh = k && k.entity ? wertHolen(hass, k.entity, k.attribut) : { fehlt: true };
  }
  if (!roh || roh.fehlt) return { rang: 2 };
  const v = roh.wert;
  if (v === null || v === undefined || (typeof v === "string" && LEER_WERTE.includes(v.trim().toLowerCase()))) return { rang: 2 };
  if (zahlNach !== "text") {
    if (typeof v === "string" && istDatum(v)) {
      const t = zeitstempel(v.trim());
      if (!Number.isNaN(t)) return { rang: 0, n: zahlNach === "ampel" ? (t - jetzt) / 86400000 : t };
    }
    const n = zahlWert(v, jetzt);
    if (n !== null) return { rang: 0, n };
  }
  if (typeof v === "object") return { rang: 1, s: kurzText(v) };
  return { rang: 1, s: String(v) };
}

/** Reihenfolge der Kacheln einer Reihe als Liste der ursprünglichen Indizes (bei Gleichstand wie im Editor). */
export function sortierteIndizes(kacheln, modus, hass, jetzt = Date.now()) {
  const idx = (kacheln || []).map((_, i) => i);
  if (!modus || modus === "keine") return idx;
  const art = modus === "titel" ? "titel" : String(modus).startsWith("ampel") ? "ampel" : String(modus).startsWith("wert") ? "wert" : null;
  if (!art) return idx;
  const ab = String(modus).endsWith("_ab");
  const sch = kacheln.map((k) => sortierSchluessel(k || {}, art, hass, jetzt));
  idx.sort((i, j) => {
    const p = sch[i];
    const q = sch[j];
    if (p.rang !== q.rang) return p.rang - q.rang;
    let d = 0;
    if (p.rang === 0) d = p.n - q.n;
    else if (p.rang === 1) d = p.s.localeCompare(q.s, "de", { numeric: true, sensitivity: "base" });
    if (ab) d = -d;
    return d || i - j;
  });
  return idx;
}

/** Ampel-Darstellung einer Kachel: eigene Einstellung, sonst die des Containers, sonst Streifen. */
export function ampelStil(cfg, vorgabe) {
  const s = cfg && cfg.ampel ? cfg.ampel.stil : undefined;
  if (AMPEL_STILE.includes(s)) return s;
  return AMPEL_STILE.includes(vorgabe) ? vorgabe : "streifen";
}

/** Alle Attribute einer Entität (verschachtelt als Pfad) mit Vorschau – für die Auswahl im Editor. */
export function attributListe(st, tiefe = 3) {
  const aus = [];
  const geh = (obj, praefix, t) => {
    for (const [k, v] of Object.entries(obj || {})) {
      const pfad = praefix ? `${praefix}.${k}` : k;
      if (v !== null && typeof v === "object" && !Array.isArray(v) && t > 1 && Object.keys(v).length && Object.keys(v).length <= 40) {
        aus.push({ pfad, vorschau: "{…}" });
        geh(v, pfad, t - 1);
      } else {
        let s = Array.isArray(v) ? `[${v.length}]` : v === null ? "–" : String(v);
        if (s.length > 40) s = s.slice(0, 39) + "…";
        aus.push({ pfad, vorschau: s });
      }
    }
  };
  if (st) geh(st.attributes, "", tiefe);
  return aus;
}

/** Konfiguration aufräumen: leere Werte weg, damit das YAML übersichtlich bleibt. */
export function sauber(o) {
  if (Array.isArray(o)) return o.map(sauber);
  if (o && typeof o === "object") {
    const aus = {};
    for (const [k, v] of Object.entries(o)) {
      if (v === undefined || v === null || v === "") continue;
      const s = sauber(v);
      if (Array.isArray(s) && !s.length && k !== "kacheln") continue;
      if (s && typeof s === "object" && !Array.isArray(s) && !Object.keys(s).length) continue;
      aus[k] = s;
    }
    return aus;
  }
  return o;
}

// ---------- CSS ----------

const KACHEL_CSS = `
:host { display: block; }
.ik { box-sizing: border-box; position: relative; display: flex; flex-direction: column; gap: 1px; min-width: 0; height: 100%;
  border-radius: var(--ha-card-border-radius, 12px); padding: 9px 11px; overflow: hidden; color: var(--primary-text-color);
  border-left: 4px solid var(--ik-farbe, transparent); }
.ik.innen { border-radius: 12px; background-color: var(--secondary-background-color, rgba(127,127,127,.08)); }
.ik.hg { background-color: var(--ik-hg); }
.ik.voll.farbig { background-color: var(--ik-farbe); border-left-color: transparent; }
.ik.leicht.farbig { --ik-tint: color-mix(in srgb, var(--ik-farbe) 24%, transparent); background-image: linear-gradient(var(--ik-tint), var(--ik-tint)); }
.ik.schrift-hell { --primary-text-color: #ffffff; --secondary-text-color: rgba(255,255,255,.82); color: var(--primary-text-color); }
.ik.schrift-dunkel { --primary-text-color: rgba(0,0,0,.87); --secondary-text-color: rgba(0,0,0,.64); color: var(--primary-text-color); }
.ik.schrift-hell .zl.warn, .ik.schrift-dunkel .zl.warn { color: var(--primary-text-color); font-weight: 600; }
.ik.klickbar { cursor: pointer; }
.ik:focus-visible { outline: 2px solid var(--primary-color); outline-offset: -2px; }
.kopf { display: flex; align-items: center; gap: 6px; font-size: .84em; color: var(--secondary-text-color); min-width: 0; margin-bottom: 2px; }
.kopf ha-icon { --mdc-icon-size: 18px; flex: none; }
.titel { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.haupt { display: flex; align-items: baseline; gap: 5px; white-space: nowrap; overflow: hidden; line-height: 1.15; min-width: 0; }
.haupt.auto { font-size: 1.6em; }
.wert { font-weight: 600; overflow: hidden; text-overflow: ellipsis; }
.einheit { font-size: .55em; color: var(--secondary-text-color); font-weight: 400; flex: none; }
.trend { flex: none; align-self: center; display: inline-flex; margin-left: 2px; }
.trend svg { width: 1.2em; height: 1.2em; margin: -.1em 0; fill: none; stroke: currentColor; stroke-width: 3.4; stroke-linecap: round; stroke-linejoin: round; }
.ik.voll.farbig .trend { color: var(--primary-text-color) !important; }
.zeilen { display: flex; flex-direction: column; gap: 1px; margin-top: 3px; min-width: 0; }
.zl { font-size: .76em; color: var(--secondary-text-color); line-height: 1.3; overflow: hidden; overflow-wrap: anywhere;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.zl .zw { color: var(--primary-text-color); }
.zl.warn { color: var(--error-color, #db4437); }
`;

const KARTE_CSS = `
ha-card { height: 100%; overflow: hidden; }
`;

const CONTAINER_CSS = `
ha-card { padding: 10px 12px 12px; }
.karten-titel { display: flex; align-items: center; gap: 8px; font-size: 1.1em; font-weight: 500; margin: 2px 2px 10px; color: var(--primary-text-color); }
.karten-titel ha-icon { --mdc-icon-size: 20px; color: var(--secondary-text-color); }
.titel-zelle { box-sizing: border-box; display: flex; flex-direction: column; justify-content: center; align-items: flex-start; gap: 4px;
  min-width: 0; padding: 6px 6px 6px 4px; color: var(--primary-text-color); font-weight: 500; line-height: 1.25; }
.titel-zelle.karte { font-size: 1.1em; }
.titel-zelle.reihe { font-size: .95em; color: var(--secondary-text-color); }
.titel-zelle ha-icon { --mdc-icon-size: 26px; color: var(--secondary-text-color); flex: none; }
.titel-zelle span { max-width: 100%; overflow: hidden; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; }
ha-card.karte-hell .karten-titel, ha-card.karte-hell .reihen-kopf, ha-card.karte-hell .titel-zelle, ha-card.karte-hell .leer {
  --primary-text-color: #ffffff; --secondary-text-color: rgba(255,255,255,.82); }
ha-card.karte-dunkel .karten-titel, ha-card.karte-dunkel .reihen-kopf, ha-card.karte-dunkel .titel-zelle, ha-card.karte-dunkel .leer {
  --primary-text-color: rgba(0,0,0,.87); --secondary-text-color: rgba(0,0,0,.64); }
.reihe + .reihe { margin-top: 12px; }
.reihen-kopf { display: flex; align-items: center; gap: 6px; font-size: .9em; font-weight: 500; color: var(--secondary-text-color); margin: 2px 2px 6px; min-width: 0; }
.reihen-kopf span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.reihen-kopf ha-icon { --mdc-icon-size: 18px; flex: none; }
.raster { display: grid; gap: 8px; grid-template-columns: repeat(auto-fill, minmax(min(var(--ik-min, 140px), 100%), 1fr)); }
.raster.strecken { grid-template-columns: repeat(auto-fit, minmax(min(var(--ik-min, 140px), 100%), 1fr)); }
.raster.fest { grid-template-columns: repeat(var(--ik-spalten), minmax(0, 1fr)); }
.ik.innen { min-height: var(--ik-hoehe, 0); }
.leer { color: var(--secondary-text-color); padding: 10px; text-align: center; font-size: .85em; grid-column: 1 / -1; }
`;

// Hauptwert so groß wie möglich, ohne abgeschnitten zu werden (Schrift „automatisch“)
function schriftAnpassen(wurzel) {
  for (const h of wurzel.querySelectorAll(".haupt.auto")) {
    h.style.fontSize = "";
    const w = h.querySelector(".wert");
    const zuBreit = () => h.scrollWidth > h.clientWidth + 1 || (w && w.scrollWidth > w.clientWidth + 1);
    const basis = parseFloat(getComputedStyle(h).fontSize) || 24;
    let gr = basis;
    let n = 0;
    while (zuBreit() && gr > 11 && n < 40) {
      gr -= 1;
      h.style.fontSize = gr + "px";
      n++;
    }
  }
}

// Schriftfarbe auf eingefärbten Flächen: hell oder dunkel je nach der vom Browser aufgelösten Hintergrundfarbe
// (so zählen auch Farben aus dem Design wie var(--primary-color)). Durchsichtige Kacheln richten sich nach der Karte.
function kontrastAnpassen(wurzel) {
  if (typeof getComputedStyle !== "function") return;
  const karte = wurzel.querySelector("ha-card.kontrast-karte");
  let kk = null;
  if (karte) {
    kk = schriftFuer(rgbAus(getComputedStyle(karte).backgroundColor));
    karte.classList.toggle("karte-hell", kk === "hell");
    karte.classList.toggle("karte-dunkel", kk === "dunkel");
  }
  for (const el of wurzel.querySelectorAll(".ik.kontrast")) {
    const k = schriftFuer(rgbAus(getComputedStyle(el).backgroundColor)) || kk;
    el.classList.toggle("schrift-hell", k === "hell");
    el.classList.toggle("schrift-dunkel", k === "dunkel");
  }
}

function aktionAusfuehren(el, cfg) {
  const a = cfg.aktion || "mehr";
  if (a === "keine") return;
  if (a === "seite" && cfg.pfad) {
    if (/^https?:/i.test(cfg.pfad)) {
      window.open(cfg.pfad, "_blank", "noopener");
      return;
    }
    history.pushState(null, "", cfg.pfad);
    window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
    return;
  }
  const ent = cfg.entity;
  if (ent) el.dispatchEvent(new CustomEvent("hass-more-info", { bubbles: true, composed: true, detail: { entityId: ent } }));
}

function relevanteEntitaeten(cfgs) {
  const s = new Set();
  for (const c of cfgs) {
    if (c.entity) s.add(c.entity);
    for (const z of c.zeilen || []) if (z.entity) s.add(z.entity);
    if (c.ampel && c.ampel.entity) s.add(c.ampel.entity);
    if (c.trend && c.trend.entity) s.add(c.trend.entity);
  }
  return [...s];
}

// ------------------------------------------------------------------ Position halten (gleich in allen peBs-Karten)
// Was man antippt, bleibt beim Neuzeichnen der Karte genau an seiner Stelle auf dem Bildschirm – auch wenn sie kurz
// nachlädt (solange hält die Karte ihre Höhe). Verschwindet es (z. B. ein erledigter Eintrag), rückt das Nächste an
// seine Stelle. Zeichnet die Karte ohne Tippen neu (neue Daten), bleibt stehen, was oben im Bild ist. Rollt man selbst
// (Wischen, Mausrad, Tasten), tippt man außerhalb der Karte oder ändert sich die Größe des Bildes (Tastatur auf dem
// Handy), hält der Baustein nichts mehr fest; Elemente in einem Fenster über der Seite hält er nie. Von selbst rollt
// eine Karte nie mehr ganz nach oben: PebsPosition.zeigen(el) bringt Aufgeklapptes nur so weit ins Bild, dass sein
// Anfang zu sehen ist ({ ganz: true }: das ganze Element, wenn es passt); nur Sprünge aus einer anderen Karte dürfen
// mit { oben: true } an den oberen Rand. Erkannt werden Elemente am Merkmal (data-…, id, name, for, href; sonst Tag und
// Klassen) und ihrer Nummer darunter – so übersteht der Halt das Neuzeichnen (innerHTML).
// „Weitere zeigen“ (Attribut data-pebs-weiter am Knopf, bei Umschaltern nur im zugeklappten Zustand): gehalten wird,
// was über dem Knopf steht, nicht der Knopf oder das Nächste – neue Zeilen wachsen nach unten, die Ansicht bleibt stehen.
// Einbinden: PebsPosition.anbinden(this.shadowRoot) direkt nach attachShadow; mehrfaches Anbinden schadet nicht.
class PebsPosition {
  static anbinden(wurzel) {
    if (!wurzel || typeof MutationObserver === "undefined" || typeof wurzel.addEventListener !== "function") return null;
    let p = PebsPosition.gebunden.get(wurzel);
    if (!p) {
      try {
        p = new PebsPosition(wurzel);
      } catch (_e) {
        return null; // Tests ohne echtes DOM: ohne Halt
      }
      PebsPosition.gebunden.set(wurzel, p);
    }
    return p;
  }

  // Element ins Bild bringen, ohne zu springen: nur wenn sein Anfang nicht zu sehen ist, und nur so weit wie nötig.
  static zeigen(el, { oben = false, ganz = false, glatt = true } = {}) {
    if (!el?.isConnected || typeof el.getBoundingClientRect !== "function") return;
    for (const w of [el.shadowRoot, el.getRootNode?.()]) {
      const p = w && PebsPosition.gebunden.get(w);
      if (!p) continue;
      p.loslassen(); // die Karte will selbst dorthin – nichts mehr festhalten …
      p.frei = Date.now() + 1200; // … auch nicht beim gleich folgenden Neuzeichnen
    }
    const r = el.getBoundingClientRect();
    if (!r.height && !r.width) return;
    const kopf = PebsPosition.kopf(el);
    const hoehe = window.innerHeight || document.documentElement.clientHeight || 0;
    let dy = 0;
    if (oben || r.top < kopf) dy = r.top - kopf - 8;
    else {
      // so viel vom Anfang soll zu sehen sein: ein Drittel des Bildes – mit ganz das ganze Element, wenn es passt
      const passt = ganz && r.height <= hoehe - kopf - 16;
      const anfang = passt ? r.height : Math.min(r.height, Math.max(80, (hoehe - kopf) * 0.33));
      if (r.top + anfang > hoehe) dy = Math.min(r.top + anfang - hoehe + 8, r.top - kopf - 8);
    }
    if (Math.abs(dy) >= 1) PebsPosition.rollen(el, dy, glatt);
  }

  // Unterkante der Kopfleiste von Home Assistant (Titel und Tabs) – darunter beginnt das Sichtbare
  static kopf(start) {
    let n = start;
    for (let i = 0; i < 40 && n; i += 1) {
      const host = n.getRootNode?.()?.host;
      if (!host) break;
      if (host.localName === "hui-root") {
        const r = host.shadowRoot?.querySelector(".header")?.getBoundingClientRect();
        if (r) return r.height > 0 ? Math.max(0, r.bottom) : 0;
        break;
      }
      n = host;
    }
    try {
      const h = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--header-height"));
      return Number.isFinite(h) && h > 0 ? h : 56;
    } catch (_e) {
      return 56;
    }
  }

  // Der Bereich, in dem die Karte rollt (in Home Assistant meist die ganze Seite)
  static rollbar(start) {
    for (let n = start; n;) {
      n = n.assignedSlot || n.parentElement || n.parentNode?.host || null;
      if (!n || n === document.body || n === document.documentElement) break;
      let oy = "";
      try {
        oy = getComputedStyle(n).overflowY;
      } catch (_e) {
        oy = "";
      }
      if (["auto", "scroll", "overlay"].includes(oy) && n.scrollHeight > n.clientHeight + 1) return n;
    }
    return document.scrollingElement || document.documentElement;
  }

  // Rollen; gibt den Bereich zurück und wie weit er sich (sofort) bewegt hat
  static rollen(start, dy, glatt = false) {
    const s = PebsPosition.rollbar(start);
    const vorher = s.scrollTop;
    let ruhig = false;
    try {
      ruhig = matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch (_e) {
      ruhig = false;
    }
    try {
      s.scrollBy({ top: dy, behavior: glatt && !ruhig ? "smooth" : "instant" });
    } catch (_e) {
      s.scrollTop += dy;
    }
    return { s, bewegt: s.scrollTop - vorher };
  }

  // Merkmal eines Elements, das das Neuzeichnen übersteht (leer: keins)
  static merkmal(el) {
    if (!el || el.nodeType !== 1 || !el.attributes) return "";
    const teile = [];
    for (const a of el.attributes) {
      const stark = (a.name.startsWith("data-") && !a.name.startsWith("data-pebs")) ||
        ["id", "name", "for", "href"].includes(a.name);
      if (stark && a.value.length <= 300) teile.push(`[${a.name}="${window.CSS.escape(a.value)}"]`);
    }
    if (teile.length) return el.localName + teile.join("");
    const klassen = [...(el.classList || [])].filter((k) => !/^(auf|zu|offen|aktiv|an|aus|busy|laeuft|neu|gewaehlt|markiert)$/.test(k));
    return klassen.length ? el.localName + klassen.map((k) => `.${window.CSS.escape(k)}`).join("") : "";
  }

  static global() {
    if (PebsPosition.angemeldet) return;
    PebsPosition.angemeldet = true;
    const nutzer = () => {
      const t = Date.now();
      for (const p of PebsPosition.alle) {
        if (!p.wurzel.host?.isConnected) PebsPosition.alle.delete(p); // kommt beim nächsten Tippen wieder dazu
        p.bewegt = t;
        p.loslassen();
      }
    };
    let startY = null;
    window.addEventListener("wheel", nutzer, { passive: true, capture: true });
    window.addEventListener("touchstart", (ev) => { startY = ev.touches?.[0]?.clientY ?? null; }, { passive: true, capture: true });
    window.addEventListener("touchmove", (ev) => {
      const y = ev.touches?.[0]?.clientY;
      if (startY === null || y === undefined || Math.abs(y - startY) > 10) nutzer(); // kleines Zittern beim Tippen zählt nicht
    }, { passive: true, capture: true });
    window.addEventListener("keydown", (ev) => {
      const t = ev.composedPath?.()[0];
      if (t && (t.isContentEditable || ["input", "textarea", "select"].includes(t.localName))) return;
      if (["PageDown", "PageUp", "ArrowDown", "ArrowUp", "Home", "End", " "].includes(ev.key)) nutzer();
    }, true);
    // Ein Tipp außerhalb einer Karte (auch auf die Bildlaufleiste) beendet ihren Halt
    window.addEventListener("pointerdown", (ev) => {
      const pfad = ev.composedPath?.() || [];
      for (const p of PebsPosition.alle) if (!pfad.includes(p.wurzel)) p.loslassen();
    }, { passive: true, capture: true });
    // Tastatur auf dem Handy, Drehen, anderes Fenster: das Bild ändert sich – der Browser rollt dann selbst
    window.addEventListener("resize", nutzer, { passive: true });
    window.visualViewport?.addEventListener("resize", nutzer, { passive: true });
  }

  constructor(wurzel) {
    this.wurzel = wurzel;
    this.halt = null; // nach dem Tippen: { kette, seit, ende, max, hoehe }
    this.oben = null; // ohne Tippen: was oben im Bild ist
    this.bewegt = 0;
    this.gerollt = 0;
    this.min = null;
    this.box = null;
    this.uhr = null;
    this.bild = 0;
    this.frei = 0; // bis dahin hält der Baustein nichts fest (die Karte rollt selbst, zeigen)
    const merken = (ev) => this.tippen(ev);
    wurzel.addEventListener("pointerdown", merken, true);
    wurzel.addEventListener("click", merken, true);
    wurzel.addEventListener("change", merken, true);
    wurzel.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") merken(ev); }, true);
    PebsPosition.global();
    this.zeichnenAbfangen();
    this.beob = new MutationObserver(() => this.neu());
    this.beob.observe(wurzel, { childList: true, subtree: true });
  }

  // Zeichnet die Karte alles neu (wurzel.innerHTML = …), ist die neue ha-card einen Moment lang leer. Der Browser
  // rollte dann ganz nach oben. Deshalb vorher die Höhe festhalten; neu() gibt sie wieder frei.
  zeichnenAbfangen() {
    const art = typeof ShadowRoot === "undefined" ? null : Object.getOwnPropertyDescriptor(ShadowRoot.prototype, "innerHTML")
      || Object.getOwnPropertyDescriptor(window.Element?.prototype || {}, "innerHTML");
    if (!art?.set || !(this.wurzel instanceof ShadowRoot)) return;
    const p = this;
    Object.defineProperty(this.wurzel, "innerHTML", {
      configurable: true,
      get() { return art.get.call(this); },
      set(html) {
        const host = this.host;
        if (!p.min && host?.isConnected && host.style) {
          const h = host.getBoundingClientRect().height;
          if (h && PebsPosition.rollbar(host).scrollTop >= 1) {
            p.min = { alt: host.style.minHeight };
            host.style.minHeight = `${Math.round(h)}px`;
          }
        }
        art.set.call(this, html);
      },
    });
  }

  // Die neue ha-card, solange sie ihren Inhalt noch nicht zeigt (Lit zeichnet erst im nächsten Schritt)
  unfertig() {
    const k = this.wurzel.querySelector("ha-card");
    return k?.shadowRoot && !k.shadowRoot.querySelector("slot") ? k : null;
  }

  tippen(ev) {
    const jetzt = Date.now();
    if (ev.type !== "pointerdown" && this.halt && jetzt - this.halt.seit < 800) return; // schon gemerkt
    const host = this.wurzel.host;
    if (!host?.isConnected) return;
    const pfad = ev.composedPath?.() || [];
    const ziel = pfad.find((n) => n?.nodeType === 1 && n.getRootNode?.() === this.wurzel);
    const kette = [];
    for (let el = ziel; el && kette.length < 8; el = el.parentElement) {
      const k = this.eintrag(el);
      if (k) kette.push(k);
    }
    // Eindeutige Merkmale (data-…, id) zuerst: Klassen allein treffen nach dem Aufklappen leicht die nächste Zeile
    kette.sort((a, b) => b.sel.includes("[") - a.sel.includes("["));
    const oben = this.obenFinden();
    if (oben) kette.push(oben); // zur Not: was oben im Bild ist
    const weiter = pfad.find((n) => n?.nodeType === 1 && n.hasAttribute?.("data-pebs-weiter"));
    const fest = weiter ? this.darueber(weiter) : null;
    if (fest) kette.splice(0, kette.length, fest);
    if (!kette.length) return;
    PebsPosition.alle.add(this);
    this.anschliessen();
    this.mindestEnde();
    this.halt = { kette, seit: jetzt, ende: jetzt + PebsPosition.FENSTER, max: jetzt + PebsPosition.MAX,
      hoehe: host.getBoundingClientRect().height || 0 };
    this.wecker();
  }

  // Was über einem Knopf „Weitere zeigen“ steht (am Knopf hochsteigen, bis davor etwas mit Merkmal kommt)
  darueber(knopf) {
    for (let n = knopf; n && n.getRootNode?.() === this.wurzel; n = n.parentElement) {
      const oben = n.getBoundingClientRect().top;
      for (let v = n.previousElementSibling; v; v = v.previousElementSibling) {
        const k = v.getBoundingClientRect().bottom <= oben + 1 ? this.eintrag(v) : null;
        if (k) return { ...k, danach: null, davor: null };
      }
    }
    return null;
  }

  eintrag(el) {
    const sel = PebsPosition.merkmal(el);
    if (!sel) return null;
    const r = el.getBoundingClientRect();
    if (!r.height && !r.width) return null;
    return { sel, nr: this.nummer(el, sel), top: r.top, danach: this.nachbar(el, "nextElementSibling"),
      davor: this.nachbar(el, "previousElementSibling") };
  }

  nachbar(el, richtung) {
    let n = el[richtung];
    for (let i = 0; n && i < 6; i += 1, n = n[richtung]) {
      const sel = PebsPosition.merkmal(n);
      const r = n.getBoundingClientRect();
      if (sel && (r.height || r.width)) return { sel, nr: this.nummer(n, sel), top: r.top };
    }
    return null;
  }

  nummer(el, sel) {
    try {
      return Math.max(0, [...this.wurzel.querySelectorAll(sel)].indexOf(el));
    } catch (_e) {
      return 0;
    }
  }

  finden(sel, nr) {
    try {
      return this.wurzel.querySelectorAll(sel)[nr] || null;
    } catch (_e) {
      return null;
    }
  }

  // Nach dem Neuzeichnen (MutationObserver – noch vor dem nächsten Bild)
  neu(versuch = 0) {
    const jetzt = Date.now();
    if (this.halt && jetzt > this.halt.ende) this.loslassen(false);
    const host = this.wurzel.host;
    if (!host?.isConnected) {
      this.mindestEnde();
      return;
    }
    const karte = versuch < 5 ? this.unfertig() : null;
    if (karte) { // erst messen, wenn die ha-card fertig ist – noch vor dem nächsten Bild, notfalls im nächsten
      const weiter = () => this.neu(versuch + 1);
      if (versuch < 4) Promise.resolve(karte.updateComplete).then(weiter, weiter);
      else requestAnimationFrame(weiter);
      return;
    }
    PebsPosition.alle.add(this);
    this.anschliessen(); // ab jetzt merkt sich der Baustein beim Rollen, was oben im Bild ist
    if (jetzt < this.frei) {
      // die Karte rollt gerade selbst (zeigen) – nichts festhalten
    } else if (this.halt) {
      this.halt.ende = Math.min(this.halt.max, Math.max(this.halt.ende, jetzt + PebsPosition.NACHLAUF));
      this.mindestHalten(); // erst die Höhe halten, dann messen – sonst rollt der Browser schon nach oben
      if (this.halten(this.halt.kette, true)) this.mindestEnde();
      this.wecker();
    } else if (this.oben && jetzt - this.bewegt > 400 && jetzt - this.gerollt > 200) {
      this.halten([this.oben], false); // nicht, während die Seite noch rollt (Schwung nach dem Wischen)
    }
    if (!this.halt) this.mindestEnde();
    this.oben = this.obenFinden();
  }

  halten(kette, tipp) {
    for (const k of kette) {
      let el = this.finden(k.sel, k.nr);
      let soll = k.top;
      if (!el && k.danach) el = this.finden(k.danach.sel, k.danach.nr); // das Nächste rückt an die Stelle
      if (!el && k.davor) {
        el = this.finden(k.davor.sel, k.davor.nr);
        soll = k.davor.top;
      }
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (!r.height && !r.width) continue;
      const dy = r.top - soll;
      if (Math.abs(dy) < 1) return true;
      const { s, bewegt } = PebsPosition.rollen(this.wurzel.host, dy, false);
      if (Math.abs(bewegt) >= 1 && Math.abs(el.getBoundingClientRect().top - r.top) < 0.5) {
        // bleibt beim Rollen stehen (z. B. in einem Fenster über der Seite): zurück, das Nächste versuchen
        try {
          s.scrollBy({ top: -bewegt, behavior: "instant" });
        } catch (_e) {
          s.scrollTop -= bewegt;
        }
        continue;
      }
      return true;
    }
    return !tipp;
  }

  // Was oben im Bild ist (nur wenn die Karte oben aus dem Bild ragt)
  obenFinden() {
    const host = this.wurzel.host;
    if (!host?.isConnected || typeof this.wurzel.elementFromPoint !== "function") return null;
    const kopf = PebsPosition.kopf(host);
    const h = host.getBoundingClientRect();
    if (h.top >= kopf || h.bottom <= kopf + 20) return null;
    const x = Math.min(Math.max(h.left + h.width / 2, 1), (window.innerWidth || 1) - 1);
    let el = this.wurzel.elementFromPoint(x, kopf + 12);
    for (; el && el.getRootNode?.() === this.wurzel; el = el.parentElement) {
      const k = this.eintrag(el);
      if (k) return k;
    }
    return null;
  }

  anschliessen() {
    const s = PebsPosition.rollbar(this.wurzel.host);
    if (s === this.box) return;
    const auf = s === document.scrollingElement || s === document.documentElement ? window : s;
    if (this.box) (this.box === document.scrollingElement || this.box === document.documentElement ? window : this.box)
      .removeEventListener("scroll", this.beimRollen);
    this.beimRollen = this.beimRollen || (() => {
      this.gerollt = Date.now();
      if (this.bild) return;
      this.bild = requestAnimationFrame(() => {
        this.bild = 0;
        if (!this.halt) this.oben = this.obenFinden();
      });
    });
    auf.addEventListener("scroll", this.beimRollen, { passive: true });
    this.box = s;
  }

  mindestHalten() {
    const host = this.wurzel.host;
    if (this.min || !host?.style || !this.halt?.hoehe) return;
    this.min = { alt: host.style.minHeight };
    host.style.minHeight = `${Math.round(this.halt.hoehe)}px`;
  }

  mindestEnde() {
    const host = this.wurzel.host;
    if (!this.min) return;
    if (host?.style) host.style.minHeight = this.min.alt;
    this.min = null;
  }

  wecker() {
    clearTimeout(this.uhr);
    const h = this.halt;
    if (!h) return;
    this.uhr = setTimeout(() => {
      if (this.halt === h && Date.now() >= h.ende) this.loslassen();
      else if (this.halt === h) this.wecker();
    }, Math.max(50, h.ende - Date.now() + 20));
  }

  loslassen(freigeben = true) {
    this.halt = null;
    clearTimeout(this.uhr);
    if (freigeben) this.mindestEnde();
  }
}
PebsPosition.gebunden = new WeakMap();
PebsPosition.alle = new Set();
PebsPosition.angemeldet = false;
PebsPosition.FENSTER = 2500; // so lange nach dem Tippen hält der Baustein fest …
PebsPosition.NACHLAUF = 1500; // … und nach jedem Neuzeichnen noch so lange (die Antwort des Diensts kommt später) …
PebsPosition.MAX = 10000; // … höchstens aber so lange

// ------------------------------------------------------------------ ✕ zum Leeren (gleich in allen peBs-Karten)
// Jedes Eingabe- und Suchfeld (Text, Zahl, Suche, E-Mail, Telefon, Passwort, mehrzeilig) zeigt rechts ein ✕, sobald etwas
// drinsteht: in Suchfeldern immer, in den anderen Feldern, solange man darin schreibt (am Rechner auch beim Darüberfahren).
// Ein Tipp aufs ✕ leert das Feld und meldet das der Karte wie getippt: „input“ sofort, „change“ beim Verlassen des Felds –
// oder sofort, wenn das Feld nicht ausgewählt war. Ein Suchfeld, das nicht ausgewählt war, wird dabei nicht ausgewählt
// (am Handy geht keine Tastatur auf). Strg+Z direkt danach holt den Text zurück. Am Aufbau der Karte ändert sich nichts:
// Das ✕ ist ein Hintergrundbild im Feld, ein Tipp in seinen Bereich wird abgefangen. Ohne ✕ bleiben Datum und Uhrzeit,
// schreibgeschützte Felder und Felder mit data-pebs-x="aus" (z. B. mit eigenem Knopf zum Leeren).
// Einbinden: PebsLeeren.anbinden(shadowRoot) – auch für Fenster mit eigener Wurzel; mehrfaches Anbinden schadet nicht.
class PebsLeeren {
  static anbinden(wurzel) {
    if (!wurzel) return null;
    let l = PebsLeeren.gebunden.get(wurzel);
    if (!l) {
      l = new PebsLeeren(wurzel);
      PebsLeeren.gebunden.set(wurzel, l);
    }
    return l;
  }

  constructor(wurzel) {
    this.wurzel = wurzel;
    this.treffer = null;
    this.ueber = null;
    try {
      const blatt = new CSSStyleSheet();
      blatt.replaceSync(PebsLeeren.stil());
      wurzel.adoptedStyleSheets = [...(wurzel.adoptedStyleSheets || []), blatt];
    } catch (e) {
      return; // ältere Browser oder Tests ohne echtes DOM: ohne ✕
    }
    if (typeof wurzel.addEventListener !== "function") return;
    this.markieren(wurzel);
    if (typeof MutationObserver !== "undefined") {
      new MutationObserver((liste) => {
        for (const m of liste) for (const n of m.addedNodes) if (n.nodeType === 1) this.markieren(n);
      }).observe(wurzel, { childList: true, subtree: true });
    }
    const an = (art, f) => wurzel.addEventListener(art, f, true);
    an("pointerdown", (e) => this.runter(e));
    an("mousedown", (e) => {
      // Ohne frisches pointerdown hier prüfen: Am Handy schluckt der Griff zum Vergrößern niedriger Textfelder (unten rechts,
      // für Finger größer) die Berührung, nur mousedown und click kommen an (seit 28.12.2026).
      const t = this.treffer;
      if (!t || t.el !== e.target || Date.now() - t.zeit > 2500) this.runter(e);
      if (this.treffer && this.treffer.el === e.target) e.preventDefault(); // Fokus und Einfügemarke bleiben, wo sie sind
    });
    an("click", (e) => this.klick(e));
    an("pointerover", (e) => {
      if (e.pointerType === "mouse") this.breite(e.target);
    });
    an("pointermove", (e) => this.zeiger(e));
    an("pointerout", (e) => {
      if (e.target === this.ueber) this.zeiger(null);
    });
    an("focusin", (e) => this.breite(e.target));
    an("focusout", (e) => this.verlassen(e.target));
    an("input", (e) => {
      if (e.isTrusted && e.target) delete e.target._pebsLeerAlt; // danach selbst getippt: Strg+Z wie gewohnt
      if (e.target && e.target.localName === "textarea") this.breite(e.target); // Rollbalken kann dazukommen
    });
    an("change", (e) => {
      if (e.target) delete e.target._pebsLeerOffen;
    });
    an("keydown", (e) => this.taste(e));
  }

  static feld(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.localName === "textarea") return true;
    return el.localName === "input" && PebsLeeren.TYPEN.includes(el.type);
  }

  static suche(el) {
    if (el.type === "search" || el.getAttribute("role") === "searchbox") return true;
    const d = el.dataset ? Object.values(el.dataset) : [];
    const text = [el.name, el.getAttribute("class"), el.getAttribute("aria-label"), el.getAttribute("placeholder"), ...d].join(" ");
    return /such|search|filter/i.test(text);
  }

  // Felder kennzeichnen; ohne Platzhalter bekommen sie einen leeren, damit :placeholder-shown „leer“ anzeigt
  markieren(knoten) {
    const liste = PebsLeeren.feld(knoten) ? [knoten] : knoten.querySelectorAll ? knoten.querySelectorAll("input, textarea") : [];
    for (const el of liste) {
      if (!PebsLeeren.feld(el) || el.hasAttribute("data-pebs-x")) continue;
      const suche = PebsLeeren.suche(el);
      el.setAttribute("data-pebs-x", suche ? "suche" : "");
      if (!(el.getAttribute("placeholder") || "").trim()) el.setAttribute("placeholder", " ");
      if (suche && el.isConnected) this.breite(el);
    }
  }

  aktiv(el) {
    const a = el && el.getAttribute("data-pebs-x");
    return a !== null && a !== undefined && a !== "aus";
  }

  // Schmale Felder bekommen ein kleineres ✕; in mehrzeiligen Feldern rückt es links neben den Rollbalken
  breite(el) {
    if (!PebsLeeren.feld(el) || !this.aktiv(el)) return;
    if (el.localName === "textarea") {
      const st = getComputedStyle(el);
      const rb = el.offsetWidth - el.clientWidth - (parseFloat(st.borderLeftWidth) || 0) - (parseFloat(st.borderRightWidth) || 0);
      const neu = rb > 0 ? `${rb}px` : "";
      if (el.style.getPropertyValue("--pebs-x-rb") !== neu) {
        if (neu) el.style.setProperty("--pebs-x-rb", neu);
        else el.style.removeProperty("--pebs-x-rb");
      }
      return;
    }
    const w = el.offsetWidth;
    if (w) el.toggleAttribute("data-pebs-x-eng", w < 110);
  }

  leer(el) {
    try {
      return el.matches(":placeholder-shown");
    } catch (e) {
      return !el.value;
    }
  }

  // Ist das ✕ gerade zu sehen?
  sichtbar(el, e) {
    if (!this.aktiv(el) || el.readOnly || el.disabled || this.leer(el)) return false;
    if (el.getAttribute("data-pebs-x") === "suche" || this.wurzel.activeElement === el) return true;
    if (!e || e.pointerType !== "mouse") return false;
    try {
      return matchMedia("(any-hover: hover)").matches;
    } catch (x) {
      return true;
    }
  }

  // Liegt der Zeiger auf dem ✕? Rechts im Feld, bei mehrzeiligen Feldern oben rechts
  imX(el, e) {
    const r = el.getBoundingClientRect();
    if (!r.width) return false;
    const st = getComputedStyle(el);
    const rechts = el.localName === "textarea" // mehrzeilig: links vom Rollbalken
      ? r.left + (parseFloat(st.borderLeftWidth) || 0) + el.clientWidth
      : r.right - (parseFloat(st.borderRightWidth) || 0);
    const breite = el.hasAttribute("data-pebs-x-eng") ? 26 : 34;
    if (e.clientX < rechts - breite || e.clientX > rechts + 1) return false;
    if (el.localName === "textarea") return e.clientY <= r.top + (parseFloat(st.borderTopWidth) || 0) + 34;
    return true;
  }

  runter(e) {
    this.treffer = null;
    const el = e.target;
    if (e.button || !PebsLeeren.feld(el) || !this.sichtbar(el, e) || !this.imX(el, e)) return;
    this.treffer = { el, fokus: this.wurzel.activeElement === el, zeit: Date.now() };
  }

  klick(e) {
    const t = this.treffer;
    this.treffer = null;
    if (!t || t.el !== e.target || e.button || Date.now() - t.zeit > 2500 || !this.imX(t.el, e)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    this.leeren(t.el, t.fokus);
  }

  leeren(el, fokus) {
    el._pebsLeerAlt = el.value;
    el.value = "";
    this.melden(el, fokus);
    if (fokus && !el.isConnected) this.wiederfinden(el); // die Karte hat das Feld neu gezeichnet: dort weiterschreiben
  }

  // input sofort; change beim Verlassen des Felds wie beim Tippen – oder sofort, wenn es nicht ausgewählt ist
  melden(el, fokus) {
    let ereignis;
    try {
      ereignis = new InputEvent("input", { bubbles: true, composed: true, inputType: "deleteContentBackward" });
    } catch (x) {
      ereignis = new Event("input", { bubbles: true, composed: true });
    }
    el.dispatchEvent(ereignis);
    if (fokus && el.isConnected && this.wurzel.activeElement === el) el._pebsLeerOffen = true;
    else el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  verlassen(el) {
    if (!el || !el._pebsLeerOffen) return;
    delete el._pebsLeerOffen;
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  wiederfinden(alt) {
    const merkmal = (el) => [el.localName, el.type, el.name, el.getAttribute("class"),
      ...[...el.attributes].filter((a) => a.name.startsWith("data-") && !a.name.startsWith("data-pebs-x")).map((a) => `${a.name}=${a.value}`)].join("|");
    const m = merkmal(alt);
    const gleich = [...this.wurzel.querySelectorAll("input, textarea")].filter((el) => merkmal(el) === m);
    if (gleich.length === 1) {
      try {
        gleich[0].focus({ preventScroll: true });
      } catch (x) {
        /* nichts */
      }
    }
  }

  // Strg+Z gleich nach dem Leeren holt den Text zurück
  taste(e) {
    const el = e.target;
    if (!el || el._pebsLeerAlt === undefined || el.value !== "") return;
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || String(e.key).toLowerCase() !== "z") return;
    e.preventDefault();
    const alt = el._pebsLeerAlt;
    delete el._pebsLeerAlt;
    el.value = alt;
    const offen = el._pebsLeerOffen;
    delete el._pebsLeerOffen;
    el.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    if (!offen) el.dispatchEvent(new Event("change", { bubbles: true })); // war das Leeren schon gemeldet, auch das Zurückholen
  }

  // Maus über dem ✕: Hand als Zeiger, ✕ dunkler
  zeiger(e) {
    const el = e && e.pointerType === "mouse" && PebsLeeren.feld(e.target) && this.sichtbar(e.target, e) && this.imX(e.target, e)
      ? e.target : null;
    if (el === this.ueber) return;
    if (this.ueber) this.ueber.removeAttribute("data-pebs-x-ueber");
    this.ueber = el;
    if (el) el.setAttribute("data-pebs-x-ueber", "");
  }

  static stil() {
    const bild = (deckung) => `url("data:image/svg+xml,${encodeURIComponent(
      `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><circle cx='12' cy='12' r='10' fill='#7a7a7a' fill-opacity='${deckung}'/>`
      + "<path d='M8.2 8.2l7.6 7.6M15.8 8.2l-7.6 7.6' stroke='#fff' stroke-width='2.2' stroke-linecap='round'/></svg>")}")`;
    const v = '[data-pebs-x]:not([data-pebs-x="aus"]):not(:placeholder-shown):read-write';
    const zu = (z) => [`${v}:is(:focus, [data-pebs-x="suche"])${z}`];
    const ueber = (z) => [`${v}:hover${z}`];
    const regel = (sel, inhalt) => `${sel.join(", ")} { ${inhalt} }`;
    const an = `padding-right:30px !important; background-image:${bild(0.6)} !important; background-repeat:no-repeat !important;
      background-size:18px 18px !important; background-position:right 7px center !important; background-origin:padding-box !important;`;
    const eng = "padding-right:24px !important; background-size:15px 15px !important; background-position:right 5px center !important;";
    const oben = "background-position:right calc(7px + var(--pebs-x-rb, 0px)) top 7px !important;";
    const ohneDreher = "-webkit-appearance:none; appearance:none; margin:0;";
    return `
      ${regel(zu(""), an)}
      ${regel(zu("[data-pebs-x-eng]"), eng)}
      ${regel(zu("").map((s) => `textarea${s}`), oben)}
      ${regel(zu("[data-pebs-x-eng]").map((s) => `input[type="number"]${s}::-webkit-inner-spin-button`), ohneDreher)}
      @media (any-hover: hover) {
        ${regel(ueber(""), an)}
        ${regel(ueber("[data-pebs-x-eng]"), eng)}
        ${regel(ueber("").map((s) => `textarea${s}`), oben)}
        ${regel(ueber("[data-pebs-x-eng]").map((s) => `input[type="number"]${s}::-webkit-inner-spin-button`), ohneDreher)}
        ${v}[data-pebs-x-ueber] { cursor:pointer !important; background-image:${bild(0.9)} !important; }
      }
      textarea[data-pebs-x]:not([data-pebs-x="aus"]):read-write { padding-right:30px !important; }
      input[type="search"][data-pebs-x]:not([data-pebs-x="aus"])::-webkit-search-cancel-button { -webkit-appearance:none; appearance:none; display:none; }
    `;
  }
}
PebsLeeren.TYPEN = ["text", "search", "number", "email", "url", "tel", "password"];
PebsLeeren.gebunden = new WeakMap();
// ------------------------------------------------------------------ Ende „✕ zum Leeren“

// ------------------------------------------------------------------ Markieren und kopieren (gleich in allen peBs-Karten)
// Home Assistant sperrt im Dashboard das Markieren (hui-root: user-select:none). Der Baustein macht Texte und Zahlen der
// Karte wieder markierbar (am Handy lange drücken, am Rechner ziehen oder doppelklicken); Knöpfe, Reiter und Schalter
// bleiben ausgenommen. Solange etwas markiert oder ein Zettel offen ist, hält halten() das Neuzeichnen an und holt es
// danach nach. Der Klick am Ende einer Markierung löst nichts aus. In Diagrammen öffnet ein Tipp auf einen Teil mit
// data-tip (HTML) oder SVG-<title> einen Zettel mit den Werten: Er bleibt stehen, bis woanders getippt wird, lässt sich
// markieren und kopiert mit „Kopieren“ alles. zeigen(html|{text}, ereignis, element[, behaelter]) öffnet ihn auch für eigene Tooltips.
// Optionen: nurIn = nur diese Teile markierbar, tips = eigene Tooltips der Karte (bei offenem Zettel ausgeblendet),
// aktionen = weitere Teile, die selbst etwas tun (dort kein Zettel), titel = auch der Hinweistext (title) von HTML-Teilen.
class PebsMarkieren {
  constructor(wurzel, optionen = {}) {
    this.wurzel = wurzel;
    this.opt = optionen;
    this.wartet = new Map(); // aufgeschobenes Neuzeichnen, je Aufruf nur das letzte
    this.zettelEl = null;
    this.tippsBlatt = null;
    try {
      const blatt = new CSSStyleSheet();
      blatt.replaceSync(PebsMarkieren.stil(optionen));
      const neu = [blatt];
      if (optionen.tips) {
        this.tippsBlatt = new CSSStyleSheet();
        this.tippsBlatt.replaceSync(`${optionen.tips} { visibility:hidden !important; }`);
        this.tippsBlatt.disabled = true;
        neu.push(this.tippsBlatt);
      }
      wurzel.adoptedStyleSheets = [...(wurzel.adoptedStyleSheets || []), ...neu];
    } catch (e) {
      /* ältere Browser: ohne eigenen Stil */
    }
    if (!wurzel || typeof wurzel.addEventListener !== "function") return; // ohne echtes DOM (Tests)
    wurzel.addEventListener("pointerdown", (e) => this._runter(e), true);
    wurzel.addEventListener("click", (e) => this._klickVorher(e), true);
    wurzel.addEventListener("click", (e) => this._klickNachher(e));
    PebsMarkieren.global();
  }

  static stil(o) {
    return `${o.nurIn || ":host"} { -webkit-user-select:text; user-select:text; -webkit-touch-callout:default; }
    ${PebsMarkieren.NICHT_MARKIERBAR} { -webkit-user-select:none; user-select:none; }
    input, textarea, [contenteditable]:not([contenteditable="false"]) { -webkit-user-select:text; user-select:text; }
    .pebs-mk-zettel { position:absolute; z-index:30; box-sizing:border-box; min-width:130px; max-width:min(300px, calc(100% - 8px));
      padding:8px 10px 6px; border-radius:10px; border:1px solid var(--divider-color, #ddd); text-align:left; white-space:normal;
      background:var(--card-background-color, var(--ha-card-background, #fff)); color:var(--primary-text-color, #212121);
      box-shadow:0 4px 14px rgba(0,0,0,.22); font-size:.82rem; line-height:1.4; font-weight:normal; letter-spacing:normal;
      -webkit-user-select:text; user-select:text; pointer-events:auto; cursor:auto; }
    .pebs-mk-inhalt { overflow-wrap:anywhere; }
    .pebs-mk-inhalt.pebs-mk-text { white-space:pre-line; }
    .pebs-mk-leiste { display:flex; justify-content:flex-end; gap:6px; margin-top:6px; }
    .pebs-mk-zettel button { all:unset; display:inline-flex; align-items:center; box-sizing:border-box; padding:3px 10px; min-height:26px;
      border-radius:13px; border:1px solid var(--divider-color, #ddd); font:inherit; font-size:.78rem; line-height:1.2;
      color:var(--primary-color, #03a9f4); background:transparent; cursor:pointer; -webkit-user-select:none; user-select:none; }
    .pebs-mk-zettel button:focus-visible { outline:2px solid var(--primary-color, #03a9f4); outline-offset:1px; }
    .pebs-mk-zettel button.pebs-mk-zu { color:var(--secondary-text-color, #727272); }`;
  }

  // Markierter Text in dieser Karte?
  markiert() {
    let s = null;
    try {
      s = this.wurzel.getSelection ? this.wurzel.getSelection() : document.getSelection();
    } catch (e) {
      s = null;
    }
    if (!s || s.isCollapsed || !s.rangeCount || !String(s).trim()) return false;
    const drin = (n) => !!n && (n === this.wurzel.host || this.wurzel.contains(n));
    if (drin(s.anchorNode) || drin(s.focusNode)) return true;
    try {
      const r = s.getComposedRanges ? s.getComposedRanges({ shadowRoots: [this.wurzel] })[0] : null;
      return !!r && (drin(r.startContainer) || drin(r.endContainer));
    } catch (e) {
      return false;
    }
  }

  belegt() {
    if (this.zettelEl && !this.zettelEl.isConnected) this.zettelZu(false);
    return !!this.zettelEl || this.markiert();
  }

  // Am Anfang des Neuzeichnens: if (this._mk.halten(() => this._render())) return; – später kommt jeder Aufruf einmal dran
  halten(weiter) {
    if (!this.belegt()) return false;
    const k = String(weiter);
    this.wartet.delete(k);
    this.wartet.set(k, weiter);
    PebsMarkieren.wartende.add(this);
    return true;
  }

  nachholen() {
    if (PebsMarkieren.unten || this.belegt()) return;
    PebsMarkieren.wartende.delete(this);
    const alle = [...this.wartet.values()];
    this.wartet.clear();
    alle.forEach((f) => {
      try {
        f();
      } catch (e) {
        console.error(e);
      }
    });
  }

  // Knopf antippen beendet die Markierung, damit er wirkt; in Text tippen erledigt der Browser selbst
  _runter(e) {
    if (e.button || !this.markiert()) return;
    let weg = !!this.opt.nurIn;
    for (const el of e.composedPath()) {
      if (el === this.wurzel) break;
      if (!el || el.nodeType !== 1) continue;
      if (el.matches(PebsMarkieren.STEUERUNG)) {
        weg = true;
        break;
      }
      const st = getComputedStyle(el);
      const us = st.userSelect || st.webkitUserSelect;
      if (us && us !== "auto") {
        weg = us === "none";
        break;
      }
    }
    if (weg) {
      try {
        document.getSelection().removeAllRanges();
      } catch (e2) {
        /* nichts */
      }
    }
  }

  // Ende einer Markierung (ziehen, doppelt oder dreifach klicken): nicht auf- und zuklappen oder auswählen
  _klickVorher(e) {
    if (e.button || !this.markiert()) return;
    let zusammenfassung = false;
    for (const el of e.composedPath()) {
      if (el === this.wurzel) break;
      if (!el || el.nodeType !== 1) continue;
      if (el.matches(PebsMarkieren.STEUERUNG)) return;
      if (el.localName === "summary") zusammenfassung = true;
    }
    e.stopImmediatePropagation();
    e.stopPropagation();
    if (zusammenfassung) e.preventDefault();
  }

  _klickNachher(e) {
    if (e.button || this.markiert()) return;
    let quelle = null;
    for (const el of e.composedPath()) {
      if (el === this.wurzel) break;
      if (!el || el.nodeType !== 1) continue;
      if (el.classList.contains("pebs-mk-zettel") || el.matches(PebsMarkieren.AKTION)) return;
      if (this.opt.aktionen && el.matches(this.opt.aktionen)) return;
      if (!quelle) quelle = PebsMarkieren.quelle(el, this.opt.titel);
    }
    if (!quelle) return;
    // erst nach den Klick-Handlern der Karte: zeichnet sie dabei neu, war es eine Aktion – dann kein Zettel
    const pfad = e.composedPath();
    const ort = { clientX: e.clientX, clientY: e.clientY, composedPath: () => pfad };
    setTimeout(() => {
      if (quelle.el.isConnected && !this.markiert()) {
        this.zeigen(quelle.html != null ? quelle.html : { text: quelle.text }, ort, quelle.el);
      }
    }, 0);
  }

  static quelle(el, mitTitel) {
    const tip = el.getAttribute("data-tip");
    if (tip && tip.trim()) return { el, html: tip };
    if (typeof SVGElement !== "undefined" && el instanceof SVGElement) {
      const t = [...el.children].find((k) => k.localName === "title");
      const text = t ? t.textContent.trim() : "";
      if (text) return { el, text };
    }
    const titel = mitTitel ? (el.getAttribute("title") || "").trim() : "";
    return titel ? { el, text: titel } : null;
  }

  // Zettel mit den Werten (html: Text mit HTML der Karte, sonst { text }); behaelter: wohin (auch die Wurzel selbst)
  zeigen(inhaltWert, ereignis, el, behaelter) {
    this.zettelZu(false);
    const pfad = ereignis && ereignis.composedPath ? ereignis.composedPath() : [];
    // Kind ohne eigenes Schatten-DOM (dort würde der Zettel nicht gezeigt), sonst die Wurzel selbst
    const ohne = (x) => x && x.nodeType === 1 && !x.shadowRoot && !/^(style|link|script|template)$/.test(x.localName);
    behaelter = behaelter
      || pfad.find((x) => x && x.localName === "ha-card" && this.wurzel.contains(x))
      || (el && el.closest && el.closest("ha-card"))
      || this.wurzel.querySelector("ha-card")
      || [...this.wurzel.children].find(ohne)
      || this.wurzel;
    const mass = behaelter.host || behaelter; // an der Wurzel selbst: an der Karte messen
    const z = document.createElement("div");
    z.className = "pebs-mk-zettel";
    z.setAttribute("role", "dialog");
    z.setAttribute("aria-label", "Werte");
    z.innerHTML = '<div class="pebs-mk-inhalt"></div><div class="pebs-mk-leiste">'
      + '<button type="button" class="pebs-mk-kopieren">Kopieren</button>'
      + '<button type="button" class="pebs-mk-zu" title="Schließen" aria-label="Schließen">✕</button></div>';
    const inhalt = z.firstElementChild;
    if (typeof inhaltWert === "string") inhalt.innerHTML = inhaltWert;
    else {
      inhalt.textContent = (inhaltWert && inhaltWert.text) || "";
      inhalt.classList.add("pebs-mk-text");
    }
    z.querySelector(".pebs-mk-kopieren").addEventListener("click", async (ev) => {
      ev.stopPropagation();
      const k = ev.currentTarget;
      const ok = await PebsMarkieren.kopieren(inhalt.innerText.trim());
      k.textContent = ok ? "✓ Kopiert" : "✗ Nicht kopiert";
      clearTimeout(k._uhr);
      k._uhr = setTimeout(() => { k.textContent = "Kopieren"; }, 1800);
    });
    z.querySelector(".pebs-mk-zu").addEventListener("click", (ev) => {
      ev.stopPropagation();
      this.zettelZu();
    });
    if (getComputedStyle(mass).position === "static") mass.style.position = "relative";
    behaelter.appendChild(z);
    this.zettelEl = z;
    PebsMarkieren.offen.add(this);
    if (this.tippsBlatt) this.tippsBlatt.disabled = false;
    this._legen(z, mass, ereignis, el);
  }

  _legen(z, b, e, el) {
    const er = el && el.getBoundingClientRect ? el.getBoundingClientRect() : b.getBoundingClientRect();
    const x = e && e.clientX ? e.clientX : er.left + er.width / 2;
    const y = e && e.clientY ? e.clientY : er.top + er.height / 2;
    const br = b.getBoundingClientRect();
    const ox = br.left + b.clientLeft;
    const oy = br.top + b.clientTop;
    const zb = z.offsetWidth;
    const zh = z.offsetHeight;
    const bb = b.clientWidth;
    const bh = b.clientHeight;
    const links = Math.max(4, Math.min(x - ox - zb / 2, bb - zb - 4));
    let oben = y - oy + 16;
    if (oben + zh > bh - 4 && y - oy - zh - 16 >= 4) oben = y - oy - zh - 16;
    const st = getComputedStyle(b);
    const schneidet = st.overflowX !== "visible" || st.overflowY !== "visible";
    if (schneidet && (oben + zh > bh - 2 || oben < 2 || zb > bb - 8)) {
      // Karte zu klein und schneidet ab: über allem am Bildschirm festmachen
      z.style.position = "fixed";
      const fl = Math.max(4, Math.min(x - zb / 2, window.innerWidth - zb - 4));
      const fo = y + 16 + zh > window.innerHeight - 4 ? Math.max(4, y - zh - 16) : y + 16;
      z.style.left = `${fl}px`;
      z.style.top = `${fo}px`;
      const ist = z.getBoundingClientRect(); // ein Vorfahr mit transform verschiebt „fixed“ – ausgleichen
      z.style.left = `${2 * fl - ist.left}px`;
      z.style.top = `${2 * fo - ist.top}px`;
      return;
    }
    z.style.left = `${links}px`;
    z.style.top = `${oben}px`;
  }

  zettelZu(nachholen = true) {
    if (this.zettelEl) this.zettelEl.remove();
    this.zettelEl = null;
    PebsMarkieren.offen.delete(this);
    if (this.tippsBlatt) this.tippsBlatt.disabled = true;
    if (nachholen) PebsMarkieren.spaeter();
  }

  static async kopieren(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) {
      /* weiter mit dem alten Weg */
    }
    const feld = document.createElement("textarea");
    feld.value = text;
    feld.setAttribute("readonly", "");
    feld.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;";
    document.body.appendChild(feld);
    feld.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (e) {
      ok = false;
    }
    feld.remove();
    return ok;
  }

  static spaeter(ms = 150) {
    clearTimeout(PebsMarkieren.uhr);
    PebsMarkieren.uhr = setTimeout(() => [...PebsMarkieren.wartende].forEach((m) => m.nachholen()), ms);
  }

  static global() {
    if (PebsMarkieren.bereit || typeof document === "undefined" || typeof document.addEventListener !== "function") return;
    PebsMarkieren.bereit = true;
    document.addEventListener("selectionchange", () => PebsMarkieren.spaeter());
    window.addEventListener("pointerdown", (e) => {
      PebsMarkieren.unten = true;
      const pfad = e.composedPath();
      [...PebsMarkieren.offen].forEach((m) => {
        if (!pfad.includes(m.zettelEl)) m.zettelZu();
      });
      // Tipp außerhalb einer wartenden Karte beendet deren Markierung – wo nichts markierbar ist, hebt der Browser
      // sie sonst nicht auf und die Karte bliebe angehalten
      if (!e.button) {
        [...PebsMarkieren.wartende].forEach((m) => {
          if (!pfad.includes(m.wurzel.host) && m.markiert()) {
            try {
              document.getSelection().removeAllRanges();
            } catch (e2) {
              /* nichts */
            }
          }
        });
      }
    }, true);
    const hoch = () => {
      PebsMarkieren.unten = false;
      PebsMarkieren.spaeter(300);
    };
    window.addEventListener("pointerup", hoch, true);
    window.addEventListener("pointercancel", hoch, true);
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") [...PebsMarkieren.offen].forEach((m) => m.zettelZu());
    }, true);
  }
}
PebsMarkieren.wartende = new Set();
PebsMarkieren.offen = new Set();
PebsMarkieren.unten = false;
PebsMarkieren.LEER = { halten: () => false, zeigen() {}, zettelZu() {}, markiert: () => false };
PebsMarkieren.STEUERUNG = "button, a[href], input, select, textarea, label, option, [role=tab], [role=link], [role=menuitem], "
  + "[role=option], [role=checkbox], [role=switch], [role=slider], [contenteditable]:not([contenteditable=false]), ha-icon-button, "
  + "ha-button, mwc-button, ha-switch, ha-checkbox, ha-radio, ha-select, ha-textfield, ha-slider, ha-formfield";
PebsMarkieren.AKTION = `${PebsMarkieren.STEUERUNG}, summary, [role=button], [data-aktion], [data-action], [data-a], [data-tab], [data-pick], [onclick]`;
PebsMarkieren.NICHT_MARKIERBAR = "button, label, select, option, [role=tab], [role=switch], [role=checkbox], [draggable=true], "
  + "ha-icon, ha-svg-icon, ha-state-icon, ha-icon-button, ha-button, mwc-button, ha-switch, ha-checkbox, ha-radio, ha-slider, ha-select";
// ------------------------------------------------------------------ Ende „Markieren und kopieren“

// ---------- Karten ----------

if (typeof HTMLElement !== "undefined" && typeof customElements !== "undefined") {
  class IkBasis extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      PebsPosition.anbinden(this.shadowRoot);
      this._mk = new PebsMarkieren(this.shadowRoot);
      PebsLeeren.anbinden(this.shadowRoot); // ✕ zum Leeren in allen Eingabe- und Suchfeldern
      this._html = "";
      this.shadowRoot.addEventListener("click", (e) => this._klick(e));
      this.shadowRoot.addEventListener("keydown", (e) => {
        if ((e.key === "Enter" || e.key === " ") && e.target && e.target.classList && e.target.classList.contains("klickbar")) {
          e.preventDefault();
          this._klick(e);
        }
      });
    }

    set hass(h) {
      const alt = this._hass;
      this._hass = h;
      if (!this._cfg) return;
      // nur neu zeichnen, wenn sich eine beteiligte Entität (oder das Design) geändert hat
      if (alt && this._ents && alt.themes === h.themes && this._ents.every((e) => alt.states[e] === h.states[e])) return;
      this._zeichnen();
    }

    connectedCallback() {
      clearInterval(this._uhr);
      // relative Zeiten (in 3 h …) aktuell halten
      this._uhr = setInterval(() => this._zeichnen(), 60000);
      if (!this._ro && typeof ResizeObserver !== "undefined") {
        this._ro = new ResizeObserver(() => schriftAnpassen(this.shadowRoot));
        this._ro.observe(this);
      }
      this._zeichnen();
    }

    disconnectedCallback() {
      clearInterval(this._uhr);
      if (this._ro) {
        this._ro.disconnect();
        this._ro = null;
      }
    }

    _zeichnen() {
      if (!this._cfg || !this._hass) return;
      if (this._mk.halten(() => this._zeichnen())) return;
      const html = this._inhalt();
      if (html !== this._html) {
        this._html = html;
        this.shadowRoot.innerHTML = html;
        // ha-card ist beim ersten Zeichnen evtl. noch nicht fertig – Schriftfarbe einen Takt später noch einmal prüfen
        if (typeof requestAnimationFrame === "function" && html.includes("kontrast")) requestAnimationFrame(() => kontrastAnpassen(this.shadowRoot));
      }
      kontrastAnpassen(this.shadowRoot);
      schriftAnpassen(this.shadowRoot);
    }
  }

  class InfoKachel extends IkBasis {
    static getConfigElement() {
      return document.createElement("info-kachel-editor");
    }

    static getStubConfig(hass) {
      const ents = Object.keys((hass && hass.states) || {});
      const e = ents.find((x) => x.startsWith("sensor.") && hass.states[x].attributes.unit_of_measurement) || ents.find((x) => x.startsWith("sensor.")) || "";
      return { entity: e };
    }

    setConfig(cfg) {
      if (!cfg || typeof cfg !== "object") throw new Error("Ungültige Konfiguration");
      this._cfg = { ...cfg };
      this._ents = relevanteEntitaeten([this._cfg]);
      this._html = "";
      this._zeichnen();
    }

    getCardSize() {
      return 2 + Math.ceil(((this._cfg && this._cfg.zeilen) || []).length / 3);
    }

    getGridOptions() {
      return { columns: 4, min_columns: 3, rows: "auto" };
    }

    _inhalt() {
      return `<style>${KACHEL_CSS}${KARTE_CSS}</style><ha-card>${kachelHtml(this._cfg, this._hass, Date.now(), false, 0)}</ha-card>`;
    }

    _klick(e) {
      const el = e.composedPath().find((x) => x && x.classList && x.classList.contains("klickbar"));
      if (el) aktionAusfuehren(this, this._cfg);
    }
  }

  class InfoKachelContainer extends IkBasis {
    static getConfigElement() {
      return document.createElement("info-kachel-container-editor");
    }

    static getStubConfig(hass) {
      return { reihen: [{ titel: "Überschrift", kacheln: [InfoKachel.getStubConfig(hass)] }] };
    }

    setConfig(cfg) {
      if (!cfg || typeof cfg !== "object") throw new Error("Ungültige Konfiguration");
      this._cfg = { ...cfg };
      this._reihen = reihenVon(cfg);
      this._ents = relevanteEntitaeten(this._reihen.flatMap((r) => r.kacheln));
      this._html = "";
      this._zeichnen();
    }

    getCardSize() {
      const r = this._reihen || [];
      return Math.max(2, r.reduce((s, x) => s + 1 + 2 * Math.max(1, Math.ceil(x.kacheln.length / 3)), 0));
    }

    getGridOptions() {
      return { columns: 12, min_columns: 4, rows: "auto" };
    }

    _inhalt() {
      const c = this._cfg;
      const sp = Number(c.spalten) > 0 ? Math.round(Number(c.spalten)) : 0;
      const min = Number(c.min_breite) > 0 ? Number(c.min_breite) : 140;
      const hoehe = Number(c.min_hoehe) > 0 ? Number(c.min_hoehe) : 0;
      const stil = `--ik-min:${min}px;${sp ? `--ik-spalten:${sp};` : ""}${hoehe ? `--ik-hoehe:${hoehe}px;` : ""}`;
      const klasse = sp ? " fest" : c.strecken ? " strecken" : "";
      const jetzt = Date.now();
      const vorgaben = { hintergrund: c.kachel_hintergrund, ampel_stil: c.ampel_stil };
      const zelle = (art, t, icon) => `<div class="titel-zelle ${art}">${icon ? `<ha-icon icon="${esc(icon)}"></ha-icon>` : ""}${t ? `<span>${esc(t)}</span>` : ""}</div>`;
      // Kartentitel links = erstes Feld der ersten Reihe (statt einer eigenen Zeile darüber)
      const titelLinks = !!c.titel_links && !!(c.titel || c.icon) && this._reihen.length > 0;
      const reihen = this._reihen.map((r, ri) => {
        const links = !!r.titel_links && !!(r.titel || r.icon);
        const kopf = (r.titel || r.icon) && !links ? `<div class="reihen-kopf">${r.icon ? `<ha-icon icon="${esc(r.icon)}"></ha-icon>` : ""}<span>${esc(r.titel || "")}</span></div>` : "";
        const vorn = (titelLinks && ri === 0 ? zelle("karte", c.titel, c.icon) : "") + (links ? zelle("reihe", r.titel, r.icon) : "");
        // Kacheln mit „rechts“ stehen in der letzten Spalte der Reihe – sie kommen zuletzt, sonst rutscht die Reihe um
        const folge = sortierteIndizes(r.kacheln, r.sortierung, this._hass, jetzt);
        const kacheln = [...folge.filter((i) => !r.kacheln[i].rechts), ...folge.filter((i) => r.kacheln[i].rechts)].map((i) => kachelHtml(r.kacheln[i], this._hass, jetzt, true, i, ri, vorgaben)).join("");
        return `<div class="reihe">${kopf}<div class="raster${klasse}" style="${stil}">${vorn}${kacheln || `<div class="leer">keine Kacheln</div>`}</div></div>`;
      }).join("");
      const titel = c.titel && !titelLinks ? `<div class="karten-titel">${c.icon ? `<ha-icon icon="${esc(c.icon)}"></ha-icon>` : ""}<span>${esc(c.titel)}</span></div>` : "";
      const hg = farbeCss(c.hintergrund);
      const karte = hg ? `<ha-card class="kontrast-karte" style="--ha-card-background:${hg};">` : "<ha-card>";
      return `<style>${KACHEL_CSS}${CONTAINER_CSS}</style>${karte}${titel}${reihen || `<div class="leer">Noch keine Kacheln – im Editor hinzufügen.</div>`}</ha-card>`;
    }

    _klick(e) {
      const el = e.composedPath().find((x) => x && x.classList && x.classList.contains("klickbar"));
      if (!el) return;
      const r = this._reihen[Number(el.dataset.r)];
      const k = r && r.kacheln[Number(el.dataset.i)];
      if (k) aktionAusfuehren(this, k);
    }
  }

  if (!customElements.get("info-kachel")) customElements.define("info-kachel", InfoKachel);
  if (!customElements.get("info-kachel-container")) customElements.define("info-kachel-container", InfoKachelContainer);

  // ---------- Editoren ----------

  const LABEL = {
    titel: "Titel", icon: "Icon", entity: "Entität", attribut: "Wert", format: "Format", nachkommastellen: "Nachkommastellen",
    einheit: "Einheit", schrift_modus: "Schriftgröße", schrift_px: "Größe (px)", trend_attribut: "Trendpfeil neben der Zahl", label: "Beschriftung", text: "fester Text",
    modus: "Ampel", grund: "Grundfarbe", ab: "ab", farbe: "Farbe", wert: "Zustand", sonst: "sonst", aktion: "Beim Antippen",
    pfad: "Seite oder Adresse", spalten: "Spalten", breite: "Breite in der Reihe", rechts: "Ganz rechts in der Reihe (abgesetzt)", min_breite: "Mindestbreite je Kachel (px)",
  };
  const HILFE = {
    titel: "leer = Name der Entität",
    icon: "leer = Icon der Entität",
    einheit: "leer = automatisch",
    nachkommastellen: "leer = automatisch",
    trend_attribut: "Attribut mit → ↗ ↑ ⇈ ↘ ↓ ⇊ oder einem Richtungsnamen (Flat, FortyFiveUp, SingleDown …) – grün gleichbleibend, orange langsam, rot schnell (doppelt = sehr schnell)",
    rechts: "Die Kachel steht in der letzten Spalte der Reihe, getrennt von den übrigen – z. B. für einen Wert, der nicht zur Gruppe gehört. Ist die Reihe voll, steht sie einfach am Ende.",
    pfad: "z. B. /dashboard-diabetes/diabetes oder https://…",
    spalten: "automatisch = so viele, wie nebeneinander passen",
  };
  const HILFE_ZEILE = { entity: "leer = Entität der Kachel", text: "fester Text statt eines Werts (nur ohne Entität und Wert)" };
  const HILFE_AMPEL = { entity: "leer = Wert der Kachel" };
  const LABEL_KARTE = { titel: "Titel der Karte", min_hoehe: "Mindesthöhe je Kachel (px)", strecken: "Kacheln auf die ganze Breite strecken",
    titel_links: "Titel links als erstes Feld (statt darüber)", ampel_stil: "Ampelfarbe zeigen als" };
  const HILFE_KARTE = { titel: "optional – über allen Reihen oder links in der ersten Reihe", spalten: "automatisch = so viele, wie nebeneinander passen", icon: "",
    ampel_stil: "gilt für alle Kacheln; einzelne Kacheln können es unter „Ampel“ ändern" };
  const LABEL_REIHE = { titel: "Überschrift", sortierung: "Sortierung", titel_links: "Überschrift links als erstes Feld (statt darüber)" };

  // HA lädt seine Formular-Bausteine (ha-form, Auswahlfelder, Sortierhilfe) erst mit einem Editor –
  // einmal den Editor der Entitäten-Karte laden, dann sind sie da.
  let ladenVersprechen = null;
  function haFormLaden() {
    if (!ladenVersprechen) {
      ladenVersprechen = (async () => {
        try {
          if (window.loadCardHelpers) {
            const helpers = await window.loadCardHelpers();
            const c = await helpers.createCardElement({ type: "entities", entities: [] });
            if (c && c.constructor && c.constructor.getConfigElement) await c.constructor.getConfigElement();
          }
        } catch (e) {
          /* egal – ha-form kommt dann mit dem Editor */
        }
      })();
    }
    return ladenVersprechen.then(() => customElements.whenDefined("ha-form"));
  }

  function formular(hass, schema, data, onChange, hilfe = HILFE, labels = LABEL) {
    const f = document.createElement("ha-form");
    f.computeLabel = (s) => labels[s.name] ?? LABEL[s.name] ?? s.name;
    f.computeHelper = (s) => hilfe[s.name];
    f.hass = hass;
    setzeSchema(f, schema);
    setzeDaten(f, data);
    f.addEventListener("value-changed", (e) => {
      e.stopPropagation();
      onChange({ ...e.detail.value });
    });
    return f;
  }

  function setzeSchema(f, schema) {
    const j = JSON.stringify(schema);
    if (f._ikSchema === j) return;
    f._ikSchema = j;
    f.schema = schema;
  }

  function setzeDaten(f, data) {
    if (f.data && JSON.stringify(f.data) === JSON.stringify(data)) return;
    f.data = data;
  }

  function knopf(icon, titel, cls) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "kn" + (cls ? " " + cls : "");
    b.title = titel;
    b.setAttribute("aria-label", titel);
    b.innerHTML = `<ha-icon icon="${icon}"></ha-icon>`;
    return b;
  }

  function textKnopf(icon, text) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "tk";
    b.innerHTML = `<ha-icon icon="${icon}"></ha-icon><span>${esc(text)}</span>`;
    return b;
  }

  function attributOptionen(hass, entity, aktuell, zustandText) {
    const st = entity && hass ? hass.states[entity] : null;
    const opts = [{ value: ZUSTAND, label: zustandText || (st ? `Zustand · ${String(st.state).slice(0, 30)}${st.attributes.unit_of_measurement ? " " + st.attributes.unit_of_measurement : ""}` : "Zustand") }];
    for (const a of attributListe(st)) opts.push({ value: a.pfad, label: `${a.pfad} · ${a.vorschau}` });
    if (aktuell && !opts.some((o) => o.value === aktuell)) opts.push({ value: aktuell, label: aktuell });
    return opts;
  }

  const FORMAT_OPT = FORMATE.map(([value, label]) => ({ value, label }));
  const SORT_OPT = SORTIERUNGEN.map(([value, label]) => ({ value, label }));
  const STIL_TEXTE = { streifen: "Streifen links", voll: "ganze Kachel (kräftig)", leicht: "ganze Kachel (leicht getönt)" };
  const STIL_OPT = AMPEL_STILE.map((value) => ({ value, label: STIL_TEXTE[value] }));
  const ALLE_FARBEN = Object.keys(FARBEN);
  const AMPEL_FARBEN = ALLE_FARBEN.filter((n) => n !== "durchsichtig");

  // ---------- Farbwähler mit Standardfarben und eigenen, gespeicherten Farben ----------
  // Eigene Farben liegen in den Benutzerdaten von Home Assistant (gelten auf allen Geräten dieses Benutzers),
  // ersatzweise im Browser.
  const FARB_SPEICHER = "info-kachel-farben";
  const MAX_EIGENE = 24;
  let eigeneFarben = null;
  let eigeneLaden = null;
  const farbHoerer = new Set();

  function farbenNorm(liste) {
    const aus = [];
    for (const x of Array.isArray(liste) ? liste : []) {
      if (typeof x !== "string") continue;
      const t = x.trim();
      if (!t || farbName(t) || /^transparent$/i.test(t) || !farbeCss(t)) continue;
      if (aus.some((y) => y.toLowerCase() === t.toLowerCase())) continue;
      aus.push(t);
      if (aus.length >= MAX_EIGENE) break;
    }
    return aus;
  }

  function lokaleFarben() {
    try {
      return farbenNorm(JSON.parse(localStorage.getItem(FARB_SPEICHER) || "[]"));
    } catch (e) {
      return [];
    }
  }

  function eigeneFarbenLaden(hass) {
    if (eigeneFarben) return Promise.resolve(eigeneFarben);
    if (!hass) return Promise.resolve(lokaleFarben());
    if (!eigeneLaden) {
      eigeneLaden = (async () => {
        let liste = null;
        try {
          if (typeof hass.callWS === "function") {
            const r = await hass.callWS({ type: "frontend/get_user_data", key: FARB_SPEICHER });
            if (r && Array.isArray(r.value)) liste = r.value;
          }
        } catch (e) {
          /* egal – dann die Farben aus dem Browser */
        }
        eigeneFarben = liste ? farbenNorm(liste) : lokaleFarben();
        for (const f of farbHoerer) f();
        return eigeneFarben;
      })();
    }
    return eigeneLaden;
  }

  async function eigeneFarbenSetzen(hass, liste) {
    eigeneFarben = farbenNorm(liste);
    for (const f of farbHoerer) f();
    try {
      localStorage.setItem(FARB_SPEICHER, JSON.stringify(eigeneFarben));
    } catch (e) {
      /* egal */
    }
    try {
      if (hass && typeof hass.callWS === "function") await hass.callWS({ type: "frontend/set_user_data", key: FARB_SPEICHER, value: eigeneFarben });
    } catch (e) {
      /* egal – bleibt im Browser gespeichert */
    }
  }

  async function eigeneFarbeMerken(hass, farbe) {
    const t = String(farbe || "").trim();
    if (!t || farbName(t) || !farbeCss(t) || /^transparent$/i.test(t)) return;
    const liste = await eigeneFarbenLaden(hass);
    await eigeneFarbenSetzen(hass, [t, ...liste.filter((x) => x.toLowerCase() !== t.toLowerCase())]);
  }

  async function eigeneFarbeLoeschen(hass, farbe) {
    const liste = await eigeneFarbenLaden(hass);
    await eigeneFarbenSetzen(hass, liste.filter((x) => x.toLowerCase() !== String(farbe).toLowerCase()));
  }

  function hexAus(rgb) {
    return "#" + [rgb.r, rgb.g, rgb.b].map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0")).join("");
  }

  const farbSchluessel = (x) => farbName(x) || String(x ?? "").trim().toLowerCase();

  const FW_CSS = `
:host { display: block; min-width: 0; }
.fw { display: flex; flex-direction: column; min-width: 0; }
.feld { display: flex; align-items: center; gap: 10px; min-height: 52px; box-sizing: border-box; padding: 6px 8px 6px 12px; cursor: pointer;
  border-radius: 4px 4px 0 0; background: var(--input-fill-color, var(--mdc-text-field-fill-color, rgba(127,127,127,.08)));
  border-bottom: 1px solid var(--input-idle-line-color, var(--mdc-text-field-idle-line-color, rgba(127,127,127,.55))); outline: none; user-select: none; }
.feld:focus-visible { border-bottom: 2px solid var(--primary-color); }
.texte { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.lab { font-size: .75em; color: var(--secondary-text-color); line-height: 1.35; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.name { color: var(--primary-text-color); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.name.leer { color: var(--secondary-text-color); }
.vorschau { width: 26px; height: 26px; border-radius: 50%; flex: none; box-sizing: border-box; border: 1px solid rgba(127,127,127,.5); background: var(--c, transparent); }
.vorschau.ohne { border-style: dashed; background: none; }
.dreh { color: var(--secondary-text-color); display: inline-flex; transition: transform .15s; }
.fw.offen .dreh { transform: rotate(180deg); }
.palette { display: none; flex-direction: column; gap: 10px; padding: 10px 8px 10px; border: 1px solid var(--divider-color, rgba(127,127,127,.3)); border-top: 0; border-radius: 0 0 8px 8px; }
.fw.offen .palette { display: flex; }
.gruppe { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.glab { font-size: .8em; color: var(--secondary-text-color); flex-basis: 100%; }
.sw { position: relative; width: 30px; height: 30px; border-radius: 50%; border: 1px solid rgba(127,127,127,.5); padding: 0; margin: 0; cursor: pointer; box-sizing: border-box;
  background: var(--c, transparent); display: inline-flex; align-items: center; justify-content: center; color: var(--secondary-text-color); flex: none; font: inherit; }
.sw.durch, .vorschau.durch { background: repeating-conic-gradient(#c8c8c8 0 25%, #ffffff 0 50%) 50% / 10px 10px; }
.sw[aria-pressed="true"] { box-shadow: 0 0 0 2px var(--card-background-color, #fff), 0 0 0 4px var(--primary-color); }
.sw ha-icon { --mdc-icon-size: 18px; pointer-events: none; }
.sw.leer { background: none; border-style: dashed; }
.sw.neu { border-style: dashed; color: var(--primary-color); overflow: hidden; }
.sw.neu input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; border: 0; padding: 0; margin: 0; }
.sw.weg::after { content: "×"; position: absolute; top: -5px; right: -5px; width: 16px; height: 16px; border-radius: 50%; background: var(--error-color, #db4437);
  color: #fff; font-size: 13px; line-height: 15px; text-align: center; }
.sw.stift.an { background: var(--primary-color); color: var(--text-primary-color, #fff); border-color: transparent; }
.code { display: flex; gap: 6px; align-items: center; }
.code input { flex: 1; min-width: 0; font: inherit; font-size: .9em; padding: 7px 9px; border-radius: 6px; border: 1px solid var(--divider-color, rgba(127,127,127,.4));
  background: var(--card-background-color, transparent); color: var(--primary-text-color); }
.code input.fehler { border-color: var(--error-color, #db4437); }
.code button { font: inherit; font-size: .85em; border: 1px solid var(--divider-color, rgba(127,127,127,.4)); background: none; color: var(--primary-color);
  border-radius: 14px; padding: 6px 11px; cursor: pointer; white-space: nowrap; }
`;

  class IkFarbwahl extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      PebsLeeren.anbinden(this.shadowRoot); // ✕ zum Leeren in allen Eingabe- und Suchfeldern
      this._wert = "";
      this._label = "Farbe";
      this._leer = "keine";
      this._presets = ALLE_FARBEN;
      this._offen = false;
      this._weg = false; // eigene Farben löschen
      this._hoerer = () => this._zeichnen();
    }

    set hass(h) {
      this._hass = h;
      if (h && !eigeneFarben) eigeneFarbenLaden(h);
    }

    get hass() {
      return this._hass;
    }

    set label(t) {
      this._label = String(t ?? "");
      this._zeichnen();
    }

    set leerText(t) {
      this._leer = String(t ?? "");
      this._standard = null;
      this._zeichnen();
    }

    set presets(l) {
      this._presets = Array.isArray(l) ? l : ALLE_FARBEN;
      this._standard = null;
      this._zeichnen();
    }

    get value() {
      return this._wert;
    }

    set value(v) {
      const w = v === undefined || v === null ? "" : String(v);
      if (w === this._wert) return;
      this._wert = w;
      this._zeichnen();
    }

    connectedCallback() {
      farbHoerer.add(this._hoerer);
      if (this._hass && !eigeneFarben) eigeneFarbenLaden(this._hass);
      this._zeichnen();
    }

    disconnectedCallback() {
      farbHoerer.delete(this._hoerer);
    }

    _aufbau() {
      if (this._fertig) return;
      this._fertig = true;
      const r = this.shadowRoot;
      r.innerHTML = `<style>${FW_CSS}</style>
<div class="fw">
  <div class="feld" role="button" tabindex="0" aria-expanded="false">
    <span class="vorschau"></span>
    <span class="texte"><span class="lab"></span><span class="name"></span></span>
    <span class="dreh"><ha-icon icon="mdi:menu-down"></ha-icon></span>
  </div>
  <div class="palette">
    <div class="gruppe standard"></div>
    <div class="gruppe eigene"></div>
    <div class="code"><input type="text" spellcheck="false" autocomplete="off" aria-label="Farbe als Code" placeholder="#rrggbb, rgb(…) oder var(--…)"><button type="button">übernehmen</button></div>
  </div>
</div>`;
      const feld = r.querySelector(".feld");
      feld.addEventListener("click", () => this._umschalten());
      feld.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          this._umschalten();
        } else if (e.key === "Escape" && this._offen) {
          // nur den Farbwähler schließen, nicht den Dialog von HA
          e.preventDefault();
          e.stopPropagation();
          this._umschalten(false);
        }
      });
      const inp = r.querySelector(".code input");
      const uebernehmen = () => {
        const t = inp.value.trim();
        if (!t) {
          this._waehlen("");
          return;
        }
        if (!farbeCss(t)) {
          inp.classList.add("fehler");
          return;
        }
        inp.classList.remove("fehler");
        const w = /^transparent$/i.test(t) ? "durchsichtig" : farbName(t) || t;
        if (w === t) eigeneFarbeMerken(this._hass, t);
        this._waehlen(w);
      };
      // Tasten nicht an HA weitergeben (sonst schließt z. B. Esc den Dialog)
      inp.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.key === "Enter") {
          e.preventDefault();
          uebernehmen();
        }
      });
      inp.addEventListener("input", () => inp.classList.remove("fehler"));
      r.querySelector(".code button").addEventListener("click", uebernehmen);
    }

    _knopf(wert, titel, art) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "sw" + (art ? " " + art : "") + (wert === "durchsichtig" ? " durch" : "");
      b.dataset.w = wert;
      b.title = titel;
      b.setAttribute("aria-label", titel);
      if (art === "leer") b.innerHTML = `<ha-icon icon="mdi:close"></ha-icon>`;
      else if (wert !== "durchsichtig") b.style.setProperty("--c", farbeCss(wert) || "transparent");
      b.addEventListener("click", () => {
        if (art === "eigen" && this._weg) eigeneFarbeLoeschen(this._hass, wert);
        else this._waehlen(wert);
      });
      return b;
    }

    _standardBauen() {
      const g = this.shadowRoot.querySelector(".gruppe.standard");
      g.innerHTML = "";
      g.appendChild(this._knopf("", this._leer, "leer"));
      for (const n of this._presets) if (FARBEN[n]) g.appendChild(this._knopf(n, FARB_NAMEN[n] || n));
    }

    _eigeneBauen() {
      const g = this.shadowRoot.querySelector(".gruppe.eigene");
      const liste = eigeneFarben || [];
      if (!liste.length) this._weg = false;
      g.innerHTML = "";
      const lab = document.createElement("span");
      lab.className = "glab";
      lab.textContent = !liste.length ? "Eigene Farben – mit + eine Farbe wählen, sie wird hier gespeichert" : this._weg ? "Eigene Farben – zum Löschen antippen" : "Eigene Farben";
      g.appendChild(lab);
      for (const f of liste) {
        const b = this._knopf(f, f, "eigen");
        if (this._weg) b.classList.add("weg");
        g.appendChild(b);
      }
      // neue Farbe mit dem Farbwähler des Systems
      const neu = document.createElement("label");
      neu.className = "sw neu";
      neu.title = "neue Farbe wählen";
      neu.innerHTML = `<ha-icon icon="mdi:plus"></ha-icon><input type="color" aria-label="neue Farbe wählen">`;
      const inp = neu.querySelector("input");
      inp.addEventListener("change", () => {
        const v = String(inp.value || "").toLowerCase();
        if (!/^#[0-9a-f]{6}$/.test(v)) return;
        eigeneFarbeMerken(this._hass, v);
        this._waehlen(v);
      });
      g.appendChild(neu);
      if (liste.length) {
        const st = document.createElement("button");
        st.type = "button";
        st.className = "sw stift" + (this._weg ? " an" : "");
        st.title = this._weg ? "Löschen beenden" : "eigene Farben löschen";
        st.setAttribute("aria-label", st.title);
        st.innerHTML = `<ha-icon icon="${this._weg ? "mdi:check" : "mdi:pencil-outline"}"></ha-icon>`;
        st.addEventListener("click", () => {
          this._weg = !this._weg;
          this._zeichnen();
        });
        g.appendChild(st);
      }
    }

    _zeichnen() {
      this._aufbau();
      const r = this.shadowRoot;
      if (!this._standard) {
        this._standard = true;
        this._standardBauen();
      }
      const schl = JSON.stringify([eigeneFarben || [], this._weg]);
      if (schl !== this._eigenSchl) {
        this._eigenSchl = schl;
        this._eigeneBauen();
      }
      r.querySelector(".fw").classList.toggle("offen", this._offen);
      r.querySelector(".feld").setAttribute("aria-expanded", String(this._offen));
      r.querySelector(".lab").textContent = this._label;
      const css = farbeCss(this._wert);
      const vs = r.querySelector(".vorschau");
      vs.classList.toggle("durch", css === "transparent");
      vs.classList.toggle("ohne", !css);
      vs.style.setProperty("--c", css && css !== "transparent" ? css : "transparent");
      const nm = r.querySelector(".name");
      nm.textContent = !this._wert ? this._leer : css ? farbText(this._wert) : `${this._wert} (unbekannte Farbe)`;
      nm.classList.toggle("leer", !this._wert);
      const w = farbSchluessel(this._wert);
      for (const b of r.querySelectorAll(".sw[data-w]")) b.setAttribute("aria-pressed", String(farbSchluessel(b.dataset.w) === w));
      const start = rgbAus(css || "");
      const farbe = r.querySelector(".sw.neu input");
      if (farbe) farbe.value = start && start.a > 0 ? hexAus(start) : "#3a86ff";
      const code = r.querySelector(".code input");
      if (code && r.activeElement !== code) {
        code.value = this._wert && !farbName(this._wert) ? this._wert : "";
        code.classList.remove("fehler");
      }
    }

    _umschalten(an) {
      this._offen = an === undefined ? !this._offen : !!an;
      if (!this._offen) this._weg = false;
      this.toggleAttribute("offen", this._offen);
      this._zeichnen();
    }

    _waehlen(w) {
      this._wert = w;
      this._offen = false;
      this._weg = false;
      this.toggleAttribute("offen", false);
      this._zeichnen();
      this.dispatchEvent(new CustomEvent("farbe-geaendert", { detail: { value: w } }));
    }
  }

  if (!customElements.get("ik-farbwahl")) customElements.define("ik-farbwahl", IkFarbwahl);

  function farbwahl(hass, label, leer, wert, onChange, presets) {
    const fw = document.createElement("ik-farbwahl");
    fw.label = label;
    fw.leerText = leer;
    if (presets) fw.presets = presets;
    fw.hass = hass;
    fw.value = wert || "";
    fw.addEventListener("farbe-geaendert", (e) => {
      e.stopPropagation();
      onChange(e.detail.value || "");
    });
    return fw;
  }

  const EDITOR_CSS = `
:host { display: block; }
.ed { display: flex; flex-direction: column; gap: 6px; }
h3 { margin: 14px 0 2px; font-size: 1em; font-weight: 500; color: var(--primary-color); display: flex; align-items: center; gap: 8px; }
h3:first-child { margin-top: 2px; }
.hinweis { font-size: .85em; color: var(--secondary-text-color); margin: 0 2px 4px; line-height: 1.4; }
.vorschau { font-size: .85em; color: var(--secondary-text-color); margin: 2px 2px 0; }
.vorschau b { color: var(--primary-text-color); font-weight: 500; }
.liste { display: flex; flex-direction: column; gap: 8px; }
.eintrag { border: 1px solid var(--divider-color, rgba(127,127,127,.3)); border-radius: 10px; padding: 8px 8px 4px; position: relative; }
.eintrag .leiste { display: flex; gap: 2px; justify-content: flex-end; align-items: center; margin-bottom: 2px; }
.eintrag .leiste .nr { flex: 1; font-size: .85em; color: var(--secondary-text-color); }
.reihe { display: flex; gap: 6px; align-items: flex-start; }
.reihe > ha-form { flex: 1; }
.kn { border: 0; background: none; color: var(--secondary-text-color); padding: 4px; border-radius: 50%; cursor: pointer; display: inline-flex; }
.kn:hover { background: rgba(127,127,127,.15); }
.kn[disabled] { opacity: .35; cursor: default; background: none; }
.kn.rot { color: var(--error-color, #db4437); }
.kn ha-icon { --mdc-icon-size: 20px; }
.tk { align-self: flex-start; display: inline-flex; align-items: center; gap: 4px; border: 1px solid var(--divider-color, rgba(127,127,127,.3));
  border-radius: 18px; padding: 5px 12px 5px 8px; background: none; color: var(--primary-color); font: inherit; font-size: .92em; cursor: pointer; }
.tk ha-icon { --mdc-icon-size: 18px; }
.tk[disabled] { opacity: .45; cursor: default; }
.knoepfe { display: flex; gap: 8px; flex-wrap: wrap; }
.kachel-kopf { display: flex; align-items: center; gap: 6px; cursor: pointer; padding: 2px 0 4px; }
.kachel-kopf .name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
.kachel-kopf .name small { color: var(--secondary-text-color); font-weight: 400; margin-left: 6px; }
.kachel-kopf .pfeil { flex: none; color: var(--secondary-text-color); display: inline-flex; }
.farbpunkt { width: 10px; height: 10px; border-radius: 50%; flex: none; background: var(--divider-color); }
.kliste:empty { min-height: 30px; border: 1px dashed var(--divider-color, rgba(127,127,127,.3)); border-radius: 8px; }
.reihe-box { padding: 8px 8px 10px; background: rgba(127,127,127,.04); }
.reihe-box .knoepfe { margin-top: 8px; }
.griff { cursor: grab; color: var(--secondary-text-color); display: inline-flex; touch-action: none; }
.griff ha-icon { --mdc-icon-size: 20px; }
.ampelzeile { flex-wrap: wrap; }
.ampelzeile > ha-form { flex: 1 1 110px; min-width: 0; }
.ampelzeile > ik-farbwahl { flex: 1 1 150px; }
.ampelzeile > ik-farbwahl[offen] { flex-basis: 100%; order: 5; }
.ampelzeile > .kn { margin-top: 12px; }
`;

  class InfoKachelEditor extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._cfg = {};
      this._formen = {};
      this._struktur = "";
    }

    set hass(h) {
      this._hass = h;
      for (const f of this.shadowRoot.querySelectorAll("ha-form, ik-farbwahl")) f.hass = h;
      this._vorschau();
    }

    /** eingebettet: im Zeilen-Editor; dann statt config-changed ein eigenes Ereignis */
    set eingebettet(v) {
      this._eingebettet = !!v;
    }

    setConfig(cfg) {
      this._cfg = { ...(cfg || {}) };
      this._aufbauen();
    }

    connectedCallback() {
      haFormLaden().then(() => this._aufbauen(true));
    }

    _senden() {
      const neu = sauber(this._cfg);
      if (this._eingebettet) {
        this.dispatchEvent(new CustomEvent("kachel-geaendert", { detail: { config: neu } }));
      } else {
        this.dispatchEvent(new CustomEvent("config-changed", { bubbles: true, composed: true, detail: { config: neu } }));
      }
    }

    _aendern(neu, umbauen) {
      this._cfg = neu;
      this._senden();
      this._aufbauen(umbauen);
    }

    // Struktur nur bei Änderungen der Listen neu aufbauen (sonst nur Daten setzen → Eingabefokus bleibt)
    _strukturSchluessel() {
      const c = this._cfg;
      const a = c.ampel || {};
      return JSON.stringify([
        (c.zeilen || []).length, a.modus || "aus", (a.grenzen || []).length, (a.zustaende || []).length,
        c.aktion || "mehr", c.schrift && c.schrift !== "auto" ? "px" : "auto", !!customElements.get("ha-form"), !!this._eingebettet,
      ]);
    }

    _aufbauen(erzwingen) {
      if (!this._hass && !erzwingen) return;
      const schluessel = this._strukturSchluessel();
      if (!erzwingen && schluessel === this._struktur && this.shadowRoot.querySelector(".ed")) {
        this._datenSetzen();
        this._vorschau();
        return;
      }
      this._struktur = schluessel;
      const r = this.shadowRoot;
      r.innerHTML = `<style>${EDITOR_CSS}</style><div class="ed"></div>`;
      const ed = r.querySelector(".ed");
      if (!customElements.get("ha-form")) {
        ed.innerHTML = `<div class="hinweis">Editor wird geladen …</div>`;
        return;
      }
      const c = this._cfg;
      this._formen = {};
      const h = (t) => {
        const el = document.createElement("h3");
        el.textContent = t;
        ed.appendChild(el);
        return el;
      };

      // Kopfzeile
      h("Kopfzeile");
      this._formen.kopf = formular(this._hass, this._kopfSchema(), {}, (v) => this._aendern({ ...this._cfg, titel: v.titel, icon: v.icon,
        breite: this._eingebettet && v.breite && v.breite !== "1" ? Number(v.breite) : undefined,
        rechts: this._eingebettet && v.rechts ? true : undefined }));
      this._formen.kopf.dataset.form = "kopf";
      ed.appendChild(this._formen.kopf);
      this._fwHg = farbwahl(this._hass, "Hintergrund der Kachel", this._eingebettet ? "wie im Container eingestellt" : "Standard",
        c.hintergrund, (w) => this._aendern({ ...this._cfg, hintergrund: w || undefined }), ALLE_FARBEN);
      this._fwHg.dataset.fw = "hintergrund";
      ed.appendChild(this._fwHg);

      // Hauptwert
      h("Hauptwert (groß)");
      this._formen.haupt = formular(this._hass, this._hauptSchema(), {}, (v) => {
        const neu = { ...this._cfg, entity: v.entity, attribut: v.attribut && v.attribut !== ZUSTAND ? v.attribut : undefined, format: v.format === "auto" ? undefined : v.format,
          nachkommastellen: v.nachkommastellen, einheit: v.einheit,
          schrift: v.schrift_modus === "px" ? Number(v.schrift_px) || 28 : undefined,
          trend: v.trend_attribut && v.trend_attribut !== ZUSTAND ? { ...(this._cfg.trend || {}), attribut: v.trend_attribut }
            : this._cfg.trend && this._cfg.trend.entity && !this._cfg.trend.attribut ? this._cfg.trend : undefined };
        const entWechsel = (v.entity || "") !== (this._cfg.entity || "");
        if (entWechsel) neu.attribut = undefined;
        this._aendern(neu, entWechsel);
      });
      this._formen.haupt.dataset.form = "haupt";
      ed.appendChild(this._formen.haupt);
      const vs = document.createElement("div");
      vs.className = "vorschau";
      vs.dataset.v = "haupt";
      ed.appendChild(vs);

      // Zeilen
      h("Zeilen darunter");
      const liste = document.createElement("div");
      liste.className = "liste";
      ed.appendChild(liste);
      (c.zeilen || []).forEach((z, i) => liste.appendChild(this._zeileEintrag(z, i)));
      const plus = textKnopf("mdi:plus", "Zeile hinzufügen");
      plus.addEventListener("click", () => this._aendern({ ...this._cfg, zeilen: [...(this._cfg.zeilen || []), {}] }, true));
      ed.appendChild(plus);
      if (!(c.zeilen || []).length) {
        const hn = document.createElement("div");
        hn.className = "hinweis";
        hn.textContent = "Zeilen zeigen weitere Werte – den Zustand oder ein Attribut dieser oder einer anderen Entität, mit Beschriftung.";
        ed.insertBefore(hn, plus);
      }

      // Ampel
      h("Ampel (Farbe)");
      const a = c.ampel || {};
      this._formen.ampel = formular(this._hass, this._ampelSchema(), {}, (v) => {
        const stil = AMPEL_STILE.includes(v.stil) && !(v.stil === "streifen" && !this._eingebettet) ? v.stil : undefined;
        const am = { ...(this._cfg.ampel || {}), modus: v.modus, entity: v.entity || undefined, attribut: v.attribut && v.attribut !== ZUSTAND ? v.attribut : undefined, stil };
        if (am.entity !== (this._cfg.ampel || {}).entity) am.attribut = undefined;
        if (am.modus === "grenzen" && !(am.grenzen || []).length) am.grenzen = [{ ab: "", farbe: "orange" }];
        if (am.modus === "zustaende" && !(am.zustaende || []).length) am.zustaende = [{ wert: "", farbe: "gruen" }];
        const umbau = am.modus !== ((this._cfg.ampel || {}).modus || "aus") || am.entity !== (this._cfg.ampel || {}).entity;
        this._aendern({ ...this._cfg, ampel: am.modus === "aus" ? undefined : am }, umbau);
      }, HILFE_AMPEL, { ...LABEL, stil: "Darstellung" });
      this._formen.ampel.dataset.form = "ampel";
      ed.appendChild(this._formen.ampel);
      this._fwGrund = null;
      if (a.modus === "grenzen" || a.modus === "zustaende") {
        const feldGrund = a.modus === "grenzen" ? "grund" : "sonst";
        this._fwGrund = farbwahl(this._hass, a.modus === "grenzen" ? "Grundfarbe (unter der ersten Grenze)" : "sonst (alle anderen Zustände)", "keine",
          a[feldGrund], (w) => this._aendern({ ...this._cfg, ampel: { ...(this._cfg.ampel || {}), [feldGrund]: w || undefined } }), AMPEL_FARBEN);
        this._fwGrund.dataset.fw = feldGrund;
        ed.appendChild(this._fwGrund);
        const gl = document.createElement("div");
        gl.className = "liste";
        ed.appendChild(gl);
        const feld = a.modus === "grenzen" ? "grenzen" : "zustaende";
        (a[feld] || []).forEach((g, i) => gl.appendChild(this._ampelEintrag(feld, g, i)));
        const p2 = textKnopf("mdi:plus", a.modus === "grenzen" ? "Grenze hinzufügen" : "Zustand hinzufügen");
        p2.addEventListener("click", () => {
          const am = { ...(this._cfg.ampel || {}) };
          am[feld] = [...(am[feld] || []), feld === "grenzen" ? { ab: "", farbe: "gruen" } : { wert: "", farbe: "rot" }];
          this._aendern({ ...this._cfg, ampel: am }, true);
        });
        ed.appendChild(p2);
        const hn = document.createElement("div");
        hn.className = "hinweis";
        hn.textContent = a.modus === "grenzen"
          ? "Die Farbe gilt ab dem Wert bis zur nächsten Grenze, darunter die Grundfarbe. Bei Datum/Uhrzeit zählen die Tage bis dahin (vorbei = negativ, 0,5 = 12 Stunden)."
          : "Groß-/Kleinschreibung egal; für alle anderen Zustände gilt „sonst“.";
        ed.appendChild(hn);
      }
      const va = document.createElement("div");
      va.className = "vorschau";
      va.dataset.v = "ampel";
      ed.appendChild(va);

      // Aktion
      h("Beim Antippen");
      this._formen.aktion = formular(this._hass, this._aktionSchema(), {}, (v) => {
        const umbau = (v.aktion || "mehr") !== (this._cfg.aktion || "mehr");
        this._aendern({ ...this._cfg, aktion: v.aktion === "mehr" ? undefined : v.aktion, pfad: v.aktion === "seite" ? v.pfad : undefined }, umbau);
      });
      this._formen.aktion.dataset.form = "aktion";
      ed.appendChild(this._formen.aktion);
      const fuss = document.createElement("div");
      fuss.className = "hinweis";
      fuss.textContent = `Info-Kachel ${IK_VERSION}`;
      ed.appendChild(fuss);
      this._datenSetzen();
      this._vorschau();
    }

    _kopfSchema() {
      const s = [{ type: "grid", name: "", schema: [{ name: "titel", selector: { text: {} } }, { name: "icon", selector: { icon: {} } }] }];
      if (this._eingebettet) {
        s.push({ name: "breite", selector: { select: { options: [1, 2, 3, 4].map((n) => ({ value: String(n), label: n === 1 ? "1 Spalte" : `${n} Spalten` })), mode: "dropdown" } } });
        s.push({ name: "rechts", selector: { boolean: {} } });
      }
      return s;
    }

    _hauptSchema() {
      const c = this._cfg;
      const s = [
        { name: "entity", selector: { entity: {} } },
        { name: "attribut", selector: { select: { options: attributOptionen(this._hass, c.entity, c.attribut), mode: "dropdown", custom_value: true } } },
        { type: "grid", name: "", schema: [
          { name: "format", selector: { select: { options: FORMAT_OPT, mode: "dropdown" } } },
          { name: "einheit", selector: { text: {} } },
        ] },
        { type: "grid", name: "", schema: [
          { name: "nachkommastellen", selector: { number: { min: 0, max: 6, step: 1, mode: "box" } } },
          { name: "schrift_modus", selector: { select: { options: [{ value: "auto", label: "automatisch (passt sich an)" }, { value: "px", label: "fest" }], mode: "dropdown" } } },
        ] },
      ];
      if (c.schrift && c.schrift !== "auto") s.push({ name: "schrift_px", selector: { number: { min: 10, max: 96, step: 1, mode: "slider" } } });
      const tr = c.trend || {};
      s.push({ name: "trend_attribut", selector: { select: { options: attributOptionen(this._hass, tr.entity || c.entity, tr.attribut, "kein Pfeil"), mode: "dropdown", custom_value: true } } });
      return s;
    }

    _ampelSchema() {
      const a = this._cfg.ampel || {};
      const s = [{ name: "modus", selector: { select: { options: [{ value: "aus", label: "aus" }, { value: "grenzen", label: "nach Grenzen (Zahl, Datum)" }, { value: "zustaende", label: "nach Zustand (Text)" }], mode: "dropdown" } } }];
      if (a.modus === "grenzen" || a.modus === "zustaende") {
        s.push({ name: "entity", selector: { entity: {} } });
        const ent = a.entity || this._cfg.entity;
        if (ent) s.push({ name: "attribut", selector: { select: { options: attributOptionen(this._hass, ent, a.attribut, a.entity ? "" : "wie der Hauptwert"), mode: "dropdown", custom_value: true } } });
        const stile = this._eingebettet ? [{ value: "@container", label: "wie im Container eingestellt" }, ...STIL_OPT] : STIL_OPT;
        s.push({ name: "stil", selector: { select: { options: stile, mode: "dropdown" } } });
      }
      return s;
    }

    _aktionSchema() {
      const s = [{ name: "aktion", selector: { select: { options: [{ value: "mehr", label: "Details der Entität" }, { value: "seite", label: "Seite oder Adresse öffnen" }, { value: "keine", label: "nichts" }], mode: "dropdown" } } }];
      if (this._cfg.aktion === "seite") s.push({ name: "pfad", selector: { text: {} } });
      return s;
    }

    _datenSetzen() {
      const c = this._cfg;
      const a = c.ampel || {};
      if (!this._formen.kopf) return;
      setzeSchema(this._formen.kopf, this._kopfSchema());
      setzeDaten(this._formen.kopf, { titel: c.titel || "", icon: c.icon || "", breite: c.breite ? String(c.breite) : "1", rechts: !!c.rechts });
      setzeSchema(this._formen.haupt, this._hauptSchema());
      setzeDaten(this._formen.haupt, {
        entity: c.entity || "", attribut: c.attribut || ZUSTAND, format: c.format || "auto", einheit: c.einheit ?? "",
        nachkommastellen: c.nachkommastellen ?? undefined, schrift_modus: c.schrift && c.schrift !== "auto" ? "px" : "auto", schrift_px: Number(c.schrift) || 28,
        trend_attribut: (c.trend && c.trend.attribut) || ZUSTAND,
      });
      setzeSchema(this._formen.ampel, this._ampelSchema());
      setzeDaten(this._formen.ampel, { modus: a.modus || "aus", entity: a.entity || "", attribut: a.attribut || ZUSTAND,
        stil: AMPEL_STILE.includes(a.stil) ? a.stil : this._eingebettet ? "@container" : "streifen" });
      if (this._fwHg) this._fwHg.value = c.hintergrund || "";
      if (this._fwGrund) this._fwGrund.value = (a.modus === "grenzen" ? a.grund : a.sonst) || "";
      setzeSchema(this._formen.aktion, this._aktionSchema());
      setzeDaten(this._formen.aktion, { aktion: c.aktion || "mehr", pfad: c.pfad || "" });
      for (const el of this.shadowRoot.querySelectorAll("[data-zeile]")) {
        const i = Number(el.dataset.zeile);
        const z = (c.zeilen || [])[i] || {};
        setzeSchema(el, this._zeileSchema(z, i));
        setzeDaten(el, { entity: z.entity || "", attribut: z.attribut || ZUSTAND, label: z.label || "", format: z.format || "auto", einheit: z.einheit || "", nachkommastellen: z.nachkommastellen ?? undefined, text: z.text || "" });
      }
      for (const el of this.shadowRoot.querySelectorAll("[data-ampel]")) {
        const [feld, i] = el.dataset.ampel.split(":");
        const g = (a[feld] || [])[Number(i)] || {};
        if (el.localName === "ik-farbwahl") el.value = g.farbe || "";
        else setzeDaten(el, feld === "grenzen" ? { ab: g.ab ?? "" } : { wert: g.wert ?? "" });
      }
    }

    _zeileSchema(z, i) {
      const ent = z.entity || this._cfg.entity;
      // „Darstellung“ aufgeklappt, sobald etwas eingestellt ist – und dann offen lassen
      if (!this._darst) this._darst = new Set();
      if (z.format || z.einheit || (z.nachkommastellen !== undefined && z.nachkommastellen !== "") || z.text) this._darst.add(i);
      const offen = this._darst.has(i);
      return [
        { type: "grid", name: "", schema: [
          { name: "label", selector: { text: {} } },
          { name: "entity", selector: { entity: {} } },
        ] },
        { name: "attribut", selector: { select: { options: attributOptionen(this._hass, ent, z.attribut), mode: "dropdown", custom_value: true } } },
        { type: "expandable", name: "", title: "Darstellung", expanded: offen, schema: [
          { type: "grid", name: "", schema: [
            { name: "format", selector: { select: { options: FORMAT_OPT, mode: "dropdown" } } },
            { name: "einheit", selector: { text: {} } },
            { name: "nachkommastellen", selector: { number: { min: 0, max: 6, step: 1, mode: "box" } } },
          ] },
          { name: "text", selector: { text: {} } },
        ] },
      ];
    }

    _zeileEintrag(z, i) {
      const n = (this._cfg.zeilen || []).length;
      const box = document.createElement("div");
      box.className = "eintrag";
      const leiste = document.createElement("div");
      leiste.className = "leiste";
      leiste.innerHTML = `<span class="nr">Zeile ${i + 1}</span>`;
      const hoch = knopf("mdi:arrow-up", "nach oben");
      const runter = knopf("mdi:arrow-down", "nach unten");
      const weg = knopf("mdi:delete-outline", "Zeile entfernen", "rot");
      hoch.disabled = i === 0;
      runter.disabled = i === n - 1;
      hoch.addEventListener("click", () => this._zeileVerschieben(i, -1));
      runter.addEventListener("click", () => this._zeileVerschieben(i, 1));
      weg.addEventListener("click", () => {
        const zl = [...(this._cfg.zeilen || [])];
        zl.splice(i, 1);
        this._darst = new Set();
        this._aendern({ ...this._cfg, zeilen: zl }, true);
      });
      leiste.append(hoch, runter, weg);
      box.appendChild(leiste);
      const f = formular(this._hass, this._zeileSchema(z, i), {}, (v) => {
        const zl = [...(this._cfg.zeilen || [])];
        const alt = zl[i] || {};
        const neu = { label: v.label, entity: v.entity || undefined, attribut: v.attribut && v.attribut !== ZUSTAND ? v.attribut : undefined,
          format: v.format === "auto" ? undefined : v.format, einheit: v.einheit, nachkommastellen: v.nachkommastellen, text: v.text };
        if ((neu.entity || "") !== (alt.entity || "")) neu.attribut = undefined;
        zl[i] = neu;
        this._aendern({ ...this._cfg, zeilen: zl }, (neu.entity || "") !== (alt.entity || ""));
      }, HILFE_ZEILE);
      f.dataset.zeile = String(i);
      box.appendChild(f);
      const vs = document.createElement("div");
      vs.className = "vorschau";
      vs.dataset.v = "zeile:" + i;
      box.appendChild(vs);
      return box;
    }

    _zeileVerschieben(i, d) {
      const zl = [...(this._cfg.zeilen || [])];
      const j = i + d;
      if (j < 0 || j >= zl.length) return;
      [zl[i], zl[j]] = [zl[j], zl[i]];
      this._darst = new Set();
      this._aendern({ ...this._cfg, zeilen: zl }, true);
    }

    _ampelEintrag(feld, g, i) {
      const reihe = document.createElement("div");
      reihe.className = "reihe ampelzeile";
      const schema = [feld === "grenzen" ? { name: "ab", selector: { number: { mode: "box", step: "any" } } } : { name: "wert", selector: { text: {} } }];
      const liste = (fn) => {
        const am = { ...(this._cfg.ampel || {}) };
        const l = [...(am[feld] || [])];
        fn(l);
        am[feld] = l;
        return am;
      };
      const f = formular(this._hass, schema, {}, (v) => {
        const am = liste((l) => {
          l[i] = feld === "grenzen" ? { ...(l[i] || {}), ab: v.ab ?? "" } : { ...(l[i] || {}), wert: v.wert ?? "" };
        });
        this._aendern({ ...this._cfg, ampel: am });
      });
      f.dataset.ampel = `${feld}:${i}`;
      const fw = farbwahl(this._hass, "Farbe", "keine", g.farbe, (w) => {
        const am = liste((l) => {
          l[i] = { ...(l[i] || {}), farbe: w || undefined };
        });
        this._aendern({ ...this._cfg, ampel: am });
      }, AMPEL_FARBEN);
      fw.dataset.ampel = `${feld}:${i}`;
      const weg = knopf("mdi:delete-outline", "entfernen", "rot");
      weg.addEventListener("click", () => {
        const am = liste((l) => l.splice(i, 1));
        this._aendern({ ...this._cfg, ampel: am }, true);
      });
      reihe.append(f, fw, weg);
      return reihe;
    }

    _vorschau() {
      if (!this._hass) return;
      const c = this._cfg;
      const tz = this._hass.config ? this._hass.config.time_zone : undefined;
      const r = this.shadowRoot;
      const vh = r.querySelector('[data-v="haupt"]');
      if (vh) {
        if (!c.entity) vh.textContent = "Entität wählen – mit der Suche im Feld.";
        else {
          const roh = wertHolen(this._hass, c.entity, c.attribut);
          const w = formatiere(this._hass, roh, optionen(this._hass, c, tz));
          vh.innerHTML = roh.fehlt ? "Entität nicht gefunden" : `Anzeige: <b>${esc(w.text)}${w.einheit ? " " + esc(w.einheit) : ""}</b>${roh.wert !== undefined && typeof roh.wert !== "object" ? ` · Rohwert ${esc(String(roh.wert).slice(0, 60))}` : ""}`;
        }
      }
      for (const el of r.querySelectorAll('[data-v^="zeile:"]')) {
        const z = (c.zeilen || [])[Number(el.dataset.v.split(":")[1])] || {};
        if (z.text && !z.entity && !z.attribut) {
          el.innerHTML = `Anzeige: <b>${esc(z.label ? z.label + " " : "")}${esc(z.text)}</b>`;
          continue;
        }
        const roh = wertHolen(this._hass, z.entity || c.entity, z.attribut);
        const w = formatiere(this._hass, roh, optionen(this._hass, z, tz));
        el.innerHTML = roh.fehlt ? "Entität fehlt" : `Anzeige: <b>${esc(z.label ? z.label + " " : "")}${esc(w.text)}${w.einheit ? " " + esc(w.einheit) : ""}</b>`;
      }
      const va = r.querySelector('[data-v="ampel"]');
      if (va) {
        const a = c.ampel || {};
        if (!a.modus || a.modus === "aus") va.textContent = "";
        else {
          const roh = a.entity ? wertHolen(this._hass, a.entity, a.attribut) : a.attribut ? wertHolen(this._hass, c.entity, a.attribut) : wertHolen(this._hass, c.entity, c.attribut);
          const x = zahlWert(roh.wert);
          const farbe = ampelFarbe(c, this._hass, wertHolen(this._hass, c.entity, c.attribut));
          const name = Object.entries(FARBEN).find(([, v]) => v === farbe);
          const stil = AMPEL_STILE.includes(a.stil) && farbe ? ` · ${STIL_TEXTE[a.stil]}` : "";
          va.innerHTML = `Jetzt: <b>${esc(a.modus === "grenzen" && x !== null ? zahlText(x, istDatum(String(roh.wert)) ? 1 : null, "de") + (istDatum(String(roh.wert)) ? " Tage" : "") : String(roh.wert ?? "–"))}</b> → <b>${farbe ? esc(name ? FARB_NAMEN[name[0]] : farbe) : "keine Farbe"}</b>${esc(stil)}`;
        }
      }
    }
  }

  class InfoKachelContainerEditor extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._cfg = { reihen: [] };
      this._offen = new Set(); // offene Kacheln als "Reihe:Index"
      this._struktur = "";
    }

    set hass(h) {
      this._hass = h;
      for (const f of this.shadowRoot.querySelectorAll("ha-form, info-kachel-editor, ik-farbwahl")) f.hass = h;
    }

    setConfig(cfg) {
      const c = { ...(cfg || {}) };
      c.reihen = reihenVon(c);
      delete c.kacheln;
      this._cfg = c;
      this._aufbauen();
    }

    connectedCallback() {
      haFormLaden().then(() => this._aufbauen(true));
    }

    _senden() {
      // Reihen ans Ende, damit die Einstellungen der Karte im YAML oben stehen
      const { reihen, ...rest } = sauber(this._cfg);
      this.dispatchEvent(new CustomEvent("config-changed", { bubbles: true, composed: true, detail: { config: reihen ? { ...rest, reihen } : rest } }));
    }

    _aendern(neu, umbauen) {
      this._cfg = neu;
      this._senden();
      this._aufbauen(umbauen);
    }

    static ablage() {
      try {
        const t = localStorage.getItem("info-kachel-ablage");
        return t ? JSON.parse(t) : null;
      } catch (e) {
        return null;
      }
    }

    _reihenKopie() {
      return this._cfg.reihen.map((r) => ({ ...r, kacheln: [...r.kacheln] }));
    }

    /** Reihen/Kacheln umstellen; fn ändert die Reihen und eine Schattenliste der bisherigen Schlüssel gleich,
     *  damit aufgeklappte Kacheln aufgeklappt bleiben ("neu" = neue Kachel aufklappen). */
    _umstellen(fn) {
      const reihen = this._reihenKopie();
      const schatten = this._cfg.reihen.map((r, ri) => r.kacheln.map((_, i) => `${ri}:${i}`));
      fn(reihen, schatten);
      const offen = new Set();
      schatten.forEach((l, ri) => l.forEach((x, i) => {
        if (x === "neu" || (x && this._offen.has(x))) offen.add(`${ri}:${i}`);
      }));
      this._offen = offen;
      this._aendern({ ...this._cfg, reihen }, true);
    }

    _kachelNach(r1, i1, r2, i2) {
      const R = this._cfg.reihen;
      if (!R[r1] || !R[r2] || i1 < 0 || i1 >= R[r1].kacheln.length) return;
      const max = R[r2].kacheln.length - (r1 === r2 ? 1 : 0);
      const ziel = Math.max(0, Math.min(i2, max));
      if (r1 === r2 && ziel === i1) return;
      this._umstellen((reihen, schatten) => {
        const [k] = reihen[r1].kacheln.splice(i1, 1);
        const [x] = schatten[r1].splice(i1, 1);
        reihen[r2].kacheln.splice(ziel, 0, k);
        schatten[r2].splice(ziel, 0, x);
      });
    }

    /** Pfeile: innerhalb der Reihe, am Rand weiter in die Reihe davor/danach */
    _kachelSchritt(r, i, d) {
      const R = this._cfg.reihen;
      if (d < 0) {
        if (i > 0) this._kachelNach(r, i, r, i - 1);
        else if (r > 0) this._kachelNach(r, i, r - 1, R[r - 1].kacheln.length);
      } else if (i < R[r].kacheln.length - 1) this._kachelNach(r, i, r, i + 1);
      else if (r < R.length - 1) this._kachelNach(r, i, r + 1, 0);
    }

    _aufbauen(erzwingen) {
      const R = this._cfg.reihen;
      const schluessel = JSON.stringify([R.map((r) => r.kacheln.length), R.map((r) => !!r.sortierung && r.sortierung !== "keine"), [...this._offen].sort(),
        !!customElements.get("ha-form"), !!customElements.get("ha-sortable"), JSON.stringify(InfoKachelContainerEditor.ablage())]);
      if (!erzwingen && schluessel === this._struktur && this.shadowRoot.querySelector(".ed")) {
        if (this._kopf) setzeDaten(this._kopf, this._kopfDaten());
        if (this._fwKarte) this._fwKarte.value = this._cfg.hintergrund || "";
        if (this._fwKacheln) this._fwKacheln.value = this._cfg.kachel_hintergrund || "";
        if (this._stilForm) setzeDaten(this._stilForm, { ampel_stil: AMPEL_STILE.includes(this._cfg.ampel_stil) ? this._cfg.ampel_stil : "streifen" });
        this.shadowRoot.querySelectorAll("ha-form[data-reihe]").forEach((f) => {
          const r = R[Number(f.dataset.reihe)];
          if (r) setzeDaten(f, this._reiheDaten(r));
        });
        this.shadowRoot.querySelectorAll("info-kachel-editor").forEach((ed) => {
          const [r, i] = ed.dataset.k.split(":").map(Number);
          const k = R[r] && R[r].kacheln[i];
          if (k && JSON.stringify(sauber(k)) !== JSON.stringify(sauber(ed._cfg))) ed.setConfig(k);
        });
        this._namenAktualisieren();
        return;
      }
      this._struktur = schluessel;
      const wurzel = this.shadowRoot;
      wurzel.innerHTML = `<style>${EDITOR_CSS}</style><div class="ed"></div>`;
      const ed = wurzel.querySelector(".ed");
      if (!customElements.get("ha-form")) {
        ed.innerHTML = `<div class="hinweis">Editor wird geladen …</div>`;
        return;
      }
      this._ziehen = !!customElements.get("ha-sortable");
      const h = (t) => {
        const el = document.createElement("h3");
        el.textContent = t;
        ed.appendChild(el);
      };
      h("Karte");
      this._kopf = formular(this._hass, [
        { type: "grid", name: "", schema: [{ name: "titel", selector: { text: {} } }, { name: "icon", selector: { icon: {} } }] },
        { name: "titel_links", selector: { boolean: {} } },
        { type: "grid", name: "", schema: [
          { name: "spalten", selector: { select: { options: [{ value: "auto", label: "automatisch" }, ...[1, 2, 3, 4, 5, 6].map((n) => ({ value: String(n), label: String(n) }))], mode: "dropdown" } } },
          { name: "min_breite", selector: { number: { min: 80, max: 400, step: 10, mode: "box" } } },
          { name: "min_hoehe", selector: { number: { min: 0, max: 400, step: 4, mode: "box" } } },
        ] },
        { name: "strecken", selector: { boolean: {} } },
      ], this._kopfDaten(), (v) => this._aendern({ ...this._cfg, titel: v.titel, icon: v.icon, titel_links: v.titel_links ? true : undefined,
        spalten: v.spalten && v.spalten !== "auto" ? Number(v.spalten) : undefined,
        min_breite: v.min_breite, min_hoehe: v.min_hoehe, strecken: v.strecken ? true : undefined }), HILFE_KARTE, LABEL_KARTE);
      this._kopf.dataset.form = "karte";
      ed.appendChild(this._kopf);

      h("Farben");
      const c = this._cfg;
      this._fwKarte = farbwahl(this._hass, "Hintergrund der Karte", "Standard (wie das Design)", c.hintergrund,
        (w) => this._aendern({ ...this._cfg, hintergrund: w || undefined }), ALLE_FARBEN);
      this._fwKarte.dataset.fw = "hintergrund";
      ed.appendChild(this._fwKarte);
      this._fwKacheln = farbwahl(this._hass, "Hintergrund der Kacheln (alle)", "Standard (grau)", c.kachel_hintergrund,
        (w) => this._aendern({ ...this._cfg, kachel_hintergrund: w || undefined }), ALLE_FARBEN);
      this._fwKacheln.dataset.fw = "kachel_hintergrund";
      ed.appendChild(this._fwKacheln);
      this._stilForm = formular(this._hass, [{ name: "ampel_stil", selector: { select: { options: STIL_OPT, mode: "dropdown" } } }],
        { ampel_stil: AMPEL_STILE.includes(c.ampel_stil) ? c.ampel_stil : "streifen" },
        (v) => this._aendern({ ...this._cfg, ampel_stil: AMPEL_STILE.includes(v.ampel_stil) && v.ampel_stil !== "streifen" ? v.ampel_stil : undefined }),
        HILFE_KARTE, LABEL_KARTE);
      this._stilForm.dataset.form = "stil";
      ed.appendChild(this._stilForm);
      const hf = document.createElement("div");
      hf.className = "hinweis";
      hf.textContent = "Bei „ganze Kachel (kräftig)“ und eigenen Hintergründen wählt die Karte die Schrift automatisch hell oder dunkel. Einzelne Kacheln können eigene Farben haben.";
      ed.appendChild(hf);

      h(`Reihen (${R.length})`);
      const liste = document.createElement("div");
      liste.className = "liste";
      ed.appendChild(liste);
      R.forEach((r, ri) => liste.appendChild(this._reiheBox(r, ri)));
      const plus = textKnopf("mdi:table-row-plus-after", "Reihe hinzufügen");
      plus.addEventListener("click", () => this._umstellen((reihen, schatten) => {
        reihen.push({ titel: "", kacheln: [] });
        schatten.push([]);
      }));
      ed.appendChild(plus);
      const hn = document.createElement("div");
      hn.className = "hinweis";
      hn.textContent = (this._ziehen ? "Kacheln am Griff ziehen – auch in eine andere Reihe. " : "")
        + "Die Pfeile verschieben eine Kachel innerhalb der Reihe und am Rand weiter in die Reihe davor oder danach. "
        + "In eine andere Karte: ausschneiden (Schere), dort „Einfügen“.";
      ed.appendChild(hn);
      const fuss = document.createElement("div");
      fuss.className = "hinweis";
      fuss.textContent = `Info-Kachel ${IK_VERSION}`;
      ed.appendChild(fuss);
      this._namenAktualisieren();
    }

    _kopfDaten() {
      const c = this._cfg;
      return { titel: c.titel || "", icon: c.icon || "", titel_links: !!c.titel_links, spalten: c.spalten ? String(c.spalten) : "auto",
        min_breite: c.min_breite ?? undefined, min_hoehe: c.min_hoehe ?? undefined, strecken: !!c.strecken };
    }

    _reiheDaten(r) {
      return { titel: r.titel || "", icon: r.icon || "", sortierung: SORTIERUNGEN.some(([w]) => w === r.sortierung) ? r.sortierung : "keine", titel_links: !!r.titel_links };
    }

    _reiheBox(reihe, ri) {
      const R = this._cfg.reihen;
      const box = document.createElement("div");
      box.className = "eintrag reihe-box";
      const leiste = document.createElement("div");
      leiste.className = "leiste";
      leiste.innerHTML = `<span class="nr" data-reihe-nr="${ri}"></span>`;
      const hoch = knopf("mdi:arrow-up", "Reihe nach oben");
      const runter = knopf("mdi:arrow-down", "Reihe nach unten");
      const weg = knopf("mdi:delete-outline", "Reihe löschen", "rot");
      hoch.disabled = ri === 0;
      runter.disabled = ri === R.length - 1;
      hoch.addEventListener("click", () => this._reiheNach(ri, ri - 1));
      runter.addEventListener("click", () => this._reiheNach(ri, ri + 1));
      weg.addEventListener("click", () => this._umstellen((reihen, schatten) => {
        reihen.splice(ri, 1);
        schatten.splice(ri, 1);
      }));
      leiste.append(hoch, runter, weg);
      box.appendChild(leiste);
      const f = formular(this._hass, [
        { type: "grid", name: "", schema: [{ name: "titel", selector: { text: {} } }, { name: "icon", selector: { icon: {} } }] },
        { name: "titel_links", selector: { boolean: {} } },
        { name: "sortierung", selector: { select: { options: SORT_OPT, mode: "dropdown" } } },
      ], this._reiheDaten(reihe), (v) => {
        const reihen = this._reihenKopie();
        const alt = reihen[ri];
        const sortierung = v.sortierung && v.sortierung !== "keine" ? v.sortierung : undefined;
        const { kacheln, ...rest } = alt;
        reihen[ri] = { ...rest, titel: v.titel, icon: v.icon, titel_links: v.titel_links ? true : undefined, sortierung, kacheln };
        this._aendern({ ...this._cfg, reihen }, !!sortierung !== !!(alt.sortierung && alt.sortierung !== "keine"));
      }, {}, LABEL_REIHE);
      f.dataset.reihe = String(ri);
      box.appendChild(f);
      if (reihe.sortierung && reihe.sortierung !== "keine") {
        const hs = document.createElement("div");
        hs.className = "hinweis";
        hs.textContent = "Die Karte sortiert diese Reihe selbst – die Reihenfolge hier gilt nur bei Gleichstand.";
        box.appendChild(hs);
      }

      const kl = document.createElement("div");
      kl.className = "liste kliste";
      if (this._ziehen) {
        const sort = document.createElement("ha-sortable");
        sort.setAttribute("handle-selector", ".griff");
        sort.setAttribute("group", "info-kachel");
        try {
          sort.handleSelector = ".griff";
          sort.group = "info-kachel";
        } catch (e) {
          /* egal */
        }
        sort.addEventListener("item-moved", (e) => {
          e.stopPropagation();
          const { oldIndex, newIndex } = e.detail || {};
          setTimeout(() => this._kachelNach(ri, oldIndex, ri, newIndex), 0);
        });
        sort.addEventListener("item-added", (e) => {
          e.stopPropagation();
          const d = (e.detail && e.detail.data) || {};
          const ziel = e.detail ? e.detail.index : 0;
          if (Number.isInteger(d.r) && Number.isInteger(d.i)) setTimeout(() => this._kachelNach(d.r, d.i, ri, ziel), 0);
        });
        sort.addEventListener("item-removed", (e) => e.stopPropagation());
        sort.appendChild(kl);
        box.appendChild(sort);
      } else box.appendChild(kl);
      reihe.kacheln.forEach((k, i) => kl.appendChild(this._eintrag(k, ri, i)));

      const knoepfe = document.createElement("div");
      knoepfe.className = "knoepfe";
      const plus = textKnopf("mdi:plus", "Kachel hinzufügen");
      plus.addEventListener("click", () => this._umstellen((reihen, schatten) => {
        reihen[ri].kacheln.push({});
        schatten[ri].push("neu");
      }));
      knoepfe.appendChild(plus);
      const abl = InfoKachelContainerEditor.ablage();
      const einf = textKnopf("mdi:content-paste", abl ? `Einfügen: ${abl.titel || abl.entity || "Kachel"}` : "Einfügen (Ablage leer)");
      einf.disabled = !abl;
      einf.addEventListener("click", () => {
        const k = InfoKachelContainerEditor.ablage();
        if (!k) return;
        this._umstellen((reihen, schatten) => {
          reihen[ri].kacheln.push(k);
          schatten[ri].push(null);
        });
      });
      knoepfe.appendChild(einf);
      box.appendChild(knoepfe);
      return box;
    }

    _reiheNach(r1, r2) {
      if (r2 < 0 || r2 >= this._cfg.reihen.length) return;
      this._umstellen((reihen, schatten) => {
        reihen.splice(r2, 0, reihen.splice(r1, 1)[0]);
        schatten.splice(r2, 0, schatten.splice(r1, 1)[0]);
      });
    }

    _name(k) {
      const st = k.entity && this._hass ? this._hass.states[k.entity] : null;
      return { titel: k.titel || (st && st.attributes.friendly_name) || k.entity || "neue Kachel", unter: k.titel ? k.entity || "" : k.attribut || "" };
    }

    _namenAktualisieren() {
      const R = this._cfg.reihen;
      this.shadowRoot.querySelectorAll("[data-reihe-nr]").forEach((el) => {
        const ri = Number(el.dataset.reiheNr);
        const r = R[ri];
        if (r) el.textContent = `Reihe ${ri + 1}${r.titel ? " · " + r.titel : ""}`;
      });
      this.shadowRoot.querySelectorAll(".kachel-kopf").forEach((kk) => {
        const [r, i] = kk.dataset.k.split(":").map(Number);
        const k = R[r] && R[r].kacheln[i];
        if (!k) return;
        const n = this._name(k);
        const nm = kk.querySelector(".name");
        nm.textContent = n.titel;
        if (n.unter) {
          const sm = document.createElement("small");
          sm.textContent = n.unter;
          nm.appendChild(sm);
        }
        const farbe = ampelFarbe(k, this._hass, wertHolen(this._hass, k.entity, k.attribut));
        kk.querySelector(".farbpunkt").style.background = farbe || "var(--divider-color)";
      });
    }

    _eintrag(k, r, i) {
      const R = this._cfg.reihen;
      const schl = `${r}:${i}`;
      const box = document.createElement("div");
      box.className = "eintrag" + (this._offen.has(schl) ? " offen" : "");
      box.sortableData = { r, i };
      const kopf = document.createElement("div");
      kopf.className = "kachel-kopf";
      kopf.dataset.k = schl;
      kopf.innerHTML = `${this._ziehen ? `<span class="griff" title="ziehen zum Verschieben"><ha-icon icon="mdi:drag"></ha-icon></span>` : ""}<span class="farbpunkt"></span><span class="name"></span>`;
      const griff = kopf.querySelector(".griff");
      if (griff) griff.addEventListener("click", (e) => e.stopPropagation());
      const hoch = knopf("mdi:arrow-up", "nach vorn");
      const runter = knopf("mdi:arrow-down", "nach hinten");
      const kopie = knopf("mdi:content-copy", "kopieren (Ablage)");
      const dupl = knopf("mdi:plus-box-multiple-outline", "verdoppeln");
      const aus = knopf("mdi:content-cut", "ausschneiden (zum Einfügen in einer anderen Karte)");
      const weg = knopf("mdi:delete-outline", "löschen", "rot");
      hoch.disabled = r === 0 && i === 0;
      runter.disabled = r === R.length - 1 && i === R[r].kacheln.length - 1;
      const stop = (fn) => (e) => {
        e.stopPropagation();
        fn();
      };
      hoch.addEventListener("click", stop(() => this._kachelSchritt(r, i, -1)));
      runter.addEventListener("click", stop(() => this._kachelSchritt(r, i, 1)));
      kopie.addEventListener("click", stop(() => this._ablegen(r, i, false)));
      aus.addEventListener("click", stop(() => this._ablegen(r, i, true)));
      dupl.addEventListener("click", stop(() => this._umstellen((reihen, schatten) => {
        reihen[r].kacheln.splice(i + 1, 0, JSON.parse(JSON.stringify(reihen[r].kacheln[i])));
        schatten[r].splice(i + 1, 0, null);
      })));
      weg.addEventListener("click", stop(() => this._umstellen((reihen, schatten) => {
        reihen[r].kacheln.splice(i, 1);
        schatten[r].splice(i, 1);
      })));
      const pfeil = document.createElement("span"); // Doppelpfeil rechts wie in allen peBs-Karten; die ganze Zeile klappt auf
      pfeil.className = "pfeil";
      pfeil.innerHTML = `<ha-icon icon="mdi:chevron-double-${this._offen.has(schl) ? "up" : "down"}"></ha-icon>`;
      kopf.append(hoch, runter, kopie, dupl, aus, weg, pfeil);
      kopf.addEventListener("click", () => {
        if (this._offen.has(schl)) this._offen.delete(schl);
        else this._offen.add(schl);
        this._aufbauen(true);
      });
      box.appendChild(kopf);
      if (this._offen.has(schl)) {
        const ed = document.createElement("info-kachel-editor");
        ed.eingebettet = true;
        ed.dataset.k = schl;
        ed.hass = this._hass;
        ed.setConfig(k);
        ed.addEventListener("kachel-geaendert", (e) => {
          e.stopPropagation();
          const reihen = this._reihenKopie();
          reihen[r].kacheln[i] = e.detail.config;
          this._cfg = { ...this._cfg, reihen };
          this._senden();
          this._namenAktualisieren();
        });
        box.appendChild(ed);
      }
      return box;
    }

    _ablegen(r, i, ausschneiden) {
      try {
        localStorage.setItem("info-kachel-ablage", JSON.stringify(this._cfg.reihen[r].kacheln[i]));
      } catch (e) {
        /* egal */
      }
      if (ausschneiden) {
        this._umstellen((reihen, schatten) => {
          reihen[r].kacheln.splice(i, 1);
          schatten[r].splice(i, 1);
        });
      } else this._aufbauen(true);
    }
  }

  if (!customElements.get("info-kachel-editor")) customElements.define("info-kachel-editor", InfoKachelEditor);
  if (!customElements.get("info-kachel-container-editor")) customElements.define("info-kachel-container-editor", InfoKachelContainerEditor);

  window.customCards = window.customCards || [];
  if (!window.customCards.some((c) => c.type === "info-kachel")) {
    window.customCards.push(
      { type: "info-kachel", name: "peBs Info-Kachel", description: "Eine Kachel: Titel, großer Hauptwert, Zeilen mit weiteren Werten, Ampelfarbe – alles im Editor einstellbar.", preview: true },
      { type: "info-kachel-container", name: "peBs Info-Kachel-Container", description: "Eine oder mehrere Reihen mit Überschrift und beliebig vielen Info-Kacheln.", preview: true },
    );
  }
  console.info(`%c INFO-KACHEL %c ${IK_VERSION} `, "background:#2a78d6;color:#fff;border-radius:3px 0 0 3px", "background:#ddd;color:#000;border-radius:0 3px 3px 0");
}
