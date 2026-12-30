# Hexigraph

A combat inspector for [Divergence](https://github.com/Hirokizante/Grimoire) in Owlbear Rodeo. Select a character, preview damage across Mortal Wounds and keep track of its effects.

**Early playtest.** Inspect one character or apply a preset to several selected tokens together. The [proposal](Hexigraph-Proposal.md) describes the larger project.

![Bandit 4 at seven HP with a twelve-damage preview and Corrosion](docs/bandit.png)

## Install the shared playtest

Copy this install link into **Add Extension** on your [Owlbear Rodeo profile](https://www.owlbear.rodeo/).

```text
https://hirokizante.github.io/Hexigraph/manifest.json
```

The GM enables Hexigraph when creating or editing a private room, opens a scene and sends the room invite to the player. Both people open Hexigraph from the room toolbar. Use the same manifest if adding it to another profile. No local server is needed. See [Owlbear’s installation guide](https://docs.owlbear.rodeo/extensions/tutorial-hello-world/install-your-extension/) and [room instructions](https://docs.owlbear.rodeo/docs/rooms/).

**Testing with a player?** Follow the [two-browser checklist and results sheet](docs/playtest.md). Start with a fog-free scene and disposable characters. While Hexigraph detects fog, walls or lights, it pauses player inspection for the whole scene. Treat all token metadata as public to the table.

## Try the Bandit demo

Open the [hosted demo](https://hirokizante.github.io/Hexigraph/). Outside Owlbear, Hexigraph uses an in-memory sample. Reset or reload to start over.

1. Bandit 4 starts at **7/30 HP** with one unused wound slot. Apply the prefilled **12** final damage. The first 7 points spend the slot, and the remaining 5 leave **25/30 HP** with **1/1 wounds**.
2. Undo the hit. Edit the bandit to give it 5 temporary HP and try again. The hit now uses exactly one pool and leaves **30/30 HP**.
3. Select Corrosion and reduce its rounds from 2 to 1. Its three stacks stay intact. Clear it manually when the effect ends.

## Use the inspector

- Select one visible image on the Character layer and open Hexigraph. Choose **PC** (two wound slots by default) or **NPC** (zero by default). Adjust the allowance, enter HP, temporary HP, Armor, Evasion, existing Mortal Wounds and an optional NPC number, then choose **Start tracking**.
- **Final damage** is the default. Enter the amount after Armor and Resistance, before temporary HP. Preview the result and choose **Apply damage**.
- For an unmitigated hit, choose **Raw damage**. Roll one d6 per Armor point, enter a **Manual** reduction or choose **Bypass**. Zero Armor needs no roll. **Resistance** halves the remainder, rounding down. Check the dice, temporary HP, HP and wounds before applying. **Apply damage** uses the displayed roll. **Cancel** discards the calculation.
- A full wound track with positive HP still means **Standing**. At zero HP with no free slots, PCs are **Knocked Out** and NPCs are **Downed**.
- Each spent slot starts as **Pending**. Select a wound to name it or choose **Clear wound** to free its slot. **Add wound** records one manually without changing HP. Healing caps at maximum HP. Healing, clearing statuses and setting HP directly with **Edit** leave wounds intact.
- **Add status** saves a name, stacks and optional remaining rounds. The panel supports up to 24 entries per token. Nothing advances automatically.
- Players need Character Update permission. Owner Only restricts edits to the creator of the token. Enabling Character Update with Owner Only off also lets players move other people’s characters.

Hexigraph stores a versioned record under `com.hirokizante.hexigraph/combat` on each token. Older tokens keep their values and statuses. Their wound counts appear as pending wounds, and their type stays unset until you choose PC or NPC in **Edit**. The next save upgrades the record to version 2. Treat all values as public to the table. The panel checks selection, visibility and the last operation before writing and verifies the saved operation afterward. Undo is available for the latest edit in the open panel while that operation is still current. The SDK offers no atomic lock here. Simultaneous writes may still overwrite one another.

## Reuse a combatant

1. Select one editable character in Owlbear. Enter starting values or choose **Edit** on a tracked token. Choose **Save as preset**, give it a name and optionally enter a template and faction. **Save preset** stores the setup locally and leaves the token alone.
2. Select one or more characters on the map. Choose **Presets** and select a saved entry. Review the proposed numbers, mixed values and any existing combatants that will be replaced. The panel explains skips for visible items. **Cancel** leaves the tokens and numbering untouched.
3. Choose **Apply preset** or **Replace combatant**. Each placement gets independent vitals, wounds and an empty status list. Replacing a tracked combatant clears its previous number and effects. Owlbear keeps the token’s name and artwork. For a group, check the result next to each name. Inspect any unconfirmed token before retrying. Group placement has no group undo.
4. Use **Edit preset** or **Delete preset** to manage the local copy. Placed combatants keep their own values, even across maps. A PC preset retains the same character identity across placements. An NPC preset creates a distinct character each time.

**NPC numbering** starts at 1 for each preset in each scene. Place six Bandits and delete Bandit 2. Bandit 4 stays 4 and the next Bandit gets 7, even after reload. Hexigraph reserves the reviewed numbers in scene metadata before writing the tokens. A partial or interrupted placement can leave gaps. If numbering conflicts, check the affected tokens and reopen **Presets** for a fresh preview. Take turns placing the same preset. Owlbear cannot lock the scene counter and token writes together.

Presets live in this browser's site storage. Clearing site data removes them, and switching devices or browser profiles leaves them behind. If storage is blocked or full, you can still use manual tracking. The standalone demo stays in memory and does not access the library.

## Development

Use Node.js 24 and pnpm 11.25.0. For local testing use [the local demo](http://localhost:5173/Hexigraph/) or install `http://localhost:5173/Hexigraph/manifest.json` with the dev server running.

```sh
pnpm install --frozen-lockfile
pnpm dev      # start the development server
pnpm check    # lint, unit tests, type checking and production build
pnpm test     # combat and token metadata tests
pnpm preview  # serve the last build locally
```

The React panel uses the Owlbear Rodeo SDK. Combat rules live in [combat.ts](src/combat.ts), token metadata validation in [tokens.ts](src/tokens.ts) and selection and permission checks in [owlbear.ts](src/owlbear.ts). [placement.ts](src/placement.ts) handles scene counters, placement writes and verification. The standalone demo and the extension share the same inspector.

### Browser checks and publishing

After `pnpm check`, run the compact-panel checks against the production build or a deployed URL. The URL must end with a slash. The room tests simulate Owlbear messages in Chromium and never join a real room.

```sh
pnpm exec playwright install --only-shell chromium
pnpm test:inspector
HEXIGRAPH_URL=https://hirokizante.github.io/Hexigraph/ pnpm test:inspector
```

Every push to `main` runs the [Check workflow](https://github.com/Hirokizante/Hexigraph/actions/workflows/check.yml). Once lint, unit tests, type checking, the production build and browser checks pass, GitHub Actions publishes the tested `dist/` directory to [GitHub Pages](https://hirokizante.github.io/Hexigraph/). Pull requests and other branches run checks only. If checks fail, the previous deployment stays live.

The repository uses **Settings → Pages → GitHub Actions** as its publishing source. The `github-pages` environment allows deployments from `main`. To verify a release, run the hosted browser checks above after the deployment succeeds.

## Roadmap

Map overlays, Grimoire imports, the status compendium and Carry Party remain on the roadmap.
