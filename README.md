# Gamenia

A tactile iPhone game hub with 7 games, built with **Expo SDK 58 (React Native) + TypeScript + Expo Router**.
Open the app and you're one tap from playing: no logins and no dashboards.

| Game | What it is | Content |
| --- | --- | --- |
| 🎲 Tavern Farkle | Push-your-luck dice vs. an AI tavern rival, or a 10-turn score attack | Tavern rules, rival AI |
| 🧩 Connected | Find 4 groups of 4, with color-tiered reveal banners, 4 lives, and shuffle/deselect | 10 puzzles |
| 🔎 Word Search | Drag in 8 directions; harder directions unlock as you progress | 12 themed levels |
| 📌 Pin Pull Rescue | Torch-lit stone dungeon: pull gold-ring pins, then gravity, boulders, lava and the purple beast resolve | 8 stages |
| 🗼 Tower Climb | Night-sky castle towers: the hero (blue badge) hops room to room, absorbing weaker monsters (red badges); silver swords ×4/×12, bronze ÷2/÷3, poison −50 | 10 stages |
| 🔫 Squad Runner | Perspective bridge run: blue-helmet squad auto-fires at red-helmet waves, shoots wooden counter barrels for floating weapon drops (assault rifle → minigun), grows through blue gates, then fights a boss | 6 stages |
| 🧊 Voxel Smash | Voxel pixel-art (clownfish, whale, Santa…) peels from the outside in: tap front-row pods in a 5 × 3 grid into the 5-star dock, and don't jam it | 6 models |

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
version `1.0.0`, build `1`. Bump `ios.buildNumber` when you want to tell builds apart.

## Quality checks

```bash
npm run typecheck       # tsc --noEmit
npm run lint            # expo lint
npm run verify-levels   # brute-forces every Pin Pull pin order, solves every Tower stage,
                        # checks Farkle scoring, and proves every Voxel deal is clearable
npm run sim-squad       # headless bots play all Squad Runner stages (balance check)
npm run sounds          # regenerate the synthesized SFX in assets/sounds
```

## Architecture

```
src/
  app/                 Expo Router routes only
    _layout.tsx        Stack (headers hidden), waits for the local save to load
    index.tsx          → Hub
    play/[id].tsx      → looks up the game component, records a play
  hub/                 Hub screen: stories row, #tag filters, featured card + grid; game catalog
  design/              Design system
    theme.ts           colors, radii, type
    components.tsx     PressableScale, ChunkyButton, GameHeader (back pill + mute), GameScreen,
                       ResultOverlay (win/fail/retry), useToast, LevelDots, Tag
    haptics.ts         expo-haptics wrapper (UIImpact/UINotification feedback), no-op on web
    sound.ts           expo-audio SFX hooks (respects the persisted mute toggle)
    useGameLoop.ts     requestAnimationFrame loop with clamped dt
    random.ts          seeded RNG + shuffle (pure)
    hud.tsx            shared in-game HUD: glossy "Stage N" pill + star-progress bar (stars at ⅓, ⅔, 100 %)
    sky.tsx            shared night-sky SVG motifs: sky gradient, star field, sparkle stars, moon/crescent,
                       clouds, hills, palms, trees, distant castle (all static → cheap in memoized layers)
  storage/store.ts     AsyncStorage-backed save (levels, best, wins, plays, mute); useSyncExternalStore hooks
  games/
    index.ts           id → component registry
    farkle/            scoring.ts (pure rules + AI), FarkleGame.tsx
    connected/         puzzles.ts, ConnectedGame.tsx
    wordsearch/        generator.ts (seeded placement), WordSearchGame.tsx
    pin-pull/          physics.ts (pure world sim), levels.ts, PinPullGame.tsx (memoized SVG dungeon + sprites)
    tower-climb/       stages.ts (pure rules), TowerGame.tsx (SVG castles/icons, native-driver hero hop)
    squad-runner/      engine.ts (pure sim), SquadGame.tsx (pseudo-perspective SVG; troops batched into a few paths)
    voxel-smash/       models.ts (extruded pixel sprites + pod dealing), logic.ts (peel rules + greedy solver),
                       VoxelGame.tsx (oblique voxel SVG with per-cube memoized faces)
scripts/               level verifier, squad balance sim, SFX generator, iPhone web preview
```

Game rules and simulations live in pure TypeScript modules with no React imports. That lets
`scripts/verify-levels.mts` prove every handcrafted level is solvable.

**Performance.** Each real-time game keeps its world in a ref and runs `useGameLoop` inside a leaf
`Board`/`Field` component, keyed by level + attempt, so only that component re-renders per frame.
Static art (dungeon walls, castles, the bridge) sits in memoized SVG layers. Voxel cubes are
memoized per face and redraw only when a neighbour changes. Squad soldiers, enemies and bullets are
batched into a handful of `<Path>` elements whatever the squad size.
