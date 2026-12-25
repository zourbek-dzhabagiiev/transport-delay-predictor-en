---
version: alpha
name: "Transit · Dispatch"
description: "The \"Enamel\" dispatcher panel for forecasting transit delays."
colors:
  primary: "#0A3D91"
  background: "#EEF2F8"
  surface: "#FFFFFF"
  ink: "#0C1A33"
  sidebar: "#0A2F6B"
  highlight: "#FFCC00"
typography:
  heading:
    fontFamily: "Oswald, Arial Narrow, sans-serif"
  sans:
    fontFamily: "Source Sans 3, system-ui, sans-serif"
  mono:
    fontFamily: "Overpass Mono, ui-monospace, monospace"
rounded:
  sm: "4px"
  lg: "6px"
spacing:
  control: "40px"
  panel: "16px"
  section: "24px"
components:
  button: {}
  card: {}
---

## Overview

"Enamel" looks like a city transit departure board: a navy frame, a white work surface and short labels. A dispatcher at a desktop computer finds a vehicle on the map or in the list and checks the forecast for a stop. The interface is in English; stop names come from the synthetic dataset. The main landmark is the vehicle marker with its heading and label. Everything else supports the map, with no decorative panels and no animation around the figures.

Tokens come from [tokens.css](src/styles/tokens.css); [base.css](src/styles/base.css), [components.css](src/styles/components.css) and [screens.css](src/styles/screens.css) use its variables.

## Colors

Blue means action and navigation, yellow marks the active link and focus on the dark background. The numeric forecast on the card is set in the main text color; the RiskBadge next to it shows the level by color, shape and word.

## Typography

Oswald for headings and large figures, Source Sans 3 for labels, stop names and actions, Overpass Mono for identifiers and recording time. The fonts are bundled locally.

## Layout

On a wide screen the map and the list or card are visible together. On a narrow screen the panels stack and the playback controls wrap to a new line. Scrollbars use the surface and text colors, and system colors in high contrast mode.

## Elevation & Depth

A thin border separates the panels; a light backing and outline separate the marker from the map. The confirmation dialog in the demo sits above the work surface.

## Shapes

Panels and buttons have 4 to 6 px corners, the vehicle marker has a round outline. The outline marks the vehicle's position.

## Components

`Button` sets the size and states of a control, `RiskBadge` the shape and name of a level, `KpiCard` the labels and figures. When the snapshot changes, markers update their position and the camera keeps the chosen zoom and area.

## Do's and Don'ts

- Write "Recording time" for a history snapshot; label the planned arrival time separately.
- Show a missing forecast and a missing probability with explicit text. A zero forecast is a known value.
- Do not use color without a label or shape. Do not reset the map during playback.
