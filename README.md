# Delta

Working models of delta land: how rivers build it, how the sea takes it back, and how people live in between. Everything is in 3D, runs in the browser and can be changed while it runs.

Open it: https://abeeryaseer24.github.io/Delta/

**Flood defence.** Raise earth banks, dig canals, fit sluice gates and pumps, then send in the water and see who stays dry: a monsoon river, a cyclone coast, a haor flash flood, a hill dam, a waterlogged city and a blank piece of land of your own.

**Rivers at work.** A braided river, a growing delta, a meandering river that eats its own banks, the hole that a bridge pier digs under itself, the grains that turn a river brown, the hills that wring rain out of the monsoon, and a hillside giving way after days of rain.

**Sea and salt.** Five real cyclones in the Bay of Bengal on their real tracks, the 2004 tsunami, salt climbing a tidal river, and a mangrove belt taking the strength out of storm waves.

**Living with water.** Arsenic in tube wells, a hundred years behind an embankment, an overloaded river launch, a coast in the hours before landfall, one river shared by two countries, the falling water under Dhaka, wet sand in an earthquake, a water treatment plant, and a season of rice.

## Run it

Needs Node 24 or newer.

```
npm ci
npm run dev      # http://localhost:5203
npm test         # model checks
npm run build    # static site in dist/
```

The heavy solvers are written in Rust and compiled to WebAssembly. The compiled file is in the repository. To change it, install the `wasm32-unknown-unknown` target and run `npm run core`.

## The physics

- **Floods**: the local inertial form of the shallow water equations (Bates, Horritt and Fewtrell, 2010) on 40 m squares, with friction, rain, tides, banks that wear away, pumps and spillways.
- **Cyclones and tsunami**: shallow water equations on a grid of latitude and longitude, with Holland's wind and pressure for the storms.
- **Braided river**: Murray and Paola, 1994. **Delta**: after DeltaRCM, Liang and others, 2015.
- **Bridge scour**: the CSU formula. **Mangroves**: Battjes and Janssen for breaking, Mendez and Losada for the trees.
- **Wells**: Darcy flow in a slice of ground, with arsenic that sticks to the sand.
- **Wet sand in a quake**: Seed and Idriss, with Youd and others, 2001. **Hillside**: the infinite slope rule with water building up on the rock.
- **Grains in a river**: a random walk through the swirls, checked against Rouse, 1937. Sinking speeds from Ferguson and Church, 2004.
- **Hills and rain**: moist air lifted step by step. **City wells**: sideways flow with seepage from above.
- **Launch**: the hull is cut at the waterline at every lean to find what turns it upright.

## Limits

- Most places are invented. The bay and the ocean use real coastlines, but their depth is a simple rule and not a survey.
- Each page says at the bottom what it leaves out.
- Not for real flood advice.

## Layout

- `core` Rust solvers
- `src/model` the models, with their tests
- `src/labs` one file for each 3D page
- `src/lab` the 3D stage, materials and controls they share
- `src/scene.ts`, `src/views/flood.ts` the flood defence pages

Coastlines come from Natural Earth.
