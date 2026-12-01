# WEBGLRayCastingAudio

A small Three.js underwater demo. Control the shark with the movement keys and explore a world decorated with randomly scattered seaweed and coral. The shark uses its swim animation while moving.

## Run

Serve the project from its root directory over HTTP (ES modules and model/audio assets do not work reliably from a `file://` URL):

```sh
python3 -m http.server 8000
```

Open [http://localhost:8000](http://localhost:8000) in a browser. Three.js is loaded from jsDelivr, so the browser needs network access to that CDN.

## Controls

- `W`, `A`, `S`, `D` or the arrow keys: move the shark

## Project Files

- `index.html`: page and Three.js import map
- `js/main.js`: scene, controls, shark movement, and scenery
- `models/Shark.glb`: controllable shark model and swim animation
- `models/seaweed.glb` and `models/coral.glb`: scenery scattered across the ground
- `textures/`: ground surface textures