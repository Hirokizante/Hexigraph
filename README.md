# Hexigraph

A combat inspector for [Divergence](https://github.com/Hirokizante/Grimoire) in Owlbear Rodeo. Select a character, preview damage across Mortal Wounds and keep track of its effects.

**Early playtest.** The first build works with one selected token at a time. The [proposal](Hexigraph-Proposal.md) describes the larger project.

![Bandit 4 at seven HP with a twelve-damage preview and Corrosion](docs/bandit.png)

## Try the Bandit demo

Use Node.js 24 and pnpm 11.25.0. From the project directory, run

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [localhost:5173](http://localhost:5173/). Outside Owlbear, Hexigraph uses an in-memory sample. Reset or reload to start over.

1. Bandit 4 starts at **7/30 HP** with one unused wound slot. Apply the prefilled **12** final damage. The first 7 points spend the slot, and the remaining 5 leave **25/30 HP** with **1/1 wounds**.
2. Undo the hit. Edit the bandit to give it 5 temporary HP and try again. The hit now uses exactly one pool and leaves **30/30 HP**.
3. Select Corrosion and reduce its rounds from 2 to 1. Its three stacks stay intact. Clear it manually when the effect ends.

## Test in Owlbear Rodeo

With the dev server running, use the [custom extension installation guide](https://docs.owlbear.rodeo/extensions/tutorial-hello-world/install-your-extension/) with the local manifest at `http://localhost:5173/manifest.json`. Enable Hexigraph in a test room. Each tester using localhost needs a copy running on their own machine. For a shared build, serve the contents of `dist/` at the root of an HTTPS origin with cross-origin access for Owlbear and install its `/manifest.json`.

- Select one visible image on the Character layer and open Hexigraph. Enter its current and maximum HP, Armor, Evasion, temporary HP, Mortal Wounds, slot allowance and optional NPC number. Choose **Start tracking**.
- Enter damage **after Armor and Resistance**. Preview the result before applying. Healing stops at maximum HP and leaves wounds alone. **Edit** sets values directly.
- **Add status** saves a name, stacks and optional remaining rounds. The panel supports up to 24 entries per token. Nothing advances automatically.
- Players need Character Update permission. Owner Only restricts edits to the creator of the token. Check the room's movement permissions before broadening access.

Hexigraph stores a versioned record under `com.hirokizante.hexigraph/combat` on each token. Treat all values as public to the table. The panel checks selection, visibility and the last operation before writing and verifies the saved operation afterward. Undo is available for the latest edit in the open panel while that operation is still current. The SDK offers no atomic lock here. Simultaneous writes may still overwrite one another.

## Development

```sh
pnpm check    # lint, unit tests, type checking and production build
pnpm test     # combat and token metadata tests
pnpm preview  # serve the last build locally
```

The React panel uses the Owlbear Rodeo SDK. Combat rules live in [combat.ts](src/combat.ts), metadata validation in [tokens.ts](src/tokens.ts) and room access in [owlbear.ts](src/owlbear.ts). The standalone demo and the extension share the same inspector.

## Next playtest

Open a private room in two browsers as GM and player. Check permissions, edits, movement, hidden tokens, fog and reconnects. Try applying a status while the other browser heals the same character. Verify that both changes survive or that the panel reports a conflict. Live multiplayer behavior remains unverified.

Map overlays, bulk presets and numbering, Grimoire imports, the status compendium, mitigation rolls, named wounds and Carry Party remain on the roadmap.
