# Gamenia

A tactile iPhone game hub with 14 games, built with **Expo SDK 58 (React Native) + TypeScript + Expo Router**.
Open the app and you're one tap from playing: no logins and no dashboards.
Light theme by default, with a Dark theme switch in the hub header and the Player Profile (avatar button). The profile has
nickname, avatar badge, stats aggregated from local saves, and Theme / Sound / Haptics toggles. The app version from
`app.json` is shown as a tiny label in the hub corner and in the profile.

| Game | What it is | Content |
| --- | --- | --- |
| 🎲 Tavern Farkle | Push-your-luck dice vs. an AI tavern rival, or a 10-turn score attack | Tavern rules, rival AI |
| 🧩 Connected | Find 4 groups of 4, with color-tiered reveal banners, 4 lives, and shuffle/deselect | 25 puzzles |
| 🔎 Word Search | Drag in 8 directions; harder directions unlock as you progress | 25 themed levels |
| 📌 Pin Pull Rescue | Torch-lit stone dungeon: pull gold-ring pins, then gravity, boulders, lava and beasts resolve | 20 stages |
| 🗼 Tower Climb | Night-sky castle towers: the hero (blue badge) hops room to room, absorbing weaker monsters (red badges); swords ×/÷, poison − | 20 stages |
| 🔫 Squad Runner | **Real 3D** (three.js on expo-gl): chibi blue-helmet squad runs a sea bridge, auto-firing at red-helmet waves; shoot counter barrels for weapon drops, grow through glowing math gates, beat the boss | 15 stages |
| 🧊 Voxel Smash | Free 360° trackball orbit of a 1,000+ cube 3D voxel sculpture. Tap front-row pods in a 5 × 3 grid into the 5-star dock; they fire at cubes of their colour that are in view. Incremental exposed-face tracking + greedy-meshed SVG paths keep it smooth | 15 models (1,274–1,546 cubes each) |
| 🔢 2048 | Spring-animated 4×4 merge puzzle with undo, Keep Playing and a Quick 512 challenge | Endless |
| 💎 Jewel Coloring | Colour-by-number mosaics painted with faceted gems; progress saved per artwork | 15 artworks |
| 💠 Jewel Mosaic | 32×32–40×40 cute pixel art where every socket starts with a wrong-colour jewel: tap to lift a flood-filled same-colour batch into stacked tray slots (only the top batch is usable), tap a batch to drop it into matching empty sockets; lose when the tray is full and nothing fits. Wand / Roller / Magnet, pinch-zoom & pan, auto save/resume | 10 artworks (strategy-proven winnable) |
| 🔗 Rings | Glossy open C-rings on a cream card, gripped by chunky collar clips that pop open when a gap lines up; one-finger rotation, couplings, nests and bolted rings | 25 stages (BFS-verified par) |
| 🃏 Math Solitaire | Equation-card solitaire with Easy (4 targets × 5 = 20 cards) / Medium (5 × 6 = 30) / Hard (6 × 6–8 = 42–48) modes; every dealt card belongs to a target; tap a card to select it, tap a destination to place it (no destination highlights); one target pile at a time, capped equal-value stacks | Endless random deals (each solver-proven winnable) |
| 🪙 Coin Bounce | Idle physics coin machine: pads, bumpers, multiplier wheels; Enhance Pad / Add Coin / Merge / Wheels upgrades, tap-to-boost, stage progression | Endless, saved |
| ♠️ Solitaire | Classic Klondike: Draw 1 / Draw 3, tap to select then tap a pile (no destination highlights) or drag-and-drop, unlimited undo, hints, auto-flip, auto-complete cascade, mid-game resume, win/streak stats | Endless random deals |

## Run it

```bash
npm install
npx expo start          # press i for iOS Simulator (macOS), or scan the QR code with Expo Go on an iPhone
npx expo start --web    # browser preview; open scripts/iphone-preview.html for a 390×844 phone frame
```

* **On an iPhone (from Windows or Mac):** install **Expo Go** from the App Store, run `npx expo start`,
  and scan the QR code with the Camera app. All dependencies are included in Expo Go, so no native build is needed.
* **iOS Simulator (Mac only):** install Xcode, then `npx expo start` and press `i`.
* **Without a Mac:** `npx eas-cli@latest build --profile development --platform ios` (cloud build),
  or an Expo Simulators session. See https://docs.expo.dev/eas/simulators/how-to/work-without-a-mac.md

## Standalone iPhone build (unsigned `.ipa` via GitHub Actions)

`.github/workflows/build-ios-ipa.yml` builds a Release **unsigned** `Gamenia.ipa` on a GitHub macOS runner,
so no Mac or paid Apple account is needed. Steps: `npm ci` → `expo prebuild --platform ios --clean` →
`xcodebuild archive` with code signing disabled → `Payload/Gamenia.app` zipped into `Gamenia.ipa` → artifact.

1. **Push the repo to GitHub** (once):
   ```bash
   git branch -M main
   git remote add origin https://github.com/<you>/gamenia.git
   git add -A && git commit -m "Gamenia"
   git push -u origin main
   ```
2. **Run the build:** every push to `main` triggers it. You can also start it by hand from GitHub:
   **Actions → Build unsigned iOS IPA → Run workflow**. A run takes about 20–40 minutes.
3. **Download:** open the finished run and download the **Gamenia-ipa** artifact (a `.zip`), then extract
   `Gamenia.ipa` on Windows. If the build fails, the run uploads `xcodebuild-log` instead.
4. **Install with Sideloadly:** connect the iPhone by USB (iTunes/Apple Devices installed), drag `Gamenia.ipa`
   into Sideloadly, enter your Apple ID and press **Start**. Sideloadly re-signs the app with your free account.
   On the phone, trust the developer profile under **Settings → General → VPN & Device Management**
   (and enable **Developer Mode** under **Settings → Privacy & Security** on iOS 16+).

Free Apple ID limits: apps expire after **7 days** (re-sideload to refresh; installing over the existing app normally keeps your saves) and you can
have at most 3 sideloaded apps at a time. App identity is set in `app.json`: bundle id `com.sahav.gamenia`,
version `1.1.0`, build `2`. Bump `ios.buildNumber` when you want to tell builds apart.

## Quality checks

```bash
npm run typecheck       # tsc --noEmit
npm run lint            # expo lint
npm run verify-levels   # brute-forces every Pin Pull pin order, solves every Tower stage, checks Farkle scoring,
                        # proves every Voxel deal clearable, solves Rings levels, proves Math Solitaire deals
                        # (all 3 modes), checks Jewel Mosaic art integrity, Klondike rules, Coin Bounce physics
npm run sim-squad       # headless bots play all Squad Runner stages (balance check)
npm run sounds          # regenerate the synthesized SFX in assets/sounds
```

## Architecture

```
src/
  app/                 Expo Router routes only
    _layout.tsx        Stack (headers hidden), waits for the local save to load, themed status bar
    index.tsx          → Hub
    profile.tsx        → Player Profile
    levels/[id].tsx    → level select (leveled games only)
    play/[id].tsx      → looks up the game component, records a play, passes ?level= as initialLevel
  hub/                 Hub screen (#tag filters, featured card + grid), LevelSelectScreen, ProfileScreen,
                       avatars.ts, stats.ts (aggregated save stats), game catalog
  design/              Design system
    theme.ts           Light/Dark palettes; `colors` neutral tokens are getters for the active theme, radii, type
    settings-ui.tsx    ToggleSwitch, ThemeToggle, VersionLabel (expo-constants)
    components.tsx     PressableScale, ChunkyButton, GameHeader (back pill + mute), GameScreen,
                       ResultOverlay (win/fail/retry), useToast, LevelDots, Tag
    haptics.ts         expo-haptics wrapper (UIImpact/UINotification feedback), no-op on web
    sound.ts           expo-audio SFX hooks (respects the persisted mute toggle)
    useGameLoop.ts     requestAnimationFrame loop with clamped dt
    random.ts          seeded RNG + shuffle (pure)
    hud.tsx            shared in-game HUD: glossy "Stage N" pill + star-progress bar (stars at ⅓, ⅔, 100 %)
    sky.tsx            shared night-sky SVG motifs: sky gradient, star field, sparkle stars, moon/crescent,
                       clouds, hills, palms, trees, distant castle (all static → cheap in memoized layers)
  storage/store.ts     AsyncStorage-backed save (levels, best, wins, plays, settings: mute/theme/haptics, profile:
                       nickname/avatar/sessions/streak); useSyncExternalStore hooks (useThemeMode, useProfile…)
  games/
    index.ts           id → component registry
    farkle/            scoring.ts (pure rules + AI), FarkleGame.tsx
    connected/         puzzles.ts, ConnectedGame.tsx
    wordsearch/        generator.ts (seeded placement), WordSearchGame.tsx
    pin-pull/          physics.ts (pure world sim), levels.ts, PinPullGame.tsx (memoized SVG dungeon + sprites)
    tower-climb/       stages.ts (pure rules), TowerGame.tsx (SVG castles/icons, native-driver hero hop)
    squad-runner/      engine.ts (pure sim), scene3d.ts (three.js scene: instanced chibi soldiers, barrels, gates,
                       seven-segment 3D glyph text), SquadGame.tsx (expo-gl GLView + rAF loop, memo HUD)
    2048/              logic.ts (pure merge rules), Game2048.tsx (native-driver tile animations, undo, modes)
    jewel-coloring/    artworks.ts (mosaics + bitset save format), verify.ts, JewelColoringGame.tsx
    voxel-smash/       models.ts (3D primitive sculptures + pod dealing), geometry.ts (exposed-face masks, depth layering, greedy
                       meshing into per-colour paths, voxel ray aiming), logic.ts (jam rule, greedy solver), verify.ts, VoxelGame.tsx
    jewel-pile/        Jewel Mosaic: levels.ts (JSON-style palette + grid + gem counts, generated by scripts/gen-jewel-mosaic.mts),
                       logic.ts (flood-fill batches, stacked tray, deploy, lose rule, reference strategy, save), sfx.ts, verify.ts, JewelMosaicGame.tsx
    rings/             logic.ts (rings, holds, couplings, gesture maths), levels.ts, verify.ts (BFS), RingsGame.tsx
    math-solitaire/    logic.ts (rules + DFS solver used for hints), deal.ts (seeded per-mode generate-and-prove deals), verify.ts, MathSolitaireGame.tsx
    solitaire/         Klondike: logic.ts (rules, hints, auto-complete, move encoding), deal.ts, layout.ts, CardView.tsx, verify.ts, SolitaireGame.tsx
    coin-bounce/       physics.ts (120 Hz circle/segment sim), economy.ts (costs, tiers, save), verify.ts, CoinBounceGame.tsx
    help.ts            per-game "How to play" content for the header ? sheet
scripts/               level verifier, squad balance sim, SFX generator, iPhone web preview
```

Game rules and simulations live in pure TypeScript modules with no React imports. That lets
`scripts/verify-levels.mts` prove every handcrafted level is solvable.

**Performance.** Each real-time game keeps its world in a ref and runs `useGameLoop` inside a leaf
`Board`/`Field` component, keyed by level + attempt, so only that component re-renders per frame.
Static art (dungeon walls, castles, the bridge) sits in memoized SVG layers. The voxel model
draws only exposed, camera-facing faces. These are depth-sorted, then split into non-overlapping
layers (separating-axis test), and each layer is drawn as one `<Path>` per colour, so a model
costs about 10–20 SVG nodes while you orbit it. The camera is a free trackball: an orthonormal
basis rotated about its own screen axes, with no pitch clamp and no gimbal lock.

**Squad Runner in 3D.** `scene3d.ts` renders through `expo-gl` (an Expo module, autolinked by
`expo prebuild`; three.js is pure JS). Each soldier body part (legs, arms, torso, head, helmet,
rifle) is one `InstancedMesh` per team, with limbs swinging on a run cycle. Barrels, hoops,
bullets, explosion puffs, lane dashes and curb blocks are also instanced, and all numbers are
instanced seven-segment glyph boxes, so there are no textures and no per-frame React renders. The
camera fits the bridge to any screen aspect. The scene uses the same world height as
`scripts/sim-squad.mts`, so the balance check matches what you play.

**Flow.** The hub opens leveled games on a level-select screen (`app/levels/[id].tsx`) with
locked/unlocked tiles and 1–3 star ratings (`extra.stars` in the save). Gameplay starts only when a
level is tapped (`/play/[id]?level=N`). Farkle has no levels, so it opens directly. Every game
header has a `?` button with a "How to play" sheet (`games/help.ts`), and real-time games pause
while it's open.
