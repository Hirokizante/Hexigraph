# Hexigraph
## An Owlbear Rodeo extension for Divergence

**Feasibility and first release proposal · 28 December 2026**

**Recommendation — build it.** The test of a good first release is how quickly a GM can put six identical enemies on a fresh map and how easily a player can answer “What’s on number four, and what happens if I hit it for twelve?”

Grimoire remains the place to build sheets, write abilities and prepare encounters. Import a snapshot once. During play, Hexigraph owns the values on the map. Everyone at the table can inspect every number and status on a visible combatant and make edits. Damage gets a preview. The table advances statuses by hand.

### One encounter

1. **Set up six enemies.** Select six character tokens and choose **Hexigraph → Apply preset → Bandit**. Preview the group, then apply once. Each gets its own HP, Armor, Evasion, Mortal Wound allowance and a number from 1 to 6. Group numbers by preset within the scene and keep the last number issued on the scene. No one configures individual counters.
2. **Call a target.** A player calls out “Bandit 4.” Taking Bandit 2 off the map leaves 4 as 4. A reinforcement gets 7. The GM can correct a number or explicitly renumber the group. Copying a token should offer a fresh instance or a copy of its current condition, always with a distinct identity.
3. **Apply an area effect.** Select 3, 4 and 5, search for Poisoned, choose Persistent and add the save DC once. If 4 already has it, present the exception in the same panel and apply the rest together.
4. **Resolve a hit.** Bandit 4 has 7/30 HP, no temporary HP and one free wound slot. Twelve damage after mitigation consumes 7 HP, fills the slot and carries 5 damage into the fresh HP pool. The preview reads **25/30 HP · 1/1 wounds · still standing**. With zero slots available, the result would be **0/30 · downed**. Commit once. A wrong-target correction should undo just that change if nobody has edited the affected values since.
5. **Finish the turn.** Open 4’s status list. Poisoned shows its text, source, save and timing. The player resolves the save before any recurring damage, then keeps or clears the effect. Nothing expires because someone moved a token, reloaded or changed maps.

## At the table

| Surface | What belongs there |
| --- | --- |
| Map | Persistent number badge, thin HP bar and a short row of status icons. Show a stack count above one and collapse overflow into a +N badge. Keep the art and neighboring hexes readable. |
| Selected token | Show exact current/max HP, temporary HP if present, Armor, Evasion, wounds taken and maximum slots and all status names. Offer Damage, Heal, Set, Add status and Undo. Allow direct number edits for house rules. |
| Status detail | Hover or focus a name in the panel for the full rules. Tap to pin the card. Include source, duration, save or condition and the next action, so a player can resolve it without opening another app. |
| Multiple tokens | Show the selected count, mixed values and affected names. Support applying a preset, numbering, adding or clearing a status and previewing damage per target. Skip ineligible targets with an explanation. |
| Extension panel | Follow selection by default. Allow a player to pin their own token while targeting others. Keep search, recent statuses, favorites, preset management and imports here. |

A setting can keep exact numbers visible on the map for groups that prefer a denser display. Collapsing information for readability never changes who can inspect it. No roll or edit should depend on a right-click, a mouse wheel or hover.

## What to reuse from Grimoire

The local project at revision `10c9d9d` already has most of the vocabulary and transfer formats. Keep this import boundary small and test it against real exports. No Grimoire changes are required for the first playtest.

| Input | Hexigraph behavior |
| --- | --- |
| Character JSON or bundle | Read a bare character or the `character` wrapper. Offer `attachedNpcs` as separate presets and `attachedStatuses` as definitions when present. Preview the result before binding a token. |
| PC | Match Grimoire’s effective stats, including active attribute and direct stat modifiers. Offer fresh or current HP, temporary HP and wound state. Default to two wound slots with an editable allowance for exceptions. |
| NPC | Use effective NPC stats and the authored wound allowance, including zero. Each placement starts independent. Never share HP by art, name or template ID. |
| Single status or full compendium | Accept Grimoire v1 `status` and `status-compendium` JSON. Preview additions and conflicts. Map by source ID when reliable and flag same-name differences. Keep a campaign ID because seeded IDs can differ between installations. |
| Reimport | Show a diff. Update presets for future use by default. Require an explicit choice to change a live token. Preserve damage, wounds, numbering and ongoing effects. Never silently refill a damaged token. |

Import only the fields needed for play. Skip sheet CSS, portraits, private notes and other unrelated data. The Grimoire GM Screen keeps applied statuses on panels, so a character export supplies definitions and cannot reconstruct that panel’s active effects. Any bookkeeping done in Grimoire after the import remains independent.

**Grimoire references** — [export format](https://github.com/Hirokizante/Grimoire/blob/10c9d9df3c1c6c336eb38198d2c38d06cd8b9e10/src/lib/exportImport.ts), [status transfer](https://github.com/Hirokizante/Grimoire/blob/10c9d9df3c1c6c336eb38198d2c38d06cd8b9e10/src/lib/statusTransfer.ts), [effective stats](https://github.com/Hirokizante/Grimoire/blob/10c9d9df3c1c6c336eb38198d2c38d06cd8b9e10/src/lib/abilityModifiers.ts), [GM Screen](https://github.com/Hirokizante/Grimoire/blob/10c9d9df3c1c6c336eb38198d2c38d06cd8b9e10/docs/gm-screen.md) and [wound handling](https://github.com/Hirokizante/Grimoire/blob/10c9d9df3c1c6c336eb38198d2c38d06cd8b9e10/src/lib/mortalWounds.ts). Links point to the reviewed revision of Grimoire.

## Statuses that work at DVG scale

**Separate the rule from its application.** The compendium holds the name, icon, full text and search tags. Each application records the source ability or token, duration type, stack count, remaining and original rounds when relevant, and optional save, DC or condition. A short custom note can specify the caster’s actual damage formula. For example, **Corrosion ×3 · 2 rounds** can lose one stack and still have two rounds left. Corrosion is an illustrative house rule.

Type a few letters to search names and aliases, then narrow by tag or source sheet. Put pinned and recently used entries first. Offer **Create and apply** when the search misses. Anyone can name a new effect, choose an icon and add rules text during play. Give the GM **Save to compendium** on the resulting card. Editing an instance should never rewrite every copy.

| Duration | Manual reminder and control |
| --- | --- |
| Quick | Clear at the end of the affected character’s next turn. |
| Persistent | Show the end-of-turn save and the recurring effect in resolution order. Offer Keep or Clear. |
| Countdown | Tick rounds independently of stacks. At one round, offer Resolve final effect and clear. |
| Permanent | Lasts through the conflict. Include it in an explicit end-of-conflict review. |
| Conditional | Show the condition. Allow inactive and active states so it can resume without re-entry. |

**Reapplication.** The local Divergence SRD (Status Conditions, lines 327–353) favors the stronger effect and permits refreshing duration. Offer Refresh for a nearly spent countdown, leave an identical duplicate alone, and show both versions when potency depends on wording. Keep **Add stack** and **Replace** explicit. Do not infer power from prose. Effects such as Stunned can remind the player of an Evasion change without silently overwriting the original number.

**Damage.** The normal field takes damage **after Armor and Resistance, before temporary HP**. The optional calculator takes raw damage, offers an Armor roll of one d6 per point or a manual result, supports bypassing Armor, then halves the remainder for Resistance, rounding down. Show each step and reuse the previewed roll on confirmation. In either path, absorb temporary HP once, then spend HP. On zero, consume an available wound slot, refill and continue with excess damage. Repeat for massive hits, stopping at zero when no slot remains. Distinguish a knocked-out PC from a downed NPC. Store a pending wound or choose a named one. A condition cleanse cannot remove wounds. Provide **Set HP** for direct corrections without replaying damage. See [Grimoire’s damage sequence](https://github.com/Hirokizante/Grimoire/blob/10c9d9df3c1c6c336eb38198d2c38d06cd8b9e10/src/store/gmScreenStore.ts) and [play rules](https://github.com/Hirokizante/Grimoire/blob/10c9d9df3c1c6c336eb38198d2c38d06cd8b9e10/docs/features.md).

## Changing maps without starting over

**New scene, same setup.** Ship the five fields as part of Hexigraph. Keep reusable PC and NPC presets available between maps. The GM should never have to create a bar, choose its color or label an Armor field in a new scene.

**Carry Party.** Before switching, select the travelers and capture their names, persistent character IDs, vitals, wounds and applied effects. Record the time and source scene. After switching, select the destination tokens and review suggested matches. Match by known IDs first. For missing or ambiguous matches, ask for a mapping or allow Skip. Show before and after values, flag destination data that would be overwritten, and apply only confirmed matches. Preserve the source scene as a snapshot. A later visit must offer a fresh transfer, since the two copies do not track one another.

A map change can happen mid-fight. Keep countdowns intact and preserve a source label if its token stayed behind. An explicit **End conflict** review can offer HP restoration and status cleanup separately. Leave Mortal Wounds in place until cleared. Retain the last transfer locally until the destination confirms success, with JSON export for a different browser or device.

## Technical feasibility

[Owl Trackers](https://extensions.owlbear.rodeo/owl-trackers) demonstrates token editing and inline arithmetic. [Marked!](https://extensions.owlbear.rodeo/marked) demonstrates shared custom labels. [Tooltips](https://extensions.owlbear.rodeo/tooltips) demonstrates a dedicated inspection mode. Hexigraph earns its place by connecting those interactions to Grimoire imports, batch setup, DVG duration rules and wound spillover.

**Build and install.** Use React, TypeScript and Vite to match Grimoire, plus the [Owlbear Rodeo SDK](https://github.com/owlbear-rodeo/sdk). A [manifest](https://docs.owlbear.rodeo/extensions/reference/manifest/) declares the background page and action panel. Host the static build at a [reachable HTTPS address](https://docs.owlbear.rodeo/extensions/tutorial-sharing-your-extension/hosting-your-extension/), then [install its manifest and enable it in the room](https://docs.owlbear.rodeo/extensions/tutorial-hello-world/install-your-extension/). A separate application server and public store submission are unnecessary for this playtest.

| Data | Proposed home | Why |
| --- | --- | --- |
| DVG layout, built-in statuses and icon pack | Extension build | Same defaults in every scene and room. |
| Shared display preferences and active catalog revision | [Room metadata](https://docs.owlbear.rodeo/extensions/apis/room/) | Survives a scene switch in the same room. All extensions together must stay below 16 kB. |
| Imported catalog, presets, party transfer and backups | GM browser storage, with JSON export and restore | Reusable on the same browser. Test embedded storage on the group’s browsers. Clearing site data or changing devices requires a backup. |
| Public status definitions | [Scene metadata](https://docs.owlbear.rodeo/extensions/apis/scene/) for the compact definitions in use | Publish each referenced version once so late joiners have the same rules. Keep a short fallback name on the token. Carry referenced definitions to new scenes. |
| Live values, faction or template, number and status instances | [Token metadata](https://docs.owlbear.rodeo/extensions/tutorial-initiative-tracker/implement-the-context-menu-item/) | Saved in the scene and synchronized to everyone. Namespace and version each record. Avoid embedding full sheets or secrets. |
| Badge graphics | [Local items](https://docs.owlbear.rodeo/extensions/apis/scene/local/) attached to each token | Rebuild per viewer on load, reconnect or scene switch. Their disappearance never loses encounter data. |

**Sizing check.** Serializing just the names, emoji and descriptions of [Grimoire’s ten seed statuses](https://github.com/Hirokizante/Grimoire/blob/10c9d9df3c1c6c336eb38198d2c38d06cd8b9e10/src/constants/statuses.ts) produced 1,662 UTF-8 bytes. Repeating that set ten times in one compact JSON array produced 16,611 bytes, already over the room limit before IDs, tags or user artwork. The test used repeated seed data. Actual campaign sizes will vary.

**Sharing a large library.** The GM imports once and makes the public catalog available to players. A player can also load their own sheet and apply its effects without publishing the entire sheet. When a client lacks its revision, request a compact text and icon-key copy from the GM background page in numbered chunks below the [16 KB broadcast limit](https://docs.owlbear.rodeo/extensions/apis/broadcast/). Cache by campaign and revision. Verify completeness and retry missing chunks. Broadcasts are temporary, so the scene still needs its active descriptions. Keep one-offs readable even without a full catalog. Start with emoji and [Grimoire pack keys](https://github.com/Hirokizante/Grimoire/blob/10c9d9df3c1c6c336eb38198d2c38d06cd8b9e10/src/constants/statusIcons.ts), fall back to initials for unsupported custom images, and flag substitutions at import. Test custom artwork separately before promising exact fidelity.

**Map interaction.** Use [selection](https://docs.owlbear.rodeo/extensions/apis/player/) and a [context-menu embed](https://docs.owlbear.rodeo/extensions/apis/context-menu/) for fast edits. Use [attachment and hit-detection settings](https://docs.owlbear.rodeo/extensions/reference/items/item/) so overlays follow their parent without intercepting drags. Test scaling, rotation and fog before relying on this behavior. The [tool API](https://docs.owlbear.rodeo/extensions/apis/tool/) documents pointer movement for active modes. Offer full tooltips in the panel and a dedicated Inspect mode for map hover. Always-on hover over individual badges in the ordinary Move tool remains unverified.

**Shared editing.** Allow Character Update and disable Owner Only in [room permissions](https://docs.owlbear.rodeo/docs/permissions/) for unrestricted direct editing. This also broadens who can move characters. Respect stricter rooms and explain read-only controls. Never publish a player-facing list of every hidden enemy. Verify visibility from a player account, including fog, before enabling any roster view.

**Conflicting edits.** For example, if one player applies Poisoned while another heals the same target, both results should remain. Use the [items API](https://docs.owlbear.rodeo/extensions/apis/scene/items/) with fresh item IDs, a revision and an operation ID. Recheck previews before committing and invalidate stale undo actions. The [SDK update implementation](https://github.com/owlbear-rodeo/sdk/blob/main/src/api/scene/SceneItemsApi.ts) can send the entire changed metadata field. Revision checks alone cannot prevent truly simultaneous writes. If testing loses an update, serialize edits through one designated GM background page with acknowledgements and duplicate detection. Report pending or rejected edits visibly if that connection drops.

## Build order and acceptance tests

| Stage | Deliverable | Pass condition |
| --- | --- | --- |
| 1 · Two-browser experiment | One token, one effect and one damage control in a private test room | GM and player can edit, reconnect and move the token. Concurrent changes both survive or a visible conflict is raised. Hidden tokens leave no visible badges or roster entries. |
| 2 · Replace Owl Trackers | Presets, bulk setup, stable numbering, vitals, damage preview, correction and undo | Configure six identical NPCs in one batch on a fresh scene. Delete 2 and retain 4. Check exact-zero, spillover across two wounds, no wound slots, temporary HP and a custom one-slot PC. |
| 3 · Run a status-heavy fight | Grimoire imports, searchable rules, independent counters, create-now and GM-save workflow | A late joiner sees the same text. A player applies one effect to three targets, edits stacks without changing rounds, and handles a duplicate without losing the stronger version. |
| 4 · Change maps | Carry Party, reviewed mappings, backup and restore | Move a wounded party with active effects to a second scene, skip an ambiguous match and reload. No values reset, duplicate or leak to unrelated tokens. |

For a stress test, try 40 tokens, eight effects per token and a 500-entry synthetic catalog. Those are proposed test loads. Measure search responsiveness, drag smoothness and join time on the slowest player device. If icons interfere with play, collapse them sooner and keep full details one tap away.

**Scope boundary.** Leave initiative, automated expiration, ability execution, death saves, GM secrets and bidirectional Grimoire synchronization for later decisions. The first release succeeds when the group can retire Owl Trackers and run a real DVG encounter without maintaining duplicate combat values.

**Evidence status.** Based on official SDK documentation, extension listings, local Grimoire source and the sizing check. No extension has been deployed or tested in a live multiplayer room.
