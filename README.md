# Info-Kachel

Frei einstellbare Kacheln für Home-Assistant-Dashboards – alles im visuellen Editor: ein großer Wert
(Zustand oder Attribut einer beliebigen Entität), kleine Zeilen mit weiteren Werten darunter und ein
farbiger Rand links als Ampel. Dazu ein Container, der beliebig viele Kacheln in Reihen mit
Überschriften anordnet.

*English: Freely configurable info tiles (big value, extra lines, traffic-light border) plus a container
card with titled rows – everything in the visual editor. German user interface.*

## Karten

| Karte | Inhalt |
|---|---|
| `custom:info-kachel` | eine Kachel als eigene Karte |
| `custom:info-kachel-container` | eine oder mehrere Reihen, jede mit Überschrift und beliebig vielen Kacheln |

## Installation

1. **Einstellungen → Marketplace → Über Link hinzufügen** und `https://github.com/bryce2071/peBs-info-kachel`
   eintragen (Typ *Dashboard*), dann **peBs Info-Kachel** herunterladen. Die Ressource trägt der Marketplace
   selbst ein.
2. Browser bzw. App einmal neu laden. Danach stehen „peBs Info-Kachel“ und „peBs Info-Kachel-Container“ in der
   Kartenauswahl.

## Kachel

- **Kopfzeile:** Icon und Titel (leer = Icon und Name der Entität).
- **Hauptwert:** Entität mit Suche, dazu Zustand oder Attribut – die Auswahl zeigt alle Attribute mit
  Vorschau, auch verschachtelte wie `forecast.0.temperature`; eigene Pfade lassen sich eintippen.
- **Format:** automatisch, Zahl, Text, Datum (heute, morgen, Mo 21.12.), Datum und Uhrzeit, Uhrzeit,
  relativ („in 3 T 4 h“, „vor 5 min“), Tage bis dahin. Einheit und Nachkommastellen (leer = wie die
  Entität). Schrift **automatisch** (so groß wie möglich, ohne abzuschneiden) oder **fest** in px.
- **Zeilen:** beliebig viele, je Zeile eine Beschriftung und ein Zustand oder Attribut dieser oder einer
  anderen Entität – mit eigenem Format oder als fester Text.
- **Ampel:** nach Grenzen (Grundfarbe plus „ab Wert → Farbe“; bei Datum und Uhrzeit zählen
  die Tage bis dahin, 0,5 = 12 Stunden) oder nach Zustand (Rohwert oder angezeigter Text, „sonst“).
  Grundlage ist der Hauptwert, ein Attribut oder eine andere Entität. **Darstellung:** Streifen links,
  ganze Kachel kräftig (die Schrift wird automatisch hell oder dunkel) oder ganze Kachel leicht getönt.
- **Hintergrund** der Kachel frei wählbar (Schrift passt sich an).
- **Farbwähler:** Standardfarben (Grün, Orange, Rot, Blau, Lila, Grau, Gelb, Weiß, Schwarz, durchsichtig),
  eigene Farben mit dem Farbwähler des Systems oder als Code (`#hex`, `rgb()`, `var(--…)`). Eigene Farben
  werden gespeichert – in den Benutzerdaten von Home Assistant, also auf allen Geräten desselben
  Benutzers – und stehen in jedem Farbfeld zur Auswahl; mit dem Stift wieder löschen.
- **Antippen:** Details der Entität (Standard), eine Seite oder Adresse öffnen oder nichts.
- In Abschnitts-Ansichten: Standardbreite 4 von 12 Spalten, Höhe automatisch.

## Container

- Optional Kartentitel und Icon; Reihen mit Überschrift (und Icon) und beliebig vielen Kacheln – mit
  demselben Kachel-Editor wie oben, zusätzlich „Breite in der Reihe“ (1–4 Spalten).
- **Titel links:** Kartentitel bzw. Überschrift einer Reihe wahlweise als erstes Feld links in der
  Kachelreihe statt in einer eigenen Zeile darüber (spart eine Zeile, bleibt im Raster bündig).
- **Sortierung je Reihe:** keine (wie im Editor), nach Wert auf- oder absteigend (z. B. nächster Termin
  zuerst; Datum, Zahlen, Text – ohne Wert ans Ende), nach Ampel-Wert oder nach Titel. Die Karte sortiert
  bei jeder Änderung neu; bei Gleichstand gilt die Reihenfolge im Editor.
- **Farben:** Hintergrund der Karte, Hintergrund aller Kacheln und Ampel-Darstellung für alle Kacheln;
  jede Kachel kann abweichen.
- **Raster:** Spalten automatisch (Mindestbreite je Kachel, Standard 140 px, über alle Reihen gleich breit
  und bündig) oder fest 1–6; „Kacheln strecken“ füllt eine Reihe mit wenigen Kacheln; Mindesthöhe.
- **Editor:** Reihen hinzufügen, umsortieren, löschen; Kacheln aufklappen und bearbeiten; mit den Pfeilen
  innerhalb der Reihe und am Rand in die Reihe davor oder danach verschieben, oder am Griff ziehen;
  kopieren, verdoppeln, ausschneiden, löschen und in jeder Reihe einfügen. Die Ablage gilt im ganzen
  Browser, also auch zwischen Karten und Dashboards.

## Beispiel

```yaml
type: custom:info-kachel-container
titel: Abfall
icon: mdi:delete-variant
titel_links: true
ampel_stil: voll
reihen:
  - sortierung: wert_auf
    kacheln:
      - entity: sensor.abfall_papier
        titel: Papier
        format: datum
        ampel:
          modus: grenzen
          attribut: tage
          grund: rot
          grenzen:
            - ab: 2
              farbe: "#388e3c"
      - entity: sensor.abfall_biotonne
        titel: Biotonne
        format: datum
        ampel:
          modus: grenzen
          attribut: tage
          grund: rot
          grenzen:
            - ab: 2
              farbe: "#8b5a2b"
```

```yaml
type: custom:info-kachel-container
reihen:
  - titel: Klima
    kacheln:
      - entity: sensor.wohnzimmer_temperatur
        titel: Wohnzimmer
        nachkommastellen: 1
        zeilen:
          - label: Luftfeuchte
            entity: sensor.wohnzimmer_luftfeuchte
        ampel:
          modus: grenzen
          grund: blau
          grenzen:
            - ab: 19
              farbe: gruen
            - ab: 25
              farbe: orange
      - entity: sun.sun
        attribut: next_rising
        titel: Sonnenaufgang
        format: zeit
```

## YAML-Felder

- **Kachel:** `titel`, `icon`, `entity`, `attribut`, `format` (`auto`, `zahl`, `text`, `datum`,
  `datum_zeit`, `zeit`, `relativ`, `tage`), `einheit`, `nachkommastellen`, `schrift` (px), `zeilen`
  (`label`, `entity`, `attribut`, `format`, `einheit`, `nachkommastellen`, `text`), `ampel` (`modus`:
  `grenzen` oder `zustaende`, `entity`, `attribut`, `grund`, `grenzen` mit `ab` und `farbe`, `zustaende`
  mit `wert` und `farbe`, `sonst`, `stil`: `streifen`, `voll` oder `leicht`), `hintergrund`, `aktion`
  (`mehr`, `seite`, `keine`), `pfad`, `breite` (nur im Container).
- **Container:** `titel`, `icon`, `titel_links`, `hintergrund`, `kachel_hintergrund`, `ampel_stil`
  (`streifen`, `voll`, `leicht`), `spalten`, `min_breite`, `min_hoehe`, `strecken`, `reihen` (`titel`,
  `icon`, `titel_links`, `sortierung`: `keine`, `wert_auf`, `wert_ab`, `ampel_auf`, `ampel_ab`, `titel`;
  `kacheln`). Kurzform: `kacheln:` direkt ohne `reihen:` ergibt eine Reihe.
- **Farben:** `gruen`, `orange`, `rot`, `blau`, `lila`, `grau`, `gelb`, `weiss`, `schwarz`, `durchsichtig`
  (Groß-/Kleinschreibung egal, auch „Grün“) oder eigene: `#hex`, `rgb()`, `hsl()`, `var(--…)`.

## ✕ zum Leeren

Im Karten-Editor zeigt das Feld „Farbe als Code“ rechts ein ✕, sobald etwas drinsteht und du darin schreibst
(am Rechner auch beim Darüberfahren). Ein Tipp darauf leert das Feld, Strg+Z holt den Text gleich danach zurück.

## Markieren und kopieren

Texte und Zahlen lassen sich markieren – am Handy lange antippen, am Rechner mit der Maus ziehen oder doppelt klicken – und dann wie gewohnt kopieren. Home Assistant sperrt das im Dashboard sonst. Solange etwas markiert ist, aktualisiert sich die Karte nicht, damit die Markierung bleibt; danach holt sie es nach. Antippen löst wie bisher die Aktion der Kachel aus – nur nicht am Ende einer Markierung.

## Hinweise

- Eine Datei ohne fremde Bibliotheken; der Editor nutzt die Bausteine von Home Assistant.
- Die Karten zeichnen nur neu, wenn sich eine beteiligte Entität ändert, und einmal pro Minute (für
  relative Zeiten).
- Wer die Datei vorher von Hand eingebunden hatte (`/local/info-kachel.js`), entfernt diese Ressource
  (**Einstellungen → Dashboards → ⋮ → Ressourcen**), sonst lädt der Browser die ältere Fassung.

## Lizenz

MIT

## Haftungsausschluss

Privates Hobbyprojekt – kostenlos und ohne Gewähr. Die Nutzung erfolgt auf eigene Gefahr; prüfe Ergebnisse und
Einstellungen selbst, bevor du dich darauf verlässt.

*Private hobby project, provided free of charge and without any warranty – use at your own risk.*
