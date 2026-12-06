<script setup>
import { computed, onMounted, ref } from 'vue'
import { pb } from './lib/pb.js'
import {
  MATERIALS,
  SLOTS,
  SLOT_FIELD,
  ITEM_DEFS,
  MELT_RETURN,
  SKILLS,
  CRAFT_FAIL_CHANCE,
  craftRoll,
  scaledStats,
  totalStats,
  EMBER_SLIME,
  createBattle,
  takeTurn,
  rollDrop,
} from './lib/game.js'

// ---------- auth state ----------
const user = ref(pb.authStore.record)
const authMode = ref('login') // 'login' | 'register'
const identity = ref('')
const username = ref('')
const email = ref('')
const password = ref('')
const charName = ref('')
const error = ref('')
const info = ref('')
const loading = ref(false)

// ---------- game state ----------
const character = ref(null)
const materials = ref([]) // sf_materials rows
const items = ref([]) // sf_items rows
const hall = ref([]) // sf_characters rows (Forge Hall)
const tab = ref('forge') // 'forge' | 'equipment' | 'battle' | 'hall'
const battle = ref(null)
const transferSource = ref('')
const transferTarget = ref('')

function friendlyError(err) {
  const data = err?.data?.data
  if (data) {
    if (data.username) return 'Username is taken, try another one.'
    if (data.email) return 'Email is already registered, try logging in.'
    if (data.password) return 'Password must be at least 8 characters.'
    if (data.name) return 'Character name must be 2-30 characters.'
    const first = Object.values(data)[0]
    if (first?.message) return first.message
  }
  const msg = err?.data?.message || err?.message || 'Something went wrong.'
  if (/failed to authenticate/i.test(msg)) return 'Wrong username/email or password.'
  if (/already exists|already registered/i.test(msg)) return 'Account already exists, try logging in.'
  return msg
}

// ---------- auth ----------
async function handleLogin() {
  error.value = ''
  info.value = ''
  loading.value = true
  try {
    await pb.collection('users').authWithPassword(identity.value.trim(), password.value)
    user.value = pb.authStore.record
    await loadAll()
    info.value = `Welcome back, ${user.value.username || user.value.name}.`
  } catch (err) {
    error.value = friendlyError(err)
  } finally {
    loading.value = false
  }
}

async function handleRegister() {
  error.value = ''
  info.value = ''
  const name = username.value.trim()
  if (!/^[a-zA-Z0-9_]{3,30}$/.test(name)) {
    error.value = 'Username must be 3-30 characters: letters, numbers, underscore only.'
    return
  }
  if (!charName.value.trim() || charName.value.trim().length < 2) {
    error.value = 'Character name must be 2-30 characters.'
    return
  }
  loading.value = true
  try {
    const emailToUse = email.value.trim() || `${name}@noemail.local`
    await pb.collection('users').create({
      username: name,
      email: emailToUse,
      emailVisibility: Boolean(email.value.trim()),
      password: password.value,
      passwordConfirm: password.value,
      name: charName.value.trim(),
    })
    await pb.collection('users').authWithPassword(name, password.value)
    user.value = pb.authStore.record
    await createCharacter()
    await loadAll()
    info.value = `Welcome, ${character.value?.name}. Your forge awaits.`
  } catch (err) {
    error.value = friendlyError(err)
    if (pb.authStore.isValid) user.value = pb.authStore.record
  } finally {
    loading.value = false
  }
}

function logout() {
  pb.authStore.clear()
  user.value = null
  character.value = null
  materials.value = []
  items.value = []
  hall.value = []
  battle.value = null
  identity.value = ''
  username.value = ''
  email.value = ''
  password.value = ''
  charName.value = ''
  error.value = ''
  info.value = ''
}

// ---------- data ----------
async function loadAll() {
  if (!pb.authStore.isValid) return
  const uid = pb.authStore.record.id
  const [charRes, matRes, itemRes, hallRes] = await Promise.all([
    pb.collection('sf_characters').getList(1, 10, { filter: `user = "${uid}"` }),
    pb.collection('sf_materials').getList(1, 50, { filter: `user = "${uid}"` }),
    pb.collection('sf_items').getList(1, 200, { filter: `user = "${uid}"` }),
    pb.collection('sf_characters').getList(1, 50),
  ])
  character.value = charRes.items[0] ?? null
  materials.value = matRes.items
  items.value = itemRes.items
  hall.value = hallRes.items
}

async function createCharacter() {
  const created = await pb.collection('sf_characters').create({
    user: pb.authStore.record.id,
    name: charName.value.trim(),
    equippedWeapon: '',
    equippedArmor: '',
    equippedOffhand: '',
    equippedAccessory: '',
  })
  character.value = created
  return created
}

function materialQty(type) {
  return materials.value.find((m) => m.type === type)?.quantity ?? 0
}

async function addMaterial(type, qty) {
  const uid = pb.authStore.record.id
  const row = materials.value.find((m) => m.type === type)
  if (row) {
    const updated = await pb
      .collection('sf_materials')
      .update(row.id, { quantity: row.quantity + qty })
    materials.value = materials.value.map((m) => (m.id === row.id ? updated : m))
  } else {
    const created = await pb
      .collection('sf_materials')
      .create({ user: uid, type, quantity: qty })
    materials.value = [...materials.value, created]
  }
}

async function spendMaterials(recipe) {
  for (const [type, qty] of Object.entries(recipe)) {
    const row = materials.value.find((m) => m.type === type)
    if (!row || row.quantity < qty) return false
  }
  for (const [type, qty] of Object.entries(recipe)) {
    const row = materials.value.find((m) => m.type === type)
    const left = row.quantity - qty
    if (left <= 0) {
      await pb.collection('sf_materials').delete(row.id)
      materials.value = materials.value.filter((m) => m.id !== row.id)
    } else {
      const updated = await pb
        .collection('sf_materials')
        .update(row.id, { quantity: left })
      materials.value = materials.value.map((m) => (m.id === row.id ? updated : m))
    }
  }
  return true
}

function canCraft(def) {
  return Object.entries(def.recipe).every(
    ([type, qty]) => materialQty(type) >= qty,
  )
}

// ---------- computed ----------
const equippedItems = computed(() => {
  if (!character.value) return []
  const ids = [
    character.value.equippedWeapon,
    character.value.equippedArmor,
    character.value.equippedOffhand,
    character.value.equippedAccessory,
  ].filter(Boolean)
  return items.value.filter((it) => ids.includes(it.id))
})

const stats = computed(() => totalStats(equippedItems.value))

const equippedSkillNames = computed(() =>
  equippedItems.value.map((it) => it.skill).filter(Boolean),
)

const transferSources = computed(() => items.value.filter((it) => it.skill))
const transferTargets = computed(() => {
  const src = items.value.find((it) => it.id === transferSource.value)
  if (!src) return []
  return items.value.filter((it) => it.slot === src.slot && it.id !== src.id && !it.skill)
})

// ---------- forge: gather + craft ----------
async function gather() {
  error.value = ''
  loading.value = true
  try {
    await addMaterial('Iron Ore', 1)
    info.value = 'You mined 1x Iron Ore.'
  } catch (err) {
    error.value = friendlyError(err)
  } finally {
    loading.value = false
  }
}

async function craft(def) {
  error.value = ''
  info.value = ''
  if (!canCraft(def)) {
    error.value = `Not enough materials to craft ${def.name}.`
    return
  }
  loading.value = true
  try {
    await spendMaterials(def.recipe)
    const roll = craftRoll()
    if (roll.failed) {
      info.value = `Craft failed! The materials are lost. (Failure chance is a ${Math.round(CRAFT_FAIL_CHANCE * 100)}% placeholder.)`
      return
    }
    const s = scaledStats(def, roll.quality)
    const created = await pb.collection('sf_items').create({
      user: pb.authStore.record.id,
      name: def.name,
      slot: def.slot,
      quality: roll.quality,
      atk: s.atk,
      def: s.def,
      hp: s.hp,
      crit: s.crit,
      skill: def.skill,
    })
    items.value = [...items.value, created]
    info.value = `Crafted a ${roll.quality} ${def.name}! (ATK ${s.atk}, DEF ${s.def}, HP ${s.hp}, Crit ${s.crit}%)${def.skill ? ` Skill: ${def.skill}.` : ''}`
  } catch (err) {
    error.value = friendlyError(err)
  } finally {
    loading.value = false
  }
}

// ---------- equipment ----------
function isEquipped(item) {
  return equippedItems.value.some((it) => it.id === item.id)
}

function slotOccupied(slot) {
  return equippedItems.value.some((it) => it.slot === slot)
}

async function equip(item) {
  error.value = ''
  if (slotOccupied(item.slot)) {
    error.value = `The ${item.slot} slot is occupied. Unequip the current item first.`
    return
  }
  loading.value = true
  try {
    const updated = await pb
      .collection('sf_characters')
      .update(character.value.id, { [SLOT_FIELD[item.slot]]: item.id })
    character.value = updated
    info.value = `Equipped ${item.name}.`
  } catch (err) {
    error.value = friendlyError(err)
  } finally {
    loading.value = false
  }
}

async function unequip(item) {
  error.value = ''
  loading.value = true
  try {
    const updated = await pb
      .collection('sf_characters')
      .update(character.value.id, { [SLOT_FIELD[item.slot]]: '' })
    character.value = updated
    info.value = `Unequipped ${item.name}.`
  } catch (err) {
    error.value = friendlyError(err)
  } finally {
    loading.value = false
  }
}

async function meltDown(item) {
  error.value = ''
  if (isEquipped(item)) {
    error.value = 'Unequip the item before melting it down.'
    return
  }
  loading.value = true
  try {
    await pb.collection('sf_items').delete(item.id)
    items.value = items.value.filter((it) => it.id !== item.id)
    const back = MELT_RETURN[item.name]
    if (back) {
      await addMaterial(back, 1)
      info.value = `Melted down ${item.name} and got back 1x ${back}. (Placeholder return rate.)`
    } else {
      info.value = `Melted down ${item.name}.`
    }
  } catch (err) {
    error.value = friendlyError(err)
  } finally {
    loading.value = false
  }
}

async function transferSkill() {
  error.value = ''
  info.value = ''
  const src = items.value.find((it) => it.id === transferSource.value)
  const dst = items.value.find((it) => it.id === transferTarget.value)
  if (!src || !dst || !src.skill || dst.skill || src.slot !== dst.slot) {
    error.value = 'Pick a source item with a skill and a target item in the same slot with no skill.'
    return
  }
  loading.value = true
  try {
    const skill = src.skill
    const [srcUp, dstUp] = await Promise.all([
      pb.collection('sf_items').update(src.id, { skill: '' }),
      pb.collection('sf_items').update(dst.id, { skill }),
    ])
    items.value = items.value.map((it) =>
      it.id === src.id ? srcUp : it.id === dst.id ? dstUp : it,
    )
    transferSource.value = ''
    transferTarget.value = ''
    info.value = `Moved ${skill} from ${src.name} to ${dst.name}. Transfer is FREE in Stage 1 (placeholder — cost is undecided).`
  } catch (err) {
    error.value = friendlyError(err)
  } finally {
    loading.value = false
  }
}

// ---------- battle ----------
function startBattle() {
  battle.value = createBattle(stats.value)
  error.value = ''
  info.value = ''
}

async function battleTurn(action) {
  if (!battle.value || battle.value.over) return
  const before = battle.value.won
  takeTurn(battle.value, stats.value, action)
  if (battle.value.over && battle.value.won && !before) {
    const drop = rollDrop()
    if (drop) {
      try {
        await addMaterial(drop, 1)
        battle.value.log.push(`You found 1x ${drop}!`)
      } catch (err) {
        error.value = friendlyError(err)
      }
    } else {
      battle.value.log.push('No drop this time. (50% drop chance, placeholder.)')
    }
  }
}

onMounted(() => {
  if (pb.authStore.isValid) loadAll()
})
</script>

<template>
  <div class="page">
    <header class="hero">
      <div class="ornament">◆ ─── ◆ ─── ◆</div>
      <h1>SOULFORGE</h1>
      <p class="subtitle">Your build is your gear.</p>
      <div class="ornament">─ ─ ─ ─ ─ ─ ─ ─ ─</div>
    </header>

    <main class="container">
      <p v-if="error" class="alert error">{{ error }}</p>
      <p v-if="info" class="alert info">{{ info }}</p>

      <!-- ============ NOT LOGGED IN ============ -->
      <section v-if="!user" class="card">
        <div class="tabs">
          <button
            :class="['tab', { active: authMode === 'login' }]"
            @click="authMode = 'login'; error = ''; info = ''"
          >
            Log In
          </button>
          <button
            :class="['tab', { active: authMode === 'register' }]"
            @click="authMode = 'register'; error = ''; info = ''"
          >
            Register
          </button>
        </div>

        <form v-if="authMode === 'login'" @submit.prevent="handleLogin" class="form">
          <h2>Return to the Forge</h2>
          <label>
            Username or Email
            <input v-model="identity" type="text" required placeholder="e.g. Cimol" autocomplete="username" />
          </label>
          <label>
            Password
            <input v-model="password" type="password" required placeholder="Your password" autocomplete="current-password" />
          </label>
          <button type="submit" class="btn primary" :disabled="loading">
            {{ loading ? 'Working...' : 'Enter the Forge' }}
          </button>
        </form>

        <form v-else @submit.prevent="handleRegister" class="form">
          <h2>Begin Forging</h2>
          <p class="muted">
            One account, one character. There are no classes and no stat
            points — your power comes from the gear you craft.
          </p>
          <label>
            Username
            <input v-model="username" type="text" required minlength="3" maxlength="30" pattern="[a-zA-Z0-9_]+" placeholder="e.g. Cimol" autocomplete="username" />
            <span class="hint">3-30 characters: letters, numbers, underscore.</span>
          </label>
          <label>
            Password
            <input v-model="password" type="password" required minlength="8" placeholder="At least 8 characters" autocomplete="new-password" />
          </label>
          <label>
            Email <span class="optional">(optional)</span>
            <input v-model="email" type="email" placeholder="name@email.com — may be left empty" autocomplete="email" />
            <span class="hint">If left empty, a placeholder address is made from your username.</span>
          </label>
          <label>
            Character Name
            <input v-model="charName" type="text" required minlength="2" maxlength="30" placeholder="e.g. Grid" />
          </label>
          <button type="submit" class="btn primary big" :disabled="loading">
            {{ loading ? 'Working...' : 'Start Forging' }}
          </button>
        </form>
      </section>

      <!-- ============ LOGGED IN ============ -->
      <template v-else>
        <div class="userbar card">
          <span>
            Signed in as <strong>@{{ user.username || user.name || user.email }}</strong>
            <span v-if="character"> · {{ character.name }}</span>
          </span>
          <button class="btn small ghost" @click="logout">Log Out</button>
        </div>

        <p v-if="!character" class="muted center">Loading character...</p>

        <template v-if="character">
          <!-- stats from gear only -->
          <section class="card stats-card">
            <h2>{{ character.name }}</h2>
            <p class="muted small">
              No classes. No stat points. These numbers come from your
              equipped gear only.
            </p>
            <div class="stat-grid">
              <div class="stat"><span>ATK</span><strong>{{ stats.atk }}</strong></div>
              <div class="stat"><span>DEF</span><strong>{{ stats.def }}</strong></div>
              <div class="stat"><span>HP</span><strong>{{ 100 + stats.hp }}</strong></div>
              <div class="stat"><span>Crit</span><strong>{{ stats.crit }}%</strong></div>
            </div>
            <p class="muted small">
              HP shown is 100 base + HP from gear (Stage 1 placeholder — the
              design gives no base HP).
            </p>
            <div class="nav-tabs">
              <button :class="['nav-tab', { active: tab === 'forge' }]" @click="tab = 'forge'">Forge</button>
              <button :class="['nav-tab', { active: tab === 'equipment' }]" @click="tab = 'equipment'">Equipment</button>
              <button :class="['nav-tab', { active: tab === 'battle' }]" @click="tab = 'battle'">Battle</button>
              <button :class="['nav-tab', { active: tab === 'hall' }]" @click="tab = 'hall'">Forge Hall</button>
            </div>
          </section>

          <!-- ============ FORGE ============ -->
          <section v-if="tab === 'forge'" class="card">
            <h2>Forge</h2>

            <h3>Gather Materials</h3>
            <div class="materials">
              <span v-for="m in MATERIALS" :key="m" class="mat-chip">
                {{ m }}: <strong>{{ materialQty(m) }}</strong>
              </span>
            </div>
            <button class="btn primary" :disabled="loading" @click="gather">
              ⛏ Mine Iron Ore (+1)
            </button>
            <p class="muted small">
              Gathering gives 1x Iron Ore per action. Ember Crystal and Beast
              Hide come from enemy drops.
            </p>

            <h3>Craft</h3>
            <p class="muted small">
              Crafting can fail (10% placeholder) and quality is random:
              Normal 60%, Rare 25%, Epic 12%, Legendary 3% (placeholders).
            </p>
            <div class="recipe-list">
              <div v-for="def in ITEM_DEFS" :key="def.name" class="recipe">
                <div>
                  <strong>{{ def.name }}</strong>
                  <span class="muted small"> · {{ def.slot }}</span>
                  <div class="muted small">
                    <span v-for="(qty, type) in def.recipe" :key="type">
                      {{ qty }}x {{ type }} (you have {{ materialQty(type) }})
                    </span>
                    <span v-if="def.skill"> · Skill: {{ def.skill }}</span>
                  </div>
                </div>
                <button
                  class="btn small primary"
                  :disabled="loading || !canCraft(def)"
                  @click="craft(def)"
                >
                  Craft
                </button>
              </div>
            </div>
          </section>

          <!-- ============ EQUIPMENT ============ -->
          <section v-if="tab === 'equipment'" class="card">
            <h2>Equipment</h2>
            <div class="slots">
              <div v-for="slot in SLOTS" :key="slot" class="slot-row">
                <span class="slot-name">{{ slot }}</span>
                <span>
                  {{
                    equippedItems.find((it) => it.slot === slot)?.name ??
                    '— empty —'
                  }}
                </span>
              </div>
            </div>

            <h3>Inventory ({{ items.length }} items)</h3>
            <p v-if="items.length === 0" class="muted">
              No items yet. Craft something in the Forge first.
            </p>
            <div class="item-list">
              <div
                v-for="it in items"
                :key="it.id"
                :class="['item', 'q-' + it.quality.toLowerCase()]"
              >
                <div>
                  <strong>{{ it.name }}</strong>
                  <span class="quality">{{ it.quality }}</span>
                  <div class="muted small">
                    {{ it.slot }} · ATK {{ it.atk }} · DEF {{ it.def }} · HP
                    {{ it.hp }} · Crit {{ it.crit }}%
                    <span v-if="it.skill"> · Skill: {{ it.skill }}</span>
                  </div>
                </div>
                <div class="item-actions">
                  <button
                    v-if="!isEquipped(it)"
                    class="btn small primary"
                    :disabled="loading || slotOccupied(it.slot)"
                    :title="slotOccupied(it.slot) ? 'Slot occupied — unequip the current item first' : ''"
                    @click="equip(it)"
                  >
                    Equip
                  </button>
                  <button v-else class="btn small ghost" :disabled="loading" @click="unequip(it)">
                    Unequip
                  </button>
                  <button
                    class="btn small ghost"
                    :disabled="loading || isEquipped(it)"
                    @click="meltDown(it)"
                  >
                    Melt Down
                  </button>
                </div>
              </div>
            </div>
            <p class="muted small">
              Melt Down returns 1 material of the item's main type
              (placeholder). Equipped items must be unequipped first.
            </p>

            <h3>Skill Transfer</h3>
            <p class="muted small">
              Move a skill from one item to another item in the same slot.
              Transfer is <strong>FREE in Stage 1</strong> (placeholder — the
              cost is undecided).
            </p>
            <div class="form">
              <label>
                Source item (has a skill)
                <select v-model="transferSource">
                  <option value="">— pick an item —</option>
                  <option v-for="it in transferSources" :key="it.id" :value="it.id">
                    {{ it.name }} ({{ it.quality }}) — {{ it.skill }}
                  </option>
                </select>
              </label>
              <label>
                Target item (same slot, no skill)
                <select v-model="transferTarget">
                  <option value="">— pick an item —</option>
                  <option v-for="it in transferTargets" :key="it.id" :value="it.id">
                    {{ it.name }} ({{ it.quality }})
                  </option>
                </select>
              </label>
              <button
                class="btn primary"
                :disabled="loading || !transferSource || !transferTarget"
                @click="transferSkill"
              >
                Transfer Skill (Free — placeholder)
              </button>
            </div>
          </section>

          <!-- ============ BATTLE ============ -->
          <section v-if="tab === 'battle'" class="card">
            <h2>Battle — Test Your Build</h2>
            <p class="muted small">
              Turn-based test battle against the Ember Slime. You move first.
              Damage = ATK − DEF, minimum 1. Win drops 1x Ember Crystal 50%
              of the time (placeholder).
            </p>
            <button
              v-if="!battle"
              class="btn primary big"
              :disabled="loading"
              @click="startBattle"
            >
              Fight the Ember Slime
            </button>
            <div v-else class="battle">
              <div class="hp-row">
                <span>You — HP {{ battle.playerHp }} / {{ battle.playerMaxHp }}</span>
                <div class="hp-bar">
                  <div
                    class="hp-fill player"
                    :style="{ width: (battle.playerHp / battle.playerMaxHp) * 100 + '%' }"
                  ></div>
                </div>
              </div>
              <div class="hp-row">
                <span>{{ EMBER_SLIME.name }} — HP {{ battle.enemyHp }} / {{ battle.enemyMaxHp }}</span>
                <div class="hp-bar">
                  <div
                    class="hp-fill enemy"
                    :style="{ width: (battle.enemyHp / battle.enemyMaxHp) * 100 + '%' }"
                  ></div>
                </div>
              </div>

              <div v-if="!battle.over" class="battle-actions">
                <button class="btn primary" @click="battleTurn({ type: 'attack' })">
                  Attack ({{ stats.atk }} ATK)
                </button>
                <button
                  v-for="skill in equippedSkillNames"
                  :key="skill"
                  class="btn"
                  :disabled="skill === 'Guard'"
                  @click="battleTurn({ type: 'skill', skill })"
                >
                  {{ skill }} — {{ SKILLS[skill]?.desc ?? '' }}
                </button>
                <button class="btn ghost" @click="battleTurn({ type: 'defend' })">
                  Defend (halve next hit)
                </button>
              </div>
              <div v-else>
                <p class="alert info" v-if="battle.won">Victory! The Ember Slime is defeated.</p>
                <p class="alert error" v-else>Defeated. No penalty in Stage 1.</p>
                <button class="btn primary" @click="startBattle">Fight Again</button>
              </div>

              <div class="battle-log">
                <p v-for="(line, i) in battle.log" :key="i">{{ line }}</p>
              </div>
            </div>
          </section>

          <!-- ============ FORGE HALL ============ -->
          <section v-if="tab === 'hall'" class="card">
            <h2>Forge Hall</h2>
            <p class="muted small">
              Players in the Forge Hall (listed from PocketBase). Stage 1
              presence is a list of registered characters, not live real-time
              tracking.
            </p>
            <div v-if="hall.length === 0" class="muted">No one is here yet.</div>
            <div v-for="c in hall" :key="c.id" class="hall-row">
              <span>🔥 {{ c.name }}</span>
              <span v-if="c.id === character.id" class="you-badge">You</span>
            </div>
            <button class="btn small ghost" :disabled="loading" @click="loadAll">Refresh List</button>
          </section>
        </template>
      </template>
    </main>

    <footer class="footer">
      <div class="ornament">◆</div>
      Stage 1: gather, craft, equip, transfer skills, and test battle. No
      trading, no set bonuses, no bosses, no quests.
    </footer>
  </div>
</template>
