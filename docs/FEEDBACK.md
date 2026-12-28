# Player feedback

The player's notes. On 2026-12-28 they allowed building them. Each finished item says so in its title.

## 2026-12-27

### 1. Planet textures look low quality (built 2026-12-28)

Said about the moon (Hades-3) or space around it. It is not clear whether this means the ground or the planets in the sky, so both are on the list.

Seen in the code, not yet confirmed on pictures:
- The ground has no real textures, only noise computed per pixel in `src/render/terrain.ts`. Its relief comes from screen derivatives (`dFdx`/`dFdy`), which are constant over blocks of 2x2 pixels, so fine relief looks blocky.
- The fine noise is not filtered by distance, so it turns into grain when the camera is far.

Idea: bake detailed tiling textures per planet (colour, relief, roughness) with mipmaps and anisotropic filtering, and give the planets in the sky more detail.

### 2. Jagged edges, picture not sharp from far away (built 2026-12-28)

Highlighted elements show stair steps. The player asks whether a setting could smooth them.

Seen in the code, not yet confirmed on pictures:
- 4x MSAA is on, but it averages bright HDR colours before tone mapping, so glowing edges stay jagged.
- The building grid and road seams have a fixed line width in the shader, so they break up when far away.
- The resolution drops automatically when frames are slow and never goes back up until the graphics quality is set again or the page is reloaded.
- The player's screen is 1920x1080 at 100% scaling, so the game renders one pixel per screen pixel. The "High" graphics setting adds no extra resolution there.

Idea: smoothing after tone mapping, line widths that follow the distance, rendering above screen resolution on strong graphics cards, and letting the resolution recover.

### 3. The commander is not shown during a run (built 2026-12-28)

The player asked how to find out which commander they have. The name appears only on the setup screen before a run. In play there is just the round ability button with an icon.

Asked for: an icon on screen during the run that shows which commander is selected.

Idea: a commander portrait in the HUD, always visible. Hovering or tapping it shows the name, passive and ability. The same block goes into the pause menu.

### 4. Choose a commander at the very start (built 2026-12-28)

The first run skips the setup screen and always gives Grom (`src/ui/screens.ts`, the `new` action), so the player never learns that commanders exist.

Asked for: a commander choice before the first run too, with several commanders, some of them locked until the player finishes a run with at least one.

Now: Bolt and Volt are bought in the Arsenal for 25 and 45 intel.

Idea: open Grom and Bolt from the start, so the first choice is a real one. Volt is shown locked, with its unlock condition on the card. It opens after the first victory instead of being bought.

### 5. Two languages: English and Russian, English by default (built 2026-12-28)

A standing rule from the player: everything we make has both languages and starts in English. The interface is Russian only today, with the texts written directly in `src/ui/`, `src/sim/content/` and `src/render/view.ts`.

Idea: move all texts into one file per language, add a language switch to the settings, and let a test fail when a text is missing in either language. Labels must fit in both.

### 6. A new name in English (done)

Orbital Bastion, chosen by the player. The save key in `src/save.ts` keeps its old name, so saved progress survives.

### 7. Richer backgrounds (built 2026-12-28)

The view behind the battlefield looks empty, even for space. The player wants what is seen at the back, such as the planet, to look better.

This settles the question in item 1: the planets in the sky matter too, not only the ground.

Idea, different for each world: a detailed planet with an atmosphere, moons, rings or a debris belt, a visible nebula and denser stars, ships or wrecks passing in the distance, and several layers of mountains in haze.

## 2026-12-28

### 8. Loading progress (built 2026-12-28)

Asked for: the game shows its loading progress.

Now: the page shows only the static title "ORBITAL BASTION" (`#load` in `index.html`) while the code downloads and `View.warm()` compiles the shaders. Nothing tells the player how much is left or that the game is still working.

Idea: a progress bar on that screen with two real parts, the download of the game code and the shader warm-up counted by finished steps. The bar must be plain HTML and CSS in `index.html`, so it appears before the game code arrives. If loading fails, the same screen says so and offers a retry.

### 9. Softer background music (built 2026-12-28)

The player finds the background music fairly good compared with the other music, and wants it a little softer. This is about the menu track, the only one they have commented on so far.

Idea: keep the melody and the arrangement. Take some edge off the high frequencies, soften the attacks of the drums and the synth bass, and check the result with `tools/music/look.ts`. Change only the menu track until the player comments on the others.

### 10. Pleasant button sounds, the Back button first (built 2026-12-28)

The Back button sounds very synthetic. The sound of pressing a button should be more pleasant too.

Now: `Audio.ui()` in `src/audio/audio.ts` builds every interface sound from plain oscillators and filtered noise. Back plays `close`: a noise sweep and a triangle wave falling from 560 to 280 Hz. An ordinary press plays `press` or `select`.

Idea: replace them with short recorded sounds, such as soft clicks of real switches and keys, two or three variants each with a slight pitch change. Do the whole interface set together (hover, press, select, open, close, deny), otherwise the old sounds will stand out next to the new ones.

### 11. A better interface, and quality of life

The player finds the interface poorly made and wants it rebuilt after established standards. Example: on phones, sound is usually switched off with one tap, but here there are only sliders inside the settings.

Seen on the screenshots of all screens:
- No mute anywhere. In a run, volume takes three steps: pause, settings, slider.
- Text is small and panels are small on a large screen: next wave, tower stats, card descriptions.
- Everything is the same flat dark panel with a thin border, so nothing but the orange button stands out.
- Settings are one long list. "Erase progress" sits right under the everyday options.
- On a phone the next wave list, the order icons and the tower panel cover much of the battlefield.

Idea:
- Sound and music buttons, one tap each, on the title screen and in the pause menu. The volume before muting comes back on the next tap. The M key does the same for all sound. The sliders stay in the settings.
- Settings split into Sound, Picture and Game, with real switches for yes/no options and "Erase progress" kept apart.
- Rules to follow: touch targets of at least 44 px, text contrast of at least 4.5:1, a minimum text size, one main action per screen, a separate phone layout.
- First a review of every screen on desktop and phone, then two or three design drafts for the battle screen, the menu and the settings. The player picks one before the game changes.

Do it together with items 3, 4, 5, 8 and 10, because they touch the same screens.

Three drafts of the battle, the menu and the settings, for a computer and a phone, wait for the player's choice (a private canvas of the player)
- A, the console: one bar at the bottom holds the commander, the credits, the towers and the start button. The closest to the game of today.
- B, painted metal: towers in two columns on the right, large buttons with a visible thickness.
- C, clear view: no panels during play, the towers open as a ring around the chosen cell.

All three have one-tap sound and music buttons, settings split into Sound, Picture and Game with real switches, and targets of at least 44 px.

### 12. Statistics: a funnel in Google Analytics

The player wants to see where people quit and where they stand idle. Chosen service: Google Analytics 4. It is free, needs no server of ours and builds funnels from our own events.

Funnel: page opened, loading finished, new run, first tower built, wave 1 started, wave 5, wave 10 (first boss), wave 20, won. Next to it: lost (wave, planet, commander, threat level), run abandoned (wave, screen), a second run started.

Idle time: one event when the player does nothing for 30 seconds outside the pause, with the screen and the wave.

To settle before building:
- Done on 2026-12-28: the property and the web stream for winter38.github.io exist. The measurement ID is `G-PJTDQ35WXL`. It is public by design, so it can live in the repository. One stream covers the projects page and all games, so every event carries the name of the game.
- Visitors from the EU must agree before Analytics stores anything. The game asks once, in both languages, and works the same after a refusal.
- Refusals and ad blockers hide some players, so read the funnel as shares, not as exact counts.
- Still to do in Analytics: data retention for events is 2 months, the default. 14 months would let the funnel look further back; the player has not decided yet.
- No names, emails or free text in the events. Nothing is sent from localhost.

All events go through one small module, so the service can be replaced later and other games can reuse it.

Built on 2026-12-28. `src/stats.ts` says what happens in the game, `stats.js` on the projects page asks for consent and sends it. Events: `game_loaded`, `run_start`, `first_tower`, `wave_1`, `_2`, `_3`, `_5`, `_10`, `_15`, `_20`, `run_won`, `run_end` (result: won, lost, quit, replaced), `run_resume`, `run_left`, `idle`; the projects page adds `details_open` and `project_open`. The funnel report in Analytics uses the first ten steps from `game_loaded` to `run_won`.

Added later on 2026-12-28, asked for by the player: which upgrades people take, whether they find them, and why they lose.

- Finding the upgrades, once per run: `first_tower`, `tower_panel` (a tower was opened), `first_upgrade`.
- Towers: `tower_build`, `tower_upgrade` (`level` 2 or 3), `tower_spec` (`spec`, for example `gun_a`), `tower_sell`. Each names the `tower`.
- Choices: `order_pick` and `order_skip` (`offered` lists what was on the table), `order_reroll`, `sector_pick` (`trait`), `blueprint_buy`, `ability_use`, `menu_open` (`screen`).
- `refused`: the game said no. `what` is credits, cell, ore, no_tower or charge. At most once per reason and wave.
- `wave_end`: base strength, `lost` in this wave, unspent credits, number of towers, upgrades and specialisations, `build` (for example `gun3 mortar1`), `best` tower by damage.
- `run_end` and `run_left` carry the same numbers. `run_end` adds `by`, the enemy that took the most from the base, and `minutes`.

Single clicks are not recorded. In Analytics a parameter shows in the reports only after it is registered as a custom dimension or metric, and only for events that arrive after that.

Visits of people who refuse Google are counted by Cloudflare Web Analytics, without cookies, with the token of MoneyTracker (same host). Google's own cookieless mode was rejected: its data shows in reports only above 1000 consenting visitors a day, and never in funnels.

### 13. A small cookie banner

Asked for together with the statistics in item 12.

Idea: a small strip at the bottom of the title screen, never during a run and never over the main button. One short sentence and two equal buttons, "Allow" and "No thanks", in both languages. Analytics loads only after "Allow". The answer is remembered and can be changed in the settings.

The projects page and the games share one address, winter38.github.io, so one answer can cover all of them.

Built on 2026-12-28 in `stats.js` of the projects page, with the page "What we collect" (`privacy.html`). The game shows it in Russian until item 5 is done.

The player wants the banner off and the statistics on by default for now, to test them: `ASK = false`, `ON = true` in `stats.js`. Before the game is shared, switch to `ASK = true`, `ON = false` and restore the text of `privacy.html`, because visitors from the EU must agree first.

### 14. Terms: the games are provided as is

The player wants short terms on the site, so that nobody has grounds for complaints.

Idea: one page on winter38.github.io for all games, in both languages and plain words, with a small link at the bottom of the projects page and in the game settings. This is a draft by us, not by a lawyer.
- Terms: free hobby projects, provided as is, no warranty, may change or disappear, progress is stored in the browser and can be lost, no liability as far as the law allows.
- Flashing lights warning, because the game has bright flashes. The setting that softens them is already there.
- Privacy: what the statistics of item 12 collect, why, for how long, that Google processes them, and how to refuse or change the answer. This part is required once Analytics is on, so it ships together with items 12 and 13. It needs a contact; GitHub issues work without showing an email address.
- Credits and licences.

Done on 2026-12-28: the build ships `licenses.txt` with the licence texts of three.js and the fonts. Link to it from the credits. The music is generated by our own code. The repository has no licence of its own, so by default others may look at the code but not reuse it; the player decides whether that is right.
