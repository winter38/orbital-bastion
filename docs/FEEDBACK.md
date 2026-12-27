# Player feedback

Notes only. Nothing here is started until the player says so.

## 2026-12-27

### 1. Planet textures look low quality

Said about the moon (Hades-3) or space around it. It is not clear whether this means the ground or the planets in the sky, so both are on the list.

Seen in the code, not yet confirmed on pictures:
- The ground has no real textures, only noise computed per pixel in `src/render/terrain.ts`. Its relief comes from screen derivatives (`dFdx`/`dFdy`), which are constant over blocks of 2x2 pixels, so fine relief looks blocky.
- The fine noise is not filtered by distance, so it turns into grain when the camera is far.

Idea: bake detailed tiling textures per planet (colour, relief, roughness) with mipmaps and anisotropic filtering, and give the planets in the sky more detail.

### 2. Jagged edges, picture not sharp from far away

Highlighted elements show stair steps. The player asks whether a setting could smooth them.

Seen in the code, not yet confirmed on pictures:
- 4x MSAA is on, but it averages bright HDR colours before tone mapping, so glowing edges stay jagged.
- The building grid and road seams have a fixed line width in the shader, so they break up when far away.
- The resolution drops automatically when frames are slow and never goes back up until the graphics quality is set again or the page is reloaded.
- The player's screen is 1920x1080 at 100% scaling, so the game renders one pixel per screen pixel. The "High" graphics setting adds no extra resolution there.

Idea: smoothing after tone mapping, line widths that follow the distance, rendering above screen resolution on strong graphics cards, and letting the resolution recover.

### 3. The commander is not shown during a run

The player asked how to find out which commander they have. The name appears only on the setup screen before a run. In play there is just the round ability button with an icon.

Asked for: an icon on screen during the run that shows which commander is selected.

Idea: a commander portrait in the HUD, always visible. Hovering or tapping it shows the name, passive and ability. The same block goes into the pause menu.

### 4. Choose a commander at the very start

The first run skips the setup screen and always gives Grom (`src/ui/screens.ts`, the `new` action), so the player never learns that commanders exist.

Asked for: a commander choice before the first run too, with several commanders, some of them locked until the player finishes a run with at least one.

Now: Bolt and Volt are bought in the Arsenal for 25 and 45 intel.

Idea: open Grom and Bolt from the start, so the first choice is a real one. Volt is shown locked, with its unlock condition on the card. It opens after the first victory instead of being bought.

### 5. Two languages: English and Russian, English by default

A standing rule from the player: everything we make has both languages and starts in English. The interface is Russian only today, with the texts written directly in `src/ui/`, `src/sim/content/` and `src/render/view.ts`.

Idea: move all texts into one file per language, add a language switch to the settings, and let a test fail when a text is missing in either language. Labels must fit in both.

### 6. A new name in English (done)

Orbital Bastion, chosen by the player. The save key in `src/save.ts` keeps its old name, so saved progress survives.

### 7. Richer backgrounds

The view behind the battlefield looks empty, even for space. The player wants what is seen at the back, such as the planet, to look better.

This settles the question in item 1: the planets in the sky matter too, not only the ground.

Idea, different for each world: a detailed planet with an atmosphere, moons, rings or a debris belt, a visible nebula and denser stars, ships or wrecks passing in the distance, and several layers of mountains in haze.
