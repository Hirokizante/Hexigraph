# Two-browser playtest

For [issue #2](https://github.com/Hirokizante/Hexigraph/issues/2), use a GM and at least one player in the same private Owlbear room. Allow 15–20 minutes. Use disposable tokens and keep the room invite out of screenshots and public reports.

**Playtest status** — The GM reported the expected results in a session with two players. Only the [simultaneous edit](#simultaneous-edit-for-plan-02) remains untested. See the [session results](#results).

## Before you start

1. The GM adds `https://hirokizante.github.io/Hexigraph/manifest.json` to their [profile](https://docs.owlbear.rodeo/extensions/tutorial-hello-world/install-your-extension/), enables Hexigraph in a private room and invites the player. Use two separate browser profiles or devices. Verify the second person has the **Player** role.
2. Open a clear scene without fog, lights or walls. Have the GM place **Scout** and the player place **Sentry**, both images on the Character layer. Allow player character creation for setup if needed. Prepare a second empty scene.
3. Set **Character Update on** and **Owner Only off** for this test. This also lets players move other people’s characters. Restore the original permissions afterward.
4. Both people select Scout and open Hexigraph. Check the toolbar icon and panel. If either panel says **Demo**, stop and reopen it from the room toolbar. The [standalone Bandit](https://hirokizante.github.io/Hexigraph/) has independent, temporary values.

## Run together

Compare both screens after each step. Record any point where Owlbear prevents selection or removes it automatically.

| Check | Action | Expected result |
| --- | --- | --- |
| Track and edit | GM starts tracking Scout at 7/30 HP, zero temp HP, 0/1 wounds. Player uses Edit to set Armor to 2. | Both see the same values. |
| Heal and undo | Player heals 5. GM adds Poisoned with 1 stack and 2 rounds, then uses Undo. | Both see 12/30 and Poisoned, then 12/30 without Poisoned. The player’s earlier undo cannot roll back the GM’s status. |
| Persist | Add Poisoned again. Move, rotate and scale Scout. Close and reopen both panels. Each person reloads and rejoins, then reselects Scout. | Both still see 12/30, Armor 2 and Poisoned ×1 with 2 rounds. |
| Stale preview | Player previews 3 damage, then selects Sentry. Repeat on Scout while GM turns Character Update off. | Neither character takes damage. The preview clears or the edit is rejected. |
| Update off | Try selecting each character as player. | Read only for both when selectable. GM can still edit. Record if the host prevents inspection. |
| Owner Only | Turn Character Update and Owner Only on. Try both tokens as player. | Scout is read only. Player can edit Sentry, which they created. Turn Owner Only off and verify the player can edit Scout again. |
| Hide and reveal | Player keeps Scout selected. GM hides Scout. Reopen the panel while hidden, then reveal and reselect. | No name, values, effects or controls while hidden. Values return on reveal. |
| Fog | Repeat with a drawn patch over Scout, then separately fill the scene. Try revealing just Scout, then remove all fog. | No concealed data, even with a stale selection. The player panel can remain paused until **all** fog is removed. |
| Change scene | With Scout selected, GM opens the empty scene. Return and reselect. | Neither panel retains the previous target on the empty scene. Scout’s saved state returns on the original scene. |

The installed SDK exposes fog fill and scene items without a per-player test for fog at a token. Hexigraph pauses player inspection across the scene when it detects fill, fog-layer items, walls or lights. A host or third-party effect may obscure a character without reporting those signals. If any information leaks, **stop testing with real campaign data**, hide the token explicitly and keep concealed encounters out of this build. Record the fog tool and exactly what remained visible.

## Simultaneous edit for [plan 02](https://github.com/Hirokizante/Hexigraph/issues/3)

1. Return to unrestricted editing with no fog. Clear Poisoned and set Scout to **7/30 HP**. Confirm the same baseline on both screens before each attempt.
2. GM prepares **Heal 5**. Player prepares **Poisoned, 1 stack, 2 rounds**. On a spoken countdown, click **Apply healing** and **Save** together.
3. Before retrying or undoing, capture both panels and any warning verbatim. Wait for updates to settle, reload both rooms and reselect Scout. Record both results. **12/30 with Poisoned** means both changes survived. **7/30 with Poisoned** lost the heal. **12/30 without Poisoned** lost the status. Note any visible rejection, cleared form, divergent results or silent loss.
4. Repeat three times total, swapping roles for the last attempt. If an edit goes missing, keep the evidence before resetting. A clean run cannot rule out future conflicts.

## Results

**Verified 2026-12-28** on the [hosted build](https://hirokizante.github.io/Hexigraph/) in Chromium. The manifest returned HTTP 200 with cross-origin access. The panel, SVG icon, script, stylesheet and font loaded. Bandit damage, undo and reset passed. Simulated SDK checks covered editing, reopening, permission changes, stale selections, hiding, fog and a scene switch during a save.

**Live Owlbear session** — The GM reported that all checks except the simultaneous edit ran with the expected results. This covers shared editing and undo, movement, reopening, reconnecting, scene changes, permission modes, stale previews, hiding, fog and reveal. The report is a summary from the table. No screenshots or logs were supplied.

| Role | Browser |
| --- | --- |
| GM | Ardia 0.2.51 (155) |
| Player 1 | Chrome 159.0.8154.113 |
| Player 2 | Firefox 162.0.2 |

**Deferred** — The table did not run the simultaneous heal and Poisoned check. Whether both writes survive is unknown. Run it before deciding whether [issue #3](https://github.com/Hirokizante/Hexigraph/issues/3) needs a GM to coordinate edits. Until then, take turns editing the same character.

### Follow-up session

```text
Date/time and time zone, GM and player browser versions, devices, build URL

Attempt | Who healed | GM before reload | Player before reload | GM after reload | Player after reload | Warnings and evidence
1       | GM         |                  |                      |                 |                     |
2       | GM         |                  |                      |                 |                     |
3       | Player     |                  |                      |                 |                     |
```
