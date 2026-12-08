# Zuoz · Dorfkern

Ein Third-Person-Spaziergang durch den Dorfkern von Zuoz im Engadin, im Browser und auf dem Handy.

**Spielen:** https://moritzjenny.github.io/zuoz/

## Was echt ist
- **Häuser:** Jedes Gebäude steht in seiner echten Form (swissBUILDINGS3D 2.0: Grundriss, Wände, Dachflächen, Höhe, Kirchturm mit Spitze). Die Dachfarben stammen aus dem Luftbild, das Alter der Häuser aus den alten Landeskarten. Gebacken wurde alles mit den Tools aus dem Projekt *Eden* (`tools/`).
- **Gelände und Boden:** swissALTI3D, darüber SWISSIMAGE-Luftbilder bis 10 cm, die beim Laufen nachgeladen werden.
- **Wahrzeichen:** San Luzi mit Turmuhr (zeigt die echte Zeit), Plantaturm, Chesa Planta, Crusch Alva mit Wappen, Bärenbrunnen auf der Plaz, San Bastiaun, Santa Chatrigna, Lyceum Alpinum.

## Was dazu gebaut ist
- **Fassaden** (`town.js`): echte Öffnungen in den Wänden, die tiefen Trichterfenster der alten Engadinerhäuser, Rundbogentore, Fensterrahmen und Sprossen, Läden, Geranienkisten, Sgraffito (Fensterumrahmungen, Eckquader, Fries, Sonnenuhren), Dachvorsprünge mit Untersicht, Kamine. In der Nähe volle Details, weiter weg einfache Fassaden.
- **Boden** (`paving.js`): Bogenpflaster als PBR-Material (Farbe, Normal, Roughness, AO) auf der Plaz und in den Gassen.
- **Figur** (`hero.js`): normal gekleidet, aus Querschnitten modelliert, mit Animationen für Gehen, Rennen, Springen, Sitzen, Trinken, Winken und Klopfen.
- **Ton** (`audio.js`): Der Ton ist synthetisiert und räumlich platziert: plätschernder Brunnen, Glocken von San Luzi (schlagen die Viertelstunden der echten Zeit, auf Wunsch ganzes Geläut), Vögel, Wind, entfernte Kuhglocken, Schritte, Anklopfen.

## Steuerung
- **Handy:** links Daumen ziehen = gehen (weit = rennen), rechts wischen = schauen, zwei Finger = Zoom, ⤒ = springen, runde Taste = Aktion.
- **Desktop:** WASD gehen, Shift rennen, Leertaste springen, Maus ziehen schauen, Mausrad Zoom, E Aktion, Q winken, M Ton.

## Foto-Vergleich
Mit `?vergleich` öffnet sich ein Panel: Foto laden, halbtransparent überblenden, Bildwinkel und Augenhöhe einstellen, Screenshot speichern. So lassen sich Modell und Wirklichkeit Standort für Standort abgleichen. Die Koordinaten (x Osten, z Süden in Metern ab 46.6025 N, 9.9597 E) werden angezeigt.

Geodaten © swisstopo.
