# TBO Nexus

Multi-supplier hotel inventory resolution, offer comparison, and agent copilot built by **Team Roam and Techs** for TBO VoyageHack.

Travel agencies pull hotel inventory from multiple wholesalers at once (Hotelbeds, WebBeds, DidaTravel). Because every supplier formats names, street addresses, room codes, and meal plans differently, agents end up staring at duplicate listings—or worse, booking the wrong property because two different buildings share a similar name.

TBO Nexus separates **property identity** from **commercial offers**:

1. Raw supplier feeds are normalized and geo-blocked within a configurable Haversine radius.
2. A hybrid matcher scores name tokens, Jaro-Winkler similarity, addresses, coordinates, and property attributes, with hard contradiction guards so lookalike buildings do not merge silently.
3. High-confidence matches consolidate under one canonical property ID while keeping every supplier's room types, meal plans, taxes, and cancellation policies side by side.
4. Uncertain pairs go to an Admin Review queue whose approve/reject decisions feed back as persistent override rules.
5. An integrated Travel Agent Copilot uses the unified inventory to build budget-checked multi-product trips (hotel + flight + transfer + activities) and handle post-booking vouchers, cancellations, and disruption rebooking with explicit confirmation prompts.

![System Architecture](docs/architecture.png)

## Why this architecture

In B2A travel distribution, two mistakes cost real money:

- **Silent false merges**: Merging *Grand Plaza Hotel* in Deira with *Grand Plaza Movenpick Media City* 24 km away, or linking a main hotel tower to its serviced apartments wing across the street when cancellation and room specs differ. Our engine runs geo-blocking first, penalizes unshared district tokens, and caps confidence into Admin Review whenever property types, postal codes, or reception phones disagree.
- **Stale rate booking**: Showing a cheap wholesale rate that changed five minutes ago. Clicking **Select** runs a live supplier revalidation check before booking confirmation and offers an automatic fallback to another supplier on the same canonical hotel if an allotment sells out.
- **LLM cost and latency**: Any semantic tie-breaking happens during batch/feed ingestion for borderline pairs only—never on live agent searches, which read precomputed canonical groups.

![Travel Agent Portal](docs/dashboard-preview.png)

## Project layout

```text
TBO-Nexus/
├── client/                 React + TypeScript Travel Agent, Admin Review, and Copilot UI
├── server/
│   ├── src/ingestion/      Normalization, room/meal code mapping, RFC-4180 CSV parser
│   ├── src/matching/       Spatial grid index, Haversine blocking, hybrid scoring, LLM fallback
│   ├── src/store/          Canonical inventory store, override rules, revalidation, bookings
│   ├── src/copilot/        Intent parsing, itinerary assembly, post-booking workflows
│   └── tests/              Vitest unit and integration suite
├── shared/types.ts         Shared API and domain contracts
├── data/fixtures/          Sample Hotelbeds, WebBeds, DidaTravel JSON feeds and dirty CSV
├── data/travel/            Flights, transfers, sightseeing add-ons, and seed booking
└── db/schema.sql           PostgreSQL + PostGIS schema for production deployment
```

Note on local runtime: the codebase ships with a self-contained TypeScript + Express + Vite setup so judges and reviewers can clone and run everything with zero database or Python environment setup. `db/schema.sql` provides the equivalent PostgreSQL + PostGIS (`GEOGRAPHY(Point, 4326)`, `pg_trgm`) table definitions for production rollout.

## Running locally

Requires **Node.js 20+**.

```bash
npm install
npm run dev
```

- Frontend portal: `http://localhost:5173`
- API server: `http://localhost:4000`

To run the production build as a single server:

```bash
npm run build
npm start
```

Optional environment variables (see `.env.example`):
- `OPENAI_API_KEY` — enables live LLM tie-breaking on ambiguous property pairs during ingestion. Without a key, the engine falls back to deterministic heuristic rules so everything still works offline.
- `GEO_RADIUS_METERS` — candidate blocking radius (default `500`).

## Verification

```bash
npm run typecheck
npm test
```

The test suite (`server/tests/matching.test.ts` and `server/tests/api.test.ts`) checks abbreviation/phone normalization, geo-blocked lookalikes, contradiction routing to Admin Review, pre-booking price drift and sold-out supplier fallback, CSV feed ingestion, admin override feedback loops, and Copilot itinerary/disruption confirmations.

## Team Roam and Techs

- Pranaya Shree S
- Madhu Mitha S
- RP Madumika
- Deepika Senthilnathan
- Shweta Mary John
