# willa's world

A flat-design 3D web scene of a little planet: ride a white Vespa along a road
through the places of Willa's life so far — Kuningan, Tokyo, Numazu, Bandung,
Aichi and Yokohama. Built with [Three.js](https://threejs.org/) and
[Vite](https://vitejs.dev/) (vanilla JavaScript, no framework).

**Play it:** https://lfcyk.github.io/little-planet-walk/ (works on phones too)

## Run it

```bash
npm install
npm run dev
```

Then open the printed local URL (usually http://localhost:5173).

To build a production bundle:

```bash
npm run build      # outputs to dist/
npm run preview    # serve the production build locally
```

## Controls

| Input              | Action                     |
| ------------------ | -------------------------- |
| `W` / `↑`          | Ride forward               |
| `S` / `↓`          | Ride backward              |
| `A` / `←`          | Turn left                  |
| `D` / `→`          | Turn right                 |
| `F`                | Free roam / get on or off the Vespa |
| `R`                | Back to autopilot          |
| Drag               | Look around                |
| `Scroll` / pinch   | Zoom in / out              |
| Touch: lower-left  | Joystick (appears under your thumb) |

Speed and turning ease in and out, and a gentle steer assist nudges you around
trees, houses and other obstacles just ahead (it never fights a turn you're
making yourself).

## How it works

- **Ride-on-sphere gravity**: the rider's position is always re-projected onto the
  planet sphere (`position.setLength(radius)`), and its "up" vector always points
  away from the planet center, so the bike stays glued to the surface.
- **Flat-design look**: every mesh uses `MeshToonMaterial` with a 4-step grayscale
  `gradientMap` for a cel-shaded, flat-color look, plus a fresnel atmosphere rim
  glow, low-poly trees/rocks/flowers, drifting clouds, a flat sun disc, and moons.
- **Rider**: a simple human on a white bicycle, with spinning wheels and a
  two-bone-IK pedaling animation. A crisp flat ellipse acts as the shadow.
- **Third-person camera**: follows behind and above the rider; scrolling to zoom
  out rises the camera away from the planet and looks forward along the surface,
  so you can see objects ahead of the bicycle.

## Project layout

```
index.html          page shell + HUD
src/main.js         scene setup + game loop
src/planet.js       planet, decorations, sky, lights
src/character.js    human-on-a-bike + pedaling animation
src/camera.js       fixed follow camera
src/input.js        keyboard input
src/toon.js         cel-shading gradient map + material factory
```
