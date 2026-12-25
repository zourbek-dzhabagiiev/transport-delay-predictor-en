# Plan: a Toronto basemap (PMTiles)

**Status: not implemented.** For now `MapView.tsx` uses the OpenStreetMap demo tiles (for development only; the OSM policy forbids
heavy use). Below is the plan for replacing them with our own vector basemap. This is a task for a frontend developer.

## The idea
OpenStreetMap vector tiles in PMTiles format (Protomaps): one file served as a static asset, with no third-party services or keys.
The style is colored to match the "Enamel" palette (`src/styles/tokens.css`): a muted light background, so that risk markers stay readable.

## Steps
1. **Cut out Toronto** with the `pmtiles` tool (`brew install pmtiles`) from the daily build at https://build.protomaps.com:
   `pmtiles extract <build url>.pmtiles public/tiles/toronto.pmtiles --bbox=-79.65,43.58,-79.10,43.86 --maxzoom=14`.
   The synthetic fleet moves between 43.67 and 43.74° N and between 79.34 and 79.46° W, so the rectangle covers it.
2. **Wire it into `src/features/map/MapView.tsx`**: the `pmtiles` package, `maplibregl.addProtocol('pmtiles', new Protocol().tile)`,
   a source with `type: 'vector', url: 'pmtiles:///tiles/toronto.pmtiles'`. Take the layers (roads, water, parks, labels) from `@protomaps/basemaps`
   and recolor them with colors from `tokens.css`. The component props stay the same. Keep a fallback: if the file is missing, the demo basemap is used.
3. **Street labels**: MapLibre needs font files (glyphs). Download them into `public/fonts/` (from https://github.com/protomaps/basemaps-assets)
   and set `glyphs: '/fonts/{fontstack}/{range}.pbf'`. Take English names from `name:en`.
4. **CSP** (`index.html`): remove `https://tile.openstreetmap.org` from `img-src` and `connect-src`, leaving only `'self'`.
   Vehicle coordinates then never leave the server. Put `Referrer-Policy` back to `no-referrer` (only OSM needed the Referer).
5. **Do not commit the file** (too large for git): add `public/tiles/` to `.gitignore`, an `npm run tiles` command to `package.json`
   (a download script), and a description to the README.
6. **Keep the attribution** "© OpenStreetMap contributors" (ODbL license) in the corner of the map.

## Alternatives
A hosted map service (MapTiler, Mapbox and others) can replace the basemap too. It needs an API key, and terms and prices depend on the provider.
Only `MapView.tsx` changes. The map then depends on an external service and stops working when the connection drops,
so PMTiles is the more reliable choice for a dispatcher screen.
