# Prototype Elevation Ideas

> 💡 **Exploratory ideas for elevating Risk-in-Space gameplay, atmosphere, and strategic depth.**
> Reference prototype spec: [SPEC.md](./SPEC.md) | Task list: [TASKS.md](./TASKS.md)

---

## 1. Combat & Turn Resolution Drama ("The Replay")

- **Problem:** Currently, when a round ends, the server resolves everything instantly and the map snaps to the new state. Players miss the suspense of who attacked whom, how close the dice rolls were, and where clashes occurred.
- **Concept:** A 3–5 second animated turn-resolution playback sequence when a new round starts:
  - **Fleet launches:** Animated fleet silhouettes / glowing energy pings traversing routes.
  - **Clash indicators:** Explosive clash rings or dice-roll cards popping up at contested planets.
  - **Casualty floating text:** Quick animated deltas (e.g. `-4 ⚔️`, `CONQUERED!`).
  - **Skip button:** Players can immediately skip or let the drama unfold.

---

## 2. Audio & Sensory "Juice" (Procedural Web Audio)

- **Problem:** The game is completely silent. Tactility and tension are muted without audio cues.
- **Concept:** A lightweight, zero-dependency Web Audio API synthesizer (no bulky `.mp3` assets to download):
  - **Atmospheric drone:** Subtle low-frequency ambient hum for deep-space atmosphere.
  - **Tactical UI beeps:** Clean, sci-fi audio feedback for selecting planets, adjusting force sliders, and queuing orders.
  - **Countdown tension:** Sonar/heartbeat pulse in the final 10 seconds of the round timer.
  - **Combat impacts:** Laser bursts, shield deflections, and planetary conquest chimes.
  - **Volume & mute toggle:** Accessible from the header or settings.

---

## 3. Asymmetric Planet Types & Strategic Terrain

- **Problem:** Every planet currently behaves identically (`passiveProduction: 1`, identical defensive profile). Maps can feel uniform.
- **Concept:** Introduce 2–3 planet archetypes distributed symmetrically across sectors:
  - 🏭 **Forge Worlds / Shipyards:** High production rate (`+3 forces/round`), but lower defensive garrison. High-value expansion targets.
  - 📡 **Sensor Relays / Listening Posts:** Automatically grant permanent line-of-sight 2 hops away, but produce 0 forces. Critical for strategic intelligence under fog of war.
  - 🛡️ **Bastion / Fortress Worlds:** Natural defensive bonus in combat (e.g. rolls +1 to defender dice or absorbs the first lost unit each round), situated at strategic sector chokepoints.

---

## 4. Alternative Victory Condition: King of the Hill ("The Ancient Core")

- **Problem:** Total elimination can lead to games dragging out as players hunt down the last straggler planet, or end anticlimactically when the round limit hits.
- **Concept:**
  - Place a special neutral megastructure / station at the galactic center with a strong guardian garrison.
  - The first player to conquer and hold it for **3 consecutive rounds** triggers immediate supremacy and wins the game.
  - Creates a dynamic king-of-the-hill race, forcing players to clash in the center rather than turtling in their home sectors.

---

## 5. Tactical Deception: "Ghost Fleets" & Feints

- **Problem:** Under fog of war, you either have active intel (via scan/combat) or you are completely blind. There is no bluffing mechanic.
- **Concept:**
  - Add a **"Decoy Fleet" / "Feint"** order: Spend 1 action to send a hollow radar signature along a route.
  - Appears on enemy sensors as an incoming fleet until it arrives or makes contact, forcing opponents to panic, commit defensive forces, or reveal their positions.
  - Enhances psychological mind-games in simultaneous turns.

---

## 6. Variable Route Distances & Deep Space Chokepoints

- **Problem:** Every route takes exactly 1 round to cross, regardless of physical distance on the screen.
- **Concept:**
  - Short local routes take 1 round; long cross-sector highways take 2 rounds.
  - Long-distance fleets spend a full round "in deep space" visible on sensors, making border defense, forward planning, and interception more meaningful.

---

## 7. Post-Match Breakdown & Galaxy Timeline

- **Problem:** When a match concludes, there is only a game-over banner with little context on how the war unfolded.
- **Concept:**
  - **Interactive Timeline Scrubber:** Scrub through rounds 1 to $N$ to watch galaxy ownership shift like an animated historical map.
  - **Post-Game Accolades & Stats:**
    - *Deadliest Battle:* Planet and round with highest casualties.
    - *Most Efficient General:* Best kill/loss ratio.
    - *Galactic GDP:* Total forces produced vs forces lost.
