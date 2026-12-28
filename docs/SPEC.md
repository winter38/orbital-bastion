# Orbital Bastion: design spec

A 3D run-based tower defense in the browser. A military expedition lands a base on a hostile world and
holds it against a machine Swarm while the front line keeps growing.

## Pillars

1. **You build the battlefield.** After each wave the player picks the next sector. Sectors make the road longer,
   split it, raise the ground or hold ore. A bad map is the player's own doing, and so is a good one.
2. **Towers work together.** Cold, fire and shock react with each other. The strongest defence is a sequence along
   the road, not a pile of the best tower.
3. **Every run is a different build.** Orders (reward cards) unlock towers and change rules, not only numbers.
4. **The player acts during a wave.** Each commander has one aimed ability.

## Loop

`order (1 of 3) -> sector (1 of up to 3) -> build -> wave -> ...` A run is 20 waves, with a boss on 10 and 20.
After a win the player may continue in endless mode. Runs pay intel, which unlocks blueprints.
A run starts with a commander: Grom and Bolt are open, Volt opens after the first win.

## Glossary (one name per thing)

| Code and English | Russian | Meaning |
| --- | --- | --- |
| `sector` | сектор | 7x7 cell piece of the map |
| `breach` | прорыв | open road end where the Swarm enters |
| `tower` | башня | anything the player builds |
| `order` | приказ | reward card picked after a wave |
| `spec` | специализация | one of two final branches of a tower |
| `credits` | кредиты | money inside a run |
| `intel` | разведданные | currency kept between runs |
| `reaction` | реакция | effect of two statuses meeting |
| `threat` | угроза | difficulty level, 0 to 5 |

## Damage rules

- Armor subtracts a flat amount from every kinetic and explosive hit (at least 25% gets through).
  Energy, fire and cold ignore it.
- Shields take double damage from energy and half from kinetic and explosive.
- Cold builds up chill (0 to 100). Chill slows; at 100 the enemy freezes.

| Reaction | Trigger | Effect |
| --- | --- | --- |
| Heat shock (Термоудар) | fire meets chill of 40+ | burst damage, half of the armor is gone for good |
| Shatter (Раскол) | heavy hit on a frozen enemy | the hit deals 2.5x and ends the freeze |
| Plasma (Плазма) | shock and burn on one enemy | explosion around it |
| Superconductor (Сверхпроводник) | shock meets chill of 40+ | damage and chill jump to three neighbours |

## Architecture

- `src/sim`: the whole game as plain TypeScript with no DOM or three.js. Fixed step of 1/30 s, one seeded generator.
  The same seed and the same commands replay the same run, so bots can play it in Node.
- `src/sim/content`: data only. New towers, enemies, orders, worlds and commanders start here.
- `src/render`: reads the sim, never writes to it. Listens to `game.events` for effects.
- `src/i18n`: all texts, English and Russian. The sim holds ids only.
- `src/ui`: DOM interface. Calls sim commands, which return `false` when they are not allowed.
- `src/audio`: synthesised sound effects (`audio.ts`) and the music player (`music.ts`).
- `src/app.ts`: the loop, input, camera and the way between screens. `src/save.ts`: run, progress and settings, each with its own key; the run and progress keep a backup copy.

The run is saved as plain data between waves only. A reload during a wave returns to the build phase before it.

## Meta

Intel for a run: 1 per cleared wave (+20% per threat level), +5 at wave 10, +25 and +10 per threat level for a win, +1 per wave for each drill with Export.
`paid` in the run counts what was handed out, so endless mode after a win never pays twice. Abandoned runs pay too.
A win opens the next planet and the next threat level on that planet.

## Music

Everything is in D and shares one eight-bar melody (`THEME`), so the game's own cues always fit.

| Track | Tempo | Character |
| --- | --- | --- |
| menu | 72 | piano and strings, brass and choir at the end |
| moon | 104 | cold machine pulse, synth bass, brass |
| ice | 84, triplets | glass, choir, slow heavy drums |
| lava | 118 | Phrygian guitar riffs, war drums, steel |
| boss | 144 | everything at once |
| win, lose | | the melody in D major; the melody falling |

A planet has two stems that run in step: `calm` always sounds, `fight` joins on the next beat when a wave starts. A boss cuts the music, 0.9 s of silence, then its own track from bar one.
Pause makes the music quiet and dull. Orbital strikes push it down for a moment. Only the current scene's tracks stay decoded (about 100 MB on a planet).

## Numbers measured on 2026-12-27

- Good bots win: moon 71-92%, ice 46-54%, lava 13-46%, moon at threat 5 54%. A run is about 35-40 minutes of simulated time at 1x speed.
- Emulated phone (844x390, 4x slower CPU, desktop GPU): median frame 16.7 ms, 99th percentile 50 ms, worst 317 ms once when a run loads.
- First visit compiles shaders for about 5 s behind the loading screen, later visits start in 1.5 s.

## Known gaps

- Models are built in code, sound effects and music are synthesised. All are replaceable: models in `src/render/*-models.ts`, effects in `src/audio/audio.ts`, music in `src/audio/music/`.
- Keys cannot be rebound. No gamepad support. Not tried on a real phone.

## How to extend

- **Texts:** every new tower, enemy, order, world or commander needs its words in `src/i18n/en.ts` and `ru.ts`; `npm test` lists what is missing.
- **Tower:** a row in `content/towers.ts`, a behaviour in `sim/behaviors.ts`, a model in `render/tower-models.ts`.
- **Enemy:** a row in `content/enemies.ts` (its `job` hook goes to `game.ts`), a model in `render/enemy-models.ts`.
- **Order:** a row in `content/orders.ts`. Rules read `game.has('id')`.
- **World:** a row in `content/worlds.ts` with palette, rule and final boss.
- Then run `npm test` and `npm run bots`.
