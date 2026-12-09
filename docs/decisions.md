# Design decisions

| Decision                                        | Why                                                                                                        |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Mobile-only; phone frame on desktop             | The product is used on a bike. Desktop visitors (graders) still see the real mobile UI.                    |
| Light UI, high-contrast blue accent (logo blue) | Readable in sunlight and at night; matches the logo; the route line stands out on the map.                 |
| 52px minimum touch targets                      | Riders may wear gloves and tap while moving.                                                               |
| MapLibre + PMTiles map, OneMap/ORS routing      | Free, works offline-ish from one tile file; OneMap knows Singapore park connectors, ORS adds alternatives. |
| Panel under the map instead of a floating sheet | Matches the sketches; the map and the choices never overlap.                                               |
