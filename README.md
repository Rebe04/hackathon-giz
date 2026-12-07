# Aptitud Productiva: San Martín de los Llanos

**A tool that helps ordinary people find out whether their land is a good fit for a productive project.**
It crosses the municipality's real cadastre data with Colombia's official land suitability maps, and explains the result in plain language.

Built in **2 days** for a GIZ hackathon, for San Martín de los Llanos, Meta (DANE `50689`).

---

## The problem

Someone with a plot of land who wants to start a project (cacao, plantain or pig farming) usually doesn't know if their land is suitable, or if that use conflicts with the official zoning. The data exists, but it's spread across cadastre files and open data portals that are hard to read without technical knowledge.

## What it does

- **Choose an activity:** cacao, plantain or pig farming. Coffee was left out on purpose, because San Martín is warm lowland (about 400 m) and coffee needs altitude.
- **Suitability map:** an interactive map of the municipality's rural areas (veredas), colored by suitability (high, medium, low, not suitable, or legally excluded), with a table of hectares and percentages.
- **Search by property:** find a property by its cadastre code or pick its vereda. You get its cadastre data and the suitability of the area around it.
- **AI report:** a local LLM (Ollama) writes a diagnosis with the land's vocation, possible use conflicts and recommendations, in plain language.
- **PDF export:** the map and the report, ready to share or print.

## Honest about the data

The anonymized cadastre file has **no coordinates for each property**, so the app never invents a point location. The analysis works on two levels:

1. **Municipality:** full suitability map plus a table of values.
2. **Vereda:** the spatial intersection of suitability × vereda boundary gives the real % of suitable land per vereda.

Each property is shown with its cadastre data and the context of its vereda. This matches how the official SIPRA platform treats it.

## Data sources

- **Cadastre:** the municipality's anonymized multipurpose cadastre (about 20,000 properties), loaded into PostgreSQL. Urban and rural properties are classified by the zone digits of the cadastre code. Vereda names are normalized against DANE names with fuzzy matching.
- **Land suitability (UPRA):** open datasets from [datos.gov.co](https://www.datos.gov.co) for cacao, pig farming and plantain. Plantain only covers the whole department, so it's clipped to the municipality boundary.
- **Vereda boundaries:** DANE 2024 shapefile.

A Node.js geo pipeline (`scripts/geo`, using Turf) extracts the veredas and builds the GeoJSON layers and per-vereda summaries that the app serves.

## Stack

- **Backend:** Laravel 13, PHP 8.3, PostgreSQL
- **Frontend:** Inertia.js, React 18, Tailwind CSS, Leaflet (react-leaflet)
- **Geo:** Node.js + Turf for the spatial processing, GeoJSON
- **AI:** Ollama, running locally
- **Export:** jsPDF + html2canvas

## How it was built

A two-day build with Claude Code. Each feature started with a short design spec and a plan ([`docs/superpowers`](docs/superpowers)), and was then built in small commits: data pipeline, then API endpoints, then map, then search, then AI report, then PDF.

## Running it locally

Requirements: PHP 8.3+, Composer, Node.js, PostgreSQL and [Ollama](https://ollama.com).

```bash
git clone https://github.com/Rebe04/hackathon-giz.git
cd hackathon-giz
composer install
npm install
cp .env.example .env
php artisan key:generate
php artisan migrate
npm run dev
php artisan serve
```

The cadastre CSV isn't included in the repo. To load properties, place it at `storage/app/private/` and run the `PrediosCsvSeeder`.

---

Built by [Raúl Esteban Benítez](https://www.linkedin.com/in/estebanbenitez) · Full stack developer from Colombia.
