# Delta

Flood defence on delta land. Raise earth banks, dig canals, fit sluice gates and pumps on a 3D landscape in the style of Bangladesh, then send in the water and see who stays dry.

- **Monsoon river, cyclone coast and haor flash flood**, each with a budget to spend.
- **Hill dam**: work the spillway gates. Too little and the dam is overtopped and torn open, too much and you flood the town.
- **Waterlogged city**: a cloudburst on streets lower than the river, with blocked canals and pumps.
- **Your own land**: shape hills and lakes, and set the river and rain.

## Run it

Needs Node 24 or newer.

```
npm ci
npm run dev      # http://localhost:5203
npm test         # flow and landscape checks
npm run build    # static site in dist/
```

The flow solver is written in Rust and compiled to WebAssembly. The compiled file is in the repository. To change it, install the `wasm32-unknown-unknown` target and run `npm run core`.

## The physics

The local inertial form of the shallow water equations (Bates, Horritt and Fewtrell, 2010) on a 256 by 192 grid of 40 m squares, with Manning friction, rain, tides, river inflow wearing away of earth banks by fast water, pumps, and spillway flow from the head of water.

The tests check that still water stays still, no water is lost, long waves travel at the right speed, a steady river settles to Manning's depth, rain collects at the rate it falls, and every place starts dry and floods if nothing is built.

## Limits

- The places are invented. Costs are rough.
- No seepage, no soil absorption, no wind waves, no moving river bed.
- Not for real flood advice.

## Layout

- `core` Rust flow solver
- `src/model` landscapes, events, costs and results
- `src/scene.ts` 3D land, water, villages and weather
- `src/views/flood.ts` the page and its tools
