# Soulforge — Stage 1 (Vue + PocketBase)

Crafting-focused browser RPG, in English. Inspired by Overgeared / Satisfy.

> Your build is your gear.

No classes, no jobs, no stat points. Stats and skills live on the crafted
item itself. Change your gear, change your build.

## Stage 1 — what is built

- Auth: username is the main identity, email optional (placeholder
  `<username>@noemail.local` when empty, like Cultivation RPG). Register
  creates the account and one character in a single flow.
- Gather: mine 1x Iron Ore per action. Ember Crystal and Beast Hide come
  from enemy drops.
- Craft: 5 recipes, 5 items (Iron Sword, Ember Blade, Hide Armor,
  Ember Charm, Iron Shield). Craft can fail (10% placeholder) and quality
  is random: Normal 60%, Rare 25%, Epic 12%, Legendary 3% (placeholders).
- Equipment: 4 slots (Weapon, Armor, Off-hand, Accessory). Character stats
  are the sum of equipped items only. A slot holds one item; equipping a
  second item in an occupied slot is blocked until the first is unequipped.
- Skills: attached to items. Slash (Iron Sword), Fire Slash (Ember Blade),
  Guard (Iron Shield). A skill is only usable while its item is equipped.
- Skill transfer: move a skill from one item to another item in the same
  slot. Transfer is FREE in Stage 1 — clearly labelled a placeholder,
  because the cost is undecided.
- Turn-based battle: test battle against the Ember Slime (HP 60, ATK 8).
  Player moves first. Actions: Attack, Skill, Defend. Damage = ATK − DEF,
  minimum 1. Win drops 1x Ember Crystal 50% of the time (placeholder).
  Player HP is 100 base + HP from gear (Stage 1 placeholder — the design
  gives no base HP).
- Melt Down: melt an unwanted item to get back 1 material of its main type
  (placeholder return rate). Equipped items must be unequipped first.
- Save: everything is stored in PocketBase, not localStorage.
- Forge Hall: list of registered characters from PocketBase. Stage 1
  presence is a list, not live real-time tracking.

## What is NOT built (Stage 2+)

Trading, set bonuses, bosses, quests, story, hidden recipes, party battle,
shared enemies.

## Placeholder numbers (not final balance)

Craft failure 10%, quality 60/25/12/3, Ember Crystal drop 50%, player base
HP 100, skill multipliers (Slash 1.5x, Fire Slash 2x), Defend halves the
next hit. All are in `src/lib/game.js` and marked as placeholders.

## Run locally

```bash
npm install
cp .env.example .env   # optional, default already points to https://db.haotian.my.id
npm run dev            # http://localhost:5173
npm run build          # production build to dist/
npm run preview        # check the built app
```

## Tests

```bash
node tests/verify-game.mjs   # pure game-logic checks (craft, quality, stats, battle)
```

## Env

| Variable | Value |
| --- | --- |
| `VITE_POCKETBASE_URL` | PocketBase URL, default `https://db.haotian.my.id` |

Never put superuser credentials in the frontend or in a committed `.env`.
Auth always uses a normal user account.

## Setup PocketBase

Collections are created on https://db.haotian.my.id (see
[pocketbase-setup.md](pocketbase-setup.md)): `sf_characters`,
`sf_items`, `sf_materials`. Items and materials are owner-only; characters
can be listed by any logged-in player (Forge Hall names only) but only the
owner can update or delete their own character.
