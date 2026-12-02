# Kargolane TMS

A complete, self-contained transport management system for a fleet of ~1,000
vehicles, running entirely in the browser.
Live app: **https://kargolane.github.io/**

No server, no account, no install: open the link and the system seeds itself
with clearly-labelled fictional sample data (1,000 vehicles, 940 drivers,
3,000+ orders, 1,500 trips across 8 depots) and is ready to use.

## What it does

- **Fleet** — 1,000 vehicles across city vans, rigid trucks, articulated
  trucks and trailers, with capacities, odometers, service intervals,
  inspection and insurance validity.
- **Drivers** — licence categories (B/C/CE) with validity dates, depot
  assignment, weekly driving-time totals.
- **Orders** — booking with automatic tariff quoting from rate cards, cargo,
  weight/pallet/volume capture, promised dates.
- **Dispatch** — plan trips per lane with vehicle capacity checks, driver
  licence checks and driving-time limits; depart, arrive, close workflow.
- **Live tracking** — fleet map over OpenStreetMap with per-vehicle status,
  trip progress and route lines. Positions are simulated telemetry, clearly
  labelled as such.
- **Proof of delivery** — receiver name, note and drawn signature capture,
  printable delivery notes (DDT) and trip manifests.
- **Costing** — fuel, toll and driver cost per trip; margin per order, lane
  and category; rate cards per lane.
- **Compliance** — licence/inspection/service alerts and driving-time
  monitoring against sample EU-style reference rules.
- **Maintenance & fuel** — work orders, workshop history, fuel logs,
  consumption and CO2e estimates.
- **Reports** — on-time delivery, utilisation, revenue and margin by week,
  lane and customer, cost per km.

## Honest scope notes

- Data lives in your browser (IndexedDB) on the device where you use it. A
  multi-user deployment with accounts needs a server backend.
- Map positions are a deterministic simulation for demonstration, not live
  GPS. Real tracking needs vehicle devices or a driver app.
- Driving-time checks use simplified reference values and are not legal
  advice.
- All seed data is fictional sample data and can be regenerated from Settings.

## Running locally

Any static file server works (`npx serve .` or `python3 -m http.server`).

## Tech

Vanilla JavaScript (ES modules), hand-written CSS, IndexedDB, Leaflet
(BSD 2-Clause) with OpenStreetMap tiles. No build step, no tracking.

## License

Copyright (c) 2026 Kargolane. All Rights Reserved. See LICENSE.
