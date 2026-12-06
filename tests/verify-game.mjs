// Soulforge Stage 1 — pure game-logic verifier.
// Run: node tests/verify-game.mjs
// No network, no PocketBase: checks craft, quality, stats, and battle
// against the numbers in the Stage 1 design document.
import {
  ITEM_DEFS,
  QUALITIES,
  CRAFT_FAIL_CHANCE,
  rollQuality,
  craftRoll,
  scaledStats,
  totalStats,
  PLAYER_BASE_HP,
  EMBER_SLIME,
  calcDamage,
  skillDamage,
  createBattle,
  takeTurn,
  rollDrop,
} from '../src/lib/game.js'

let passed = 0
let failed = 0
function check(name, cond, detail = '') {
  if (cond) {
    passed++
    console.log(`PASS ${name}`)
  } else {
    failed++
    console.log(`FAIL ${name} ${detail}`)
  }
}

// --- recipes and items match the design doc ---
check('5 item defs', ITEM_DEFS.length === 5, `got ${ITEM_DEFS.length}`)
check(
  'item names',
  ITEM_DEFS.map((d) => d.name).join(',') ===
    'Iron Sword,Ember Blade,Hide Armor,Ember Charm,Iron Shield',
)
const ironSword = ITEM_DEFS.find((d) => d.name === 'Iron Sword')
check('Iron Sword recipe is 2x Iron Ore', ironSword.recipe['Iron Ore'] === 2)
check('Iron Sword base ATK 12, skill Slash', ironSword.base.atk === 12 && ironSword.skill === 'Slash')
const emberBlade = ITEM_DEFS.find((d) => d.name === 'Ember Blade')
check(
  'Ember Blade base ATK 18 Crit 5, skill Fire Slash',
  emberBlade.base.atk === 18 && emberBlade.base.crit === 5 && emberBlade.skill === 'Fire Slash',
)

// --- quality chances sum to 1 and tiers are as designed ---
const chanceSum = QUALITIES.reduce((a, q) => a + q.chance, 0)
check('quality chances sum to 1', Math.abs(chanceSum - 1) < 1e-9, `sum=${chanceSum}`)
check('quality tiers 60/25/12/3', QUALITIES.map((q) => q.chance).join(',') === '0.6,0.25,0.12,0.03')
check('rollQuality(0.0) is Normal', rollQuality(0.0) === 'Normal')
check('rollQuality(0.7) is Rare', rollQuality(0.7) === 'Rare')
check('rollQuality(0.9) is Epic', rollQuality(0.9) === 'Epic')
check('rollQuality(0.99) is Legendary', rollQuality(0.99) === 'Legendary')
check('craft fail chance is 10%', CRAFT_FAIL_CHANCE === 0.1)
check('craftRoll(0.05) fails', craftRoll(0.05).failed === true)
check('craftRoll(0.5) succeeds', craftRoll(0.5).failed === false)

// --- scaled stats ---
const rareSword = scaledStats(ironSword, 'Rare')
check('Rare Iron Sword ATK 15 (12 x 1.25)', rareSword.atk === 15, `got ${rareSword.atk}`)
const legBlade = scaledStats(emberBlade, 'Legendary')
check('Legendary Ember Blade ATK 36 Crit 10', legBlade.atk === 36 && legBlade.crit === 10, JSON.stringify(legBlade))

// --- total stats are the sum of equipped items only ---
const totals = totalStats([
  { atk: 12, def: 0, hp: 0, crit: 0 },
  { atk: 0, def: 10, hp: 20, crit: 0 },
  { atk: 5, def: 0, hp: 0, crit: 5 },
])
check('total stats sum of gear', totals.atk === 17 && totals.def === 10 && totals.hp === 20 && totals.crit === 5, JSON.stringify(totals))
check('no gear means zero stats', totalStats([]).atk === 0 && totalStats([]).def === 0)

// --- damage formula ---
check('damage = ATK - DEF, min 1', calcDamage(12, 0) === 12 && calcDamage(3, 10) === 1)
check('Slash is 1.5x ATK', skillDamage('Slash', 12, 0) === 18)
check('Fire Slash is 2x ATK', skillDamage('Fire Slash', 18, 0) === 36)
check('unknown skill returns null', skillDamage('Nope', 12, 0) === null)

// --- battle vs Ember Slime (HP 60, ATK 8) ---
const b = createBattle({ atk: 12, def: 0, hp: 0, crit: 0 })
check('battle starts: player HP 100, slime HP 60', b.playerMaxHp === 100 && b.enemyHp === 60, `player ${b.playerMaxHp}, slime ${b.enemyHp}`)
check('player base HP placeholder is 100', PLAYER_BASE_HP === 100)
check('slime ATK 8', EMBER_SLIME.atk === 8)
// Attack: player deals 12, slime counterattacks for 8.
takeTurn(b, { atk: 12, def: 0, hp: 0, crit: 0 }, { type: 'attack' }, 0.99)
check('after 1 attack: slime 48, player 92', b.enemyHp === 48 && b.playerHp === 92, `slime ${b.enemyHp}, player ${b.playerHp}`)
// Slash: 18 damage, slime 30, player 84.
takeTurn(b, { atk: 12, def: 0, hp: 0, crit: 0 }, { type: 'skill', skill: 'Slash' }, 0.99)
check('after Slash: slime 30, player 84', b.enemyHp === 30 && b.playerHp === 84, `slime ${b.enemyHp}, player ${b.playerHp}`)
// Defend halves the next hit: slime deals 4.
takeTurn(b, { atk: 12, def: 0, hp: 0, crit: 0 }, { type: 'defend' }, 0.99)
check('after Defend: player 80 (hit halved to 4)', b.playerHp === 80, `player ${b.playerHp}`)
// Finish the slime: 12 + 12 + 18 = 42 damage over 3 turns, player takes 8 + 8 = 16.
takeTurn(b, { atk: 12, def: 0, hp: 0, crit: 0 }, { type: 'attack' }, 0.99)
takeTurn(b, { atk: 12, def: 0, hp: 0, crit: 0 }, { type: 'attack' }, 0.99)
takeTurn(b, { atk: 12, def: 0, hp: 0, crit: 0 }, { type: 'skill', skill: 'Slash' }, 0.99)
check('battle won, slime 0 HP', b.over === true && b.won === true && b.enemyHp === 0)
check('player survived with 64 HP', b.playerHp === 64, `player ${b.playerHp}`)
// Crit doubles damage.
const bc = createBattle({ atk: 12, def: 0, hp: 0, crit: 100 })
takeTurn(bc, { atk: 12, def: 0, hp: 0, crit: 100 }, { type: 'attack' }, 0.01)
check('100% crit attack deals 24', bc.enemyHp === 36, `slime ${bc.enemyHp}`)
// Drop roll.
check('drop roll 0.1 gives Ember Crystal', rollDrop(0.1) === 'Ember Crystal')
check('drop roll 0.9 gives nothing', rollDrop(0.9) === null)

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
