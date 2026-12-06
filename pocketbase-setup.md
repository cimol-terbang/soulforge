# Setup PocketBase — Soulforge Stage 1

Server: https://db.haotian.my.id

Collections below were created via the Admin API (superuser). This file is
the record + guide for recreating them on another PocketBase.

## 1. `users` (auth — already existed)

Shared with Cultivation RPG: `username` field (unique) and identity fields
`["email", "username"]`. Soulforge uses the same users collection, so a
player registered in Cultivation RPG can log into Soulforge with the same
account — but each game keeps its own character collection.

## 2. `sf_characters` (base)

- Collection ID: `pbc_351576779`

| Field | Type | Notes |
| --- | --- | --- |
| `user` | relation → `users`, maxSelect 1, required, cascadeDelete | Owner |
| `name` | text, min 2, max 30, required | Character name |
| `equippedWeapon` | text | Item record id, or empty |
| `equippedArmor` | text | Item record id, or empty |
| `equippedOffhand` | text | Item record id, or empty |
| `equippedAccessory` | text | Item record id, or empty |

- Unique index: `CREATE UNIQUE INDEX idx_sf_characters_user_unique ON sf_characters (user)` — one character per user.
- Rules: `listRule` / `viewRule`: `@request.auth.id != ''` (any logged-in
  player can list Forge Hall names); `createRule`:
  `@request.auth.id != '' && user = @request.auth.id`; `updateRule` /
  `deleteRule`: `user = @request.auth.id`.

## 3. `sf_items` (base)

- Collection ID: `pbc_892456110`

| Field | Type | Notes |
| --- | --- | --- |
| `user` | relation → `users`, maxSelect 1, required, cascadeDelete | Owner |
| `name` | text, required | e.g. Iron Sword |
| `slot` | select, required | Weapon, Armor, Off-hand, Accessory |
| `quality` | select, required | Normal, Rare, Epic, Legendary |
| `atk` / `def` / `hp` / `crit` | number, int, not required | Stats on the item (0 is a valid value — PocketBase rejects 0 on a required number field, so these must stay optional) |
| `skill` | text | Skill name, or empty |

- Rules (owner-only): list/view/update/delete `user = @request.auth.id`;
  create `@request.auth.id != '' && user = @request.auth.id`.

## 4. `sf_materials` (base)

- Collection ID: `pbc_4076425928`

| Field | Type | Notes |
| --- | --- | --- |
| `user` | relation → `users`, maxSelect 1, required, cascadeDelete | Owner |
| `type` | select, required | Iron Ore, Ember Crystal, Beast Hide |
| `quantity` | number, int, min 0, required | Amount owned |

- Unique index: `CREATE UNIQUE INDEX idx_sf_materials_user_type ON sf_materials (user, type)` — one row per material type per user.
- Rules: owner-only, same pattern as `sf_items`.
