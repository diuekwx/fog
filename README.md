# Fog of War Lab

The default **Captured Rift** view shows the snowy Summoner’s Rift from a paused replay, including all three lanes, the river, both jungles and both bases. Each team has its own camera. The **3D simulation** view provides terrain collision and vision rules.

The map combines 275 views from the recording into a 7,200 × 7,003 image. It masks the spectator controls and preserves transparency at the outer edge. Elevated scenery can show perspective seams. Team fog starts enabled. The two views use the shared vision and pathfinding rules, with approximated wall and brush boundaries registered to the recording. Each side receives sight from its champion, eleven turrets and any placed wards. Choose a ward in Click action and click in a team’s view to place it.

The source frame indices and projections are in captures/replay-map/alignment.json. To rebuild the image from the original recording, install FFmpeg, NumPy, SciPy and OpenCV, then run python scripts/render-replay-map.py 'recording.mp4' with the recording’s path. The app reads src/assets/captured-rift.webp and the matching dimensions and spawn positions in src/data/captured-map.json.

## Run

Requires Node.js 20.19+ (Node 22 recommended).

```sh
npm install
npm run dev
```

Open http://localhost:5173. Run `npm test` for simulation/camera tests, `npm run build` for a production build, and `npm run preview` to serve that build.

`npm run build` also creates `dist/standalone.html`, a self-contained version that opens directly in a browser. The app and map work offline; Google Fonts fall back to system fonts without a connection.

## Controls

The controls below describe the 3D simulation. In Captured Rift, scroll or use +/- to zoom. Move the mouse to a viewport edge to pan while zoomed in, or drag to pan at any zoom. Click to move the marker and use Fit to see the entire map. Follow champion, Space and Y work in both modes.

- Each view starts zoomed out with a free camera.
- Drag ground to pan; scroll or use +/- to zoom.
- Toggle **Follow champion** to recenter and track that team's champion. Pan to unlock it.
- Focus a view and press Space to recenter once, or Y to toggle follow.
- Click or right-click ground to move; WASD/arrows move the focused view's champion.
- Select a ward tool and click ground to place a ward for that team. Dragging always pans.
- Click a minimap to pan there; Shift-click it to move there.
- The four setups reset both champions and wards and recenter both cameras.

## Structure

- `src/App.jsx`: shared simulation loop and React controls.
- `src/components/GameView.jsx`: independent view, camera input, minimap and visibility readout.
- `src/game/model.js`: pure simulation, terrain collision, A* routes, wards and vision.
- `src/game/camera.js`: camera state and tested follow/pan/zoom behavior.
- `src/game/scene.js`: Three.js terrain, vegetation, units and team vision shading.
- `src/data/map-data.js`: normalized Rift terrain silhouettes and teaching brush patches.
- `public/rift-minimap.png`: navigation image, Riot Games via CommunityDragon, patch 15.23.
- `original.html`: preserved earlier flat-map simulator.

The scenery is a stylized 3D recreation, not the League game client or its original 3D assets. Brush and turret positions are approximate teaching overlays. Champions and turrets see 1,350 game units; stealth/control wards see 900 and farsight wards 500. No minions, combat reveals, camouflage or sweepers.

Terrain source: https://raw.communitydragon.org/15.23/game/levels/map11/info/2dlevelminimap.png. Riot artwork remains owned by Riot Games.
