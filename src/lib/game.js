// Soulforge Stage 1 — pure game logic.
// All numbers here are PLACEHOLDERS from the Stage 1 design document,
// not final balance. Craft failure, quality chances, damage and drops
// are explicitly undecided / placeholder until play-tested.

export const MATERIALS = ['Iron Ore', 'Ember Crystal', 'Beast Hide']

export const SLOTS = ['Weapon', 'Armor', 'Off-hand', 'Accessory']

export const SLOT_FIELD = {
  Weapon: 'equippedWeapon',
  Armor: 'equippedArmor',
  'Off-hand': 'equippedOffhand',
  Accessory: 'equippedAccessory',
}

// Quality tiers: placeholder chances 60 / 25 / 12 / 3.
export const QUALITIES = [
  { name: 'Normal', mult: 1, chance: 0.6 },
  { name: 'Rare', mult: 1.25, chance: 0.25 },
  { name: 'Epic', mult: 1.5, chance: 0.12 },
  { name: 'Legendary', mult: 2, chance: 0.03 },
]

// Placeholder: 10% of crafts fail and the materials are lost.
export const CRAFT_FAIL_CHANCE = 0.1

export const SKILLS = {
  Slash: { mult: 1.5, desc: 'A sharp slash: 1.5x ATK damage.' },
  'Fire Slash': { mult: 2, desc: 'A burning slash: 2x ATK damage.' },
  Guard: {
    mult: 0,
    desc: 'Brace for the next hit: take 50% damage from the next attack.',
  },
}

// Item definitions from the Stage 1 design document (Normal quality).
export const ITEM_DEFS = [
  {
    name: 'Iron Sword',
    slot: 'Weapon',
    recipe: { 'Iron Ore': 2 },
    base: { atk: 12, def: 0, hp: 0, crit: 0 },
    skill: 'Slash',
  },
  {
    name: 'Ember Blade',
    slot: 'Weapon',
    recipe: { 'Iron Ore': 2, 'Ember Crystal': 1 },
    base: { atk: 18, def: 0, hp: 0, crit: 5 },
    skill: 'Fire Slash',
  },
  {
    name: 'Hide Armor',
    slot: 'Armor',
    recipe: { 'Beast Hide': 2 },
    base: { atk: 0, def: 10, hp: 20, crit: 0 },
    skill: '',
  },
  {
    name: 'Ember Charm',
    slot: 'Accessory',
    recipe: { 'Ember Crystal': 1 },
    base: { atk: 5, def: 0, hp: 0, crit: 5 },
    skill: '',
  },
  {
    name: 'Iron Shield',
    slot: 'Off-hand',
    recipe: { 'Iron Ore': 2, 'Beast Hide': 1 },
    base: { atk: 0, def: 12, hp: 10, crit: 0 },
    skill: 'Guard',
  },
]

// Melting an unwanted item returns 1 material of its main type (placeholder).
export const MELT_RETURN = {
  'Iron Sword': 'Iron Ore',
  'Iron Shield': 'Iron Ore',
  'Ember Blade': 'Ember Crystal',
  'Ember Charm': 'Ember Crystal',
  'Hide Armor': 'Beast Hide',
}

export function rollQuality(rand = Math.random()) {
  let acc = 0
  for (const q of QUALITIES) {
    acc += q.chance
    if (rand < acc) return q.name
  }
  return 'Normal'
}

export function qualityMult(quality) {
  return QUALITIES.find((q) => q.name === quality)?.mult ?? 1
}

// One craft attempt: 10% fail (materials lost), otherwise a quality roll.
export function craftRoll(rand = Math.random()) {
  if (rand < CRAFT_FAIL_CHANCE) return { failed: true, quality: null }
  return { failed: false, quality: rollQuality(Math.random()) }
}

// Scale base stats by quality multiplier. Crit rounds to a whole number.
export function scaledStats(def, quality) {
  const mult = qualityMult(quality)
  return {
    atk: Math.round(def.base.atk * mult),
    def: Math.round(def.base.def * mult),
    hp: Math.round(def.base.hp * mult),
    crit: Math.round(def.base.crit * mult),
  }
}

// Character stats are the SUM of equipped items only. No base stats,
// no stat points — the build is the gear.
export function totalStats(equippedItems) {
  const total = { atk: 0, def: 0, hp: 0, crit: 0 }
  for (const item of equippedItems) {
    total.atk += item.atk ?? 0
    total.def += item.def ?? 0
    total.hp += item.hp ?? 0
    total.crit += item.crit ?? 0
  }
  return total
}

// Placeholder: player HP is 100 base + HP from gear. The design doc gives
// no base HP (a character with no gear would have 0 HP), so 100 is the
// explicit Stage 1 placeholder to make battles playable at all.
export const PLAYER_BASE_HP = 100

export const EMBER_SLIME = {
  name: 'Ember Slime',
  hp: 60,
  atk: 8,
  def: 0,
  drop: 'Ember Crystal',
  dropChance: 0.5,
}

export function calcDamage(atk, def) {
  return Math.max(1, atk - def)
}

export function skillDamage(skillName, atk, def) {
  const skill = SKILLS[skillName]
  if (!skill || !skill.mult) return null
  return Math.max(1, Math.round(atk * skill.mult) - def)
}

export function createBattle(stats) {
  return {
    playerMaxHp: PLAYER_BASE_HP + stats.hp,
    playerHp: PLAYER_BASE_HP + stats.hp,
    enemyMaxHp: EMBER_SLIME.hp,
    enemyHp: EMBER_SLIME.hp,
    defending: false,
    over: false,
    won: false,
    log: [`A wild ${EMBER_SLIME.name} appears! You move first.`],
  }
}

// One player turn. action: { type: 'attack' } | { type: 'skill', skill }
// | { type: 'defend' }. Returns the turn summary; mutates battle state.
// Enemy counterattacks after the player unless it was defeated.
export function takeTurn(battle, stats, action, rand = Math.random()) {
  if (battle.over) return null
  const out = { damage: 0, crit: false, enemyDamage: 0, skillUsed: '' }

  if (action.type === 'defend' || action.skill === 'Guard') {
    battle.defending = true
    out.skillUsed = 'Guard'
    battle.log.push('You brace yourself (Guard). Next hit is halved.')
  } else if (action.type === 'skill') {
    const dmg = skillDamage(action.skill, stats.atk, EMBER_SLIME.def)
    if (dmg === null) return null
    out.damage = dmg
    out.skillUsed = action.skill
    battle.enemyHp = Math.max(0, battle.enemyHp - dmg)
    battle.log.push(`You use ${action.skill} for ${dmg} damage.`)
  } else {
    let dmg = calcDamage(stats.atk, EMBER_SLIME.def)
    if (rand < (stats.crit ?? 0) / 100) {
      dmg *= 2
      out.crit = true
    }
    out.damage = dmg
    battle.enemyHp = Math.max(0, battle.enemyHp - dmg)
    battle.log.push(
      `You attack for ${dmg} damage${out.crit ? ' (CRITICAL!)' : ''}.`,
    )
  }

  if (battle.enemyHp <= 0) {
    battle.over = true
    battle.won = true
    battle.log.push(`${EMBER_SLIME.name} is defeated!`)
    return out
  }

  let enemyDmg = calcDamage(EMBER_SLIME.atk, stats.def)
  if (battle.defending) {
    enemyDmg = Math.max(1, Math.round(enemyDmg / 2))
    battle.defending = false
  }
  out.enemyDamage = enemyDmg
  battle.playerHp = Math.max(0, battle.playerHp - enemyDmg)
  battle.log.push(`${EMBER_SLIME.name} hits you for ${enemyDmg} damage.`)
  if (battle.playerHp <= 0) {
    battle.over = true
    battle.won = false
    battle.log.push('You were defeated. No penalty in Stage 1 — back to the Forge Hall.')
  }
  return out
}

// 50% placeholder drop chance on victory.
export function rollDrop(rand = Math.random()) {
  return rand < EMBER_SLIME.dropChance ? EMBER_SLIME.drop : null
}
