# Ru-Fitness (Handy)

Trainings-Timer als Web-App fürs Handy. Läuft komplett im Browser, ohne Konto und ohne Server.
Alle Daten bleiben auf dem jeweiligen Handy.

**App öffnen:** https://finnru007.github.io/Ru-Fitness-Handy/

## Installieren (iPhone)
1. Link in **Safari** öffnen.
2. Unten auf **Teilen** tippen → **„Zum Home-Bildschirm“**.
3. Ab jetzt über das Symbol starten. Funktioniert auch offline.

## Funktionen
- **Übungen**: Wiederholungen oder Zeit, Sätze, Pause, Notiz.
- **Trainings**: Übungen in Reihenfolge, Aufwärmzeit, geschätzte Dauer.
- **Geführter Ablauf**: Countdown-Ring, Pieptöne (3-2-1, Start, Pause), keine Sprachausgabe, geschaffte Wiederholungen mit +/− eintragen, Pause verlängern/überspringen.
- **Ton-Modi**:
  - *Über Musik legen* (Standard): Musik läuft weiter, Töne kommen drüber, Bildschirm bleibt an.
  - *Immer laut*: klingt auch im Lautlos-Modus.
  - *Auch bei gesperrtem Bildschirm*: Pausen laufen als Tonspur weiter.
- **Verlauf**: Einheiten, 12-Wochen-Übersicht, Fortschritt je Übung.
- **Teilen**: Trainings als Link an Freunde schicken, die es mit einem Tipp übernehmen.
- **Erinnerung**: Kalendertermin (iPhone- oder Google-Kalender) mit Link, der das Training startet.
- **Backup**: Daten als Datei sichern und wieder laden.

## Technik
Reines HTML/CSS/JavaScript (ES-Module), kein Build-Schritt. Daten im `localStorage`, Offline per Service Worker (`sw.js`).
Bei einer neuen Version `CACHE` in `sw.js` hochzählen.
