# Hexigraph

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

React, TypeScript, Vite and the Owlbear Rodeo SDK, as proposed in [Hexigraph Proposal](Hexigraph-Proposal.md).

## Users and purpose

Divergence players and GMs need to inspect a target and resolve a hit during online combat. Everyone can see the numbers and effects on visible combatants. Room permissions govern who can edit them.

## Operating context

Grimoire prepares sheets and encounters. Hexigraph owns live values during play. The intended handoff is a one-time import. Each token keeps independent state even when several enemies share a name or artwork.

## Product principles

- Preview final damage after mitigation, including temporary HP, Mortal Wounds and spillover.
- Keep stacks separate from rounds. Players decide when effects advance or end.
- Give identical NPCs stable numbers. Make a fresh encounter quick to set up.
- Make every action available by tap and keyboard without requiring hover.

## Evidence and scope

The [proposal](Hexigraph-Proposal.md) records the planned workflows and acceptance scenarios. The [README](README.md) tracks implemented features and limitations. The standalone Bandit demonstration lets players try the compact inspector outside a room.
