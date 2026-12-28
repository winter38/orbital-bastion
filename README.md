# Orbital Bastion

A 3D tower defense for the browser. You land on a planet, extend the road towards the Swarm after every wave, and hold the base for 20 waves. Runs differ in commander, map, orders and towers; intel earned in each run unlocks blueprints.

**Play in the browser: https://winter38.github.io/orbital-bastion/** (English and Russian)

## Run

```
npm install
npm run dev      # http://localhost:5273
npm run build    # static site in dist/, works from any folder of a web server
```

Needs a browser with WebGL 2. Works with a mouse and keyboard or by touch.

## Controls

| | Mouse and keyboard | Touch |
| --- | --- | --- |
| Move, turn, zoom the map | drag or WASD, right drag or Q/E, wheel | one finger, two fingers |
| Build | click a tower (1–9, 0), click a cell | drag a tower onto a cell, or tap twice |
| Start the wave / pause (building works in the pause) | Space | button |
| Menu | Esc | button |
| Commander ability | F, then click | round button, then tap |
| Upgrade / sell / target mode | U / X / T | tower panel |
| Speed / back to base | Tab / H | buttons |

## Checks

```
npm run check                      # types
npm test                           # rules, determinism, saves, texts in both languages
npm run bots -- 24                 # balance: 24 bot runs per line, about a minute
node tools/walk.mjs desktop        # plays through every screen (also laptop, portrait, landscape; add ru for Russian)
node tools/phone.mjs 4             # frame times with a 4x slower CPU
node tools/listen.mjs              # which track plays when, how loud, clean loop points
```

`walk`, `phone` and `listen` need the dev server and an installed Chrome. Screenshots go to `shots/`.

## Music

```
npm run music                      # renders every track to src/audio/music/, about a minute
npm run music -- lava              # only the names that contain "lava"
node tools/music/look.ts boss      # loudness of every instrument and a spectrogram
```

To use a track from a DAW, replace an MP3 and put its tempo and length into `TEMPO` in `src/audio/music.ts`. The file needs 0.1 s of the loop's end before the loop and 0.25 s of its start after it.

## Where things are

- `src/sim/`: the rules. Pure TypeScript with a fixed step and a seeded generator, no DOM and no three.js. `src/sim/content/` holds towers, enemies, orders, planets and commanders as data.
- `src/render/`: three.js. Reads the simulation and turns its events into effects. All models are built in code.
- `src/ui/`: HUD and screens in plain DOM.
- `src/i18n/`: every text of the game, one file per language. `en.ts` sets the type, so a text missing in `ru.ts` does not compile. The loading screen keeps its few words in `index.html`.
- `src/audio/`: synthesised sound effects, the music player and the rendered tracks.
- `tools/music/`: the score and its renderer. `songs.ts` holds the notes, `kit.ts` the instruments and the desk, `dsp.ts` the effects.
- `src/app.ts`: the loop, input, saves and the way between screens.
- `src/stats.ts`: names the steps of a run for the statistics (`node tools/events.mjs` lists the events of a short run, nothing leaves the computer). Works only on winter38.github.io, where `/stats.js` sends them on.
- `docs/SPEC.md`: design, terms, damage rules and how to add content.
