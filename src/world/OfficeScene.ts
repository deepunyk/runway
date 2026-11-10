import Phaser from 'phaser'
import { mrr } from '../game/core.ts'
import { money } from '../game/format.ts'
import './touch.css'
import { ROLE_LABEL } from '../game/data.ts'
import { BEDROOM_FLOOR, CITIES, ROOMS, canPlace, headRoleOf, HEAD_LABEL, officeById, reception } from '../game/offices.ts'
import { thoughtFor } from '../game/thoughts.ts'
import type { GameState, Office, Room } from '../game/types.ts'
import type { Bridge, Interaction } from './bridge.ts'
import { layoutFor, officeFurniture, anchors, receptionTiles, seatOf } from './layout.ts'
import { Guide } from './guide.ts'
import { makeTextures } from './textures.ts'
import { isoCharFor } from './people.ts'
import { manifest, MODELS, furnitureFrame, animationKey } from './atlas.ts'
import { toScreen, characterPosition, characterTile, CHARACTER_SCALE, tileAt, footprint, objectDepth, chairDepth, officeBounds } from './iso.ts'
import type { IsoDirection } from './iso.ts'

type Dir = IsoDirection
const DIRS: Dir[] = ['SW', 'SE', 'NE', 'NW']
const STEP: [number, number][] = [[0, -1], [0, 1], [-1, 0], [1, 0]]
const VISITOR_CHAR = 4

type Kind = 'founder' | 'employee' | 'candidate' | 'visitor'

interface Actor {
  kind: Kind
  id: string
  char: number
  sprite: Phaser.GameObjects.Sprite
  shadow: Phaser.GameObjects.Image
  tx: number
  ty: number
  facing: Dir
  path: [number, number][]
  moving: boolean
  seated: boolean
  box?: Phaser.GameObjects.Image
  waitTimer?: Phaser.Time.TimerEvent
  icon?: Phaser.GameObjects.Image
  bubble?: Phaser.GameObjects.Container
  bubbleTimer?: Phaser.Time.TimerEvent
  nextActionAt: number
  onArrive?: () => void
  leaving?: boolean
  /** Seat tile in floor coordinates. */
  home?: [number, number]
}

interface MomentSnapshot {
  officeId: string
  hqId: string
  garage: boolean
  customers: number
  reportMonth?: number
  month: number
  cash: number
  mrr: number
  rounds: number
  round?: number
  employees: { id: string; name: string; tile: [number, number] }[]
}

const key = (x: number, y: number) => `${x},${y}`
// Stable staff appearances; founders use the avatar chosen at career creation.
const hashChar = (id: string) => isoCharFor(id)

export class OfficeScene extends Phaser.Scene {
  private reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
  private bridge!: Bridge
  private office: Office | null = null
  private layoutSig = ''
  private insetSig = ''
  private world: Phaser.GameObjects.GameObject[] = []
  private solid: boolean[][] = []
  private chairs = new Map<string, { img: Phaser.GameObjects.Image; dir: Dir }>()
  private roomAt = new Map<string, Room>()
  private roomTop = new Map<string, { x: number; y: number }>()
  private actors = new Map<string, Actor>()
  private founder: Actor | null = null
  private visitor: Actor | null = null
  private roomMarks = new Map<string, { img: Phaser.GameObjects.Image; count: Phaser.GameObjects.Text; messageId: string }>()
  private actorMessage = new Map<string, string>()
  private lastSkillUp: number | null = null
  private founderMessage: string | null = null
  private ghost!: Phaser.GameObjects.Graphics
  private hoverG!: Phaser.GameObjects.Graphics
  private smoke?: Phaser.GameObjects.Particles.ParticleEmitter
  private nextThoughtAt = 0
  private hovered: string | null = null
  private drag: { id: number; x: number; y: number; sx: number; sy: number; moved: boolean; at: number } | null = null
  private pinch: { distance: number; zoom: number; x: number; y: number } | null = null
  private suppressTap = false
  private longPress?: Phaser.Time.TimerEvent
  private hoverTimer?: Phaser.Time.TimerEvent
  private lastTap: { x: number; y: number; at: number } | null = null
  private preview: { x: number; y: number; build: Bridge['build']; officeId: string } | null = null
  private userZoom = 0
  private cameraControls?: HTMLDivElement
  private previous: MomentSnapshot | null = null
  private momentObjects = new Set<Phaser.GameObjects.GameObject>()
  // These actors are deliberately excluded from clickable actors and idle decisions.
  private transientActors = new Set<Actor>()
  private guide!: Guide

  constructor() {
    super('office')
  }

  init(data: { bridge: Bridge }) {
    this.bridge = data.bridge
  }

  preload() {
    for (const atlas of Object.keys(manifest.atlases)) this.load.atlas(atlas, `assets/iso/${atlas}.png`, `assets/iso/${atlas}.json`)
  }

  create() {
    makeTextures(this)
    this.cameras.main.roundPixels = false
    for (const atlas of Object.keys(manifest.atlases)) this.textures.get(atlas).setFilter(Phaser.Textures.FilterMode.LINEAR)
    for (const model of MODELS) {
      const c = manifest.characters[model]
      for (const [action, anim] of Object.entries(c.animations)) for (const dir of DIRS) {
        this.anims.create({ key: animationKey(model, action, dir), frames: anim.frames[dir].map(frame => ({ key: c.atlas, frame })), frameRate: anim.fps, repeat: anim.loop ? -1 : 0 })
      }
    }
    this.ghost = this.add.graphics().setDepth(20_000)
    this.hoverG = this.add.graphics().setDepth(19_000)
    this.guide = new Guide(this)
    this.input.mouse?.disableContextMenu()
    this.input.addPointer(1)
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onDown(p))
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.onMove(p))
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => this.onUp(p))
    this.input.on('pointerupoutside', (p: Phaser.Input.Pointer) => this.onUp(p, true))
    this.input.on('wheel', (_p: unknown, _o: unknown, _dx: number, dy: number) => {
      const cam = this.cameras.main
      this.userZoom = Phaser.Math.Clamp(cam.zoom * (dy > 0 ? 0.85 : 1.18), this.fitZoom(), 6)
      cam.setZoom(this.userZoom)
      this.clampCamera()
    })
    const onResize = () => {
      this.drag = null
      this.pinch = null
      this.fitCamera(true)
    }
    this.scale.on('resize', onResize)
    const confirmPlace = () => {
      const p = this.preview
      const b = this.bridge.build
      const o = this.office
      const s = this.bridge.state

      if (!p || !b || !o || !s || this.bridge.blocked || p.officeId !== o.id ||
        p.build?.type !== b.type || p.build?.roomId !== b.roomId) return
      if (canPlace(o, b.type, p.x, p.y, b.roomId) && (b.roomId || s.cash >= ROOMS[b.type].cost)) {
        this.preview = null
        this.bridge.onPlace(p.x, p.y)
      }
    }
    this.bridge.confirmPlace = confirmPlace
    const onVisibility = () => {
      if (document.hidden) {
        this.longPress?.remove()
        this.drag = null
        this.pinch = null
        this.suppressTap = true
        this.scene.pause()
      } else this.scene.resume()
    }
    document.addEventListener('visibilitychange', onVisibility)

    const onChange = () => this.sync()
    const onMonth = () => { if (!this.reducedMotion()) this.cameras.main.flash(250, 255, 244, 214, false) }
    this.bridge.listeners.add(onChange)
    this.bridge.monthListeners.add(onMonth)
    this.events.once('shutdown', () => {
      this.bridge.listeners.delete(onChange)
      this.bridge.monthListeners.delete(onMonth)
      this.clearMoments()
      this.clearRoomMarks()
      this.previous = null
      this.longPress?.remove()
      this.hoverTimer?.remove()
      this.scale.off('resize', onResize)
      document.removeEventListener('visibilitychange', onVisibility)
      if (this.bridge.confirmPlace === confirmPlace) this.bridge.confirmPlace = undefined
    })
    const controls = document.createElement('div')
    controls.className = 'iso-camera-controls'
    for (const [title, action] of [['Recenter', () => this.fitCamera(true)], ['Fit', () => this.fitCamera(true, true)]] as const) {
      const button = document.createElement('button')
      button.textContent = title
      button.type = 'button'
      button.addEventListener('click', () => { if (!this.bridge.blocked) action() })
      controls.append(button)
    }
    this.game.canvas.parentElement?.append(controls)
    this.cameraControls = controls
    this.events.once('shutdown', () => controls.remove())
    this.sync()
    onVisibility()
  }

  // ---------- building the office ----------

  private sync() {
    const s = this.bridge.state
    if (s) {
      const fresh = s.skillUps.filter(u => u.id > (this.lastSkillUp ?? Infinity))
      fresh.forEach((u, i) => this.time.delayedCall(i * 160, () => {
        if (this.founder) {
          this.burst(this.founder.sprite.x, this.actorHead(this.founder).y, 12, true)
          this.floatText(this.founder.sprite.x, this.actorHead(this.founder).y - 22 - i * 14, u.text.split(':')[0])
        }
      }))
      this.lastSkillUp = s.skillUps[s.skillUps.length - 1]?.id ?? 0
    }
    if (!s) {
      this.previous = null
      this.clearMoments()
      return
    }
    const o = officeById(s, this.bridge.view ?? '') ?? s.offices[0]
    const sig = `${o.id}|${o.w}x${o.h}|${o.garage}|${o.rooms.map((r) => `${r.id}:${r.type}@${r.x},${r.y}L${r.level ?? 1}`).join(';')}`
    let fresh = false
    if (sig !== this.layoutSig) {
      const switching = !this.layoutSig.startsWith(`${o.id}|${o.w}x${o.h}|${o.garage}|`)
      this.office = o
      this.buildOffice(o)
      fresh = true
      if (switching) this.fitCamera(true)
    }
    this.office = o
    const insetSig = JSON.stringify(this.bridge.insets)
    if (insetSig !== this.insetSig) {
      this.insetSig = insetSig
      this.fitCamera(true)
    }
    if (this.cameraControls) this.cameraControls.hidden = this.bridge.blocked
    this.setHover(null)
    this.syncMoments(s, o)
    this.syncActors(s, o, fresh)
    this.layoutSig = sig
    this.syncMarks(s, o)
    this.syncEffects(s, o)
    this.guide.sync(s, o, this.bridge.highlight, this.roomTop)
    if (!this.bridge.build || this.preview?.officeId !== o.id ||
      this.preview.build?.type !== this.bridge.build.type || this.preview.build?.roomId !== this.bridge.build.roomId) {
      this.preview = null
      this.ghost.clear()
    } else if (this.preview && this.bridge.build) {
      const p = this.preview, b = this.bridge.build, d = ROOMS[b.type]
      const ok = canPlace(o, b.type, p.x, p.y, b.roomId) && (!!b.roomId || s.cash >= d.cost)
      this.ghost.clear().fillStyle(ok ? 0x40c057 : 0xfa5252, 0.35).lineStyle(2, ok ? 0x2b8a3e : 0xc92a2a, 1)
      this.diamond(this.ghost, p.x, p.y, d.w, d.h, true)
      this.bridge.onPreview?.(p.x, p.y, ok)
    }
    this.previous = {
      officeId: o.id, hqId: s.offices[0].id, garage: s.offices[0].garage,
      customers: Object.values(s.segments).reduce((n, segment) => n + segment.customers, 0),
      reportMonth: s.report?.month, month: s.month, cash: s.cash, mrr: mrr(s), rounds: s.raised?.length ?? 0, round: s.seedRound?.startMonth,
      employees: s.team.filter((e) => e.officeId === o.id).map((e) => {
        const room = o.rooms.find((r) => r.id === e.roomId)
        return { id: e.id, name: e.name, tile: (room && seatOf(s, room, e.id)) || this.doorTile() }
      }),
    }
  }

  private buildOffice(o: Office) {
    this.clearMoments()
    this.clearRoomMarks()
    this.world.forEach((x) => x.destroy())
    this.world = []
    this.smoke = undefined
    for (const a of this.actors.values()) this.destroyActor(a)
    this.actors.clear()
    if (this.founder) this.destroyActor(this.founder)
    this.founder = null
    if (this.visitor) this.destroyActor(this.visitor)
    this.visitor = null
    this.roomMarks.clear()
    this.roomAt.clear()
    this.roomTop.clear()
    this.layoutSig = ''

    const add = <O extends Phaser.GameObjects.GameObject>(x: O) => {
      this.world.push(x)
      return x
    }
    this.chairs.clear()
    this.solid = Array.from({ length: o.h }, () => Array(o.w).fill(false))
    const bedroom = o.garage && o.w <= BEDROOM_FLOOR[0]
    const baseFloor = bedroom ? 'carpet_bedroom' : o.garage ? 'floor_concrete' : 'floor_wood'
    const rec = reception(o)
    // One static GPU surface for all floor tiles and back/cutaway walls.
    const bounds = officeBounds(o.w, o.h)
    const floor = add(this.add.renderTexture(bounds.x, bounds.y, bounds.w, bounds.h).setOrigin(0).setDepth(0))
    const stamp = this.make.image({ x: 0, y: 0, key: 'iso-tiles', frame: baseFloor, add: false }).setScale(0.5)
    const draw = (frame: string, x: number, y: number) => {
      const p = toScreen(x, y)
      stamp.setFrame(frame)
      floor.draw(stamp, p.x - bounds.x, p.y - bounds.y)
    }
    for (const r of o.rooms) {
      const d = ROOMS[r.type]
      for (let y = r.y; y < r.y + d.h; y++) for (let x = r.x; x < r.x + d.w; x++) this.roomAt.set(key(x, y), r)
    }
    for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) {
      const r = this.roomAt.get(key(x, y))
      const receptionTile = x >= rec.x && x < rec.x + rec.w && y >= rec.y
      draw(r ? layoutFor(r).floor : receptionTile ? 'floor_reception' : baseFloor, x, y)
    }
    for (let x = 0; x < o.w; x++) draw(x === Math.floor(o.w / 2) ? 'wall_ne_door' : x % 4 === 2 ? 'wall_ne_window' : 'wall_ne_full', x, 0)
    for (let y = 0; y < o.h; y++) draw(y % 4 === 2 ? 'wall_nw_window' : 'wall_nw_full', 0, y)
    draw('wall_corner_full', 0, 0)
    // Only the rear edges of rooms get low dividers; front edges stay open.
    for (const r of o.rooms) {
      const d = ROOMS[r.type]
      for (let x = r.x; r.y > 0 && x < r.x + d.w; x++) draw('wall_ne_low', x, r.y)
      for (let y = r.y; r.x > 0 && y < r.y + d.h; y++) draw('wall_nw_low', r.x, y)
    }
    stamp.destroy()
    const prop = (tex: string, x: number, y: number, dir: Dir = 'SW', solid = true) => {
      const f = furnitureFrame(tex, dir), [w, h] = f.footprint
      const p = toScreen(x, y)
      const chair = tex.startsWith('chair_')
      const img = add(this.add.image(p.x, p.y, f.atlas, f.frame).setScale(0.5).setDepth(chair ? chairDepth(x, y, dir) : objectDepth(x, y, w, h)))
      if (chair) this.chairs.set(key(x, y), { img, dir })
      if (solid) for (let gy = y; gy < y + h; gy++) for (let gx = x; gx < x + w; gx++) if (this.solid[gy] && gx < o.w) this.solid[gy][gx] = true
      return img
    }
    for (const r of o.rooms) {
      const d = ROOMS[r.type], l = layoutFor(r)
      let top: { x: number; y: number } | undefined
      for (const f of l.furniture) {
        const img = prop(f.tex, r.x + f.x, r.y + f.y, f.dir, f.solid)
        if (f.tex.startsWith('desk_') || !top) top = this.spriteHead(img)
      }
      // Seats remain reachable even when two upgraded seats share a workstation.
      for (const [x, y] of l.seats) this.solid[r.y + y][r.x + x] = false
      const p = toScreen(r.x + d.w / 2, r.y + d.h / 2)
      this.roomTop.set(r.id, top ?? p)
      if (r.type !== 'ceo') add(this.label(p.x, p.y + 24, `${d.name}${(r.level ?? 1) > 1 ? ` · L${r.level}` : ''}`, '#ffffff'))
    }
    for (const f of officeFurniture(o)) prop(f.tex, f.x, f.y, f.dir, f.solid)
    const entrance = toScreen(rec.x + rec.w / 2, o.h)
    add(this.label(entrance.x, entrance.y + 18, bedroom ? 'Your bedroom' : `${CITIES[o.city].name} entrance`, '#e9e4d4'))
    prop('doormat', rec.x, o.h - 1, 'SW', false)
  }

  private label(x: number, y: number, text: string, color: string, originX = 0.5) {
    return this.add.text(x, y, text, {
      fontFamily: 'system-ui, sans-serif', fontSize: '10px', color, backgroundColor: '#2b2a3acc', padding: { x: 2, y: 0 },
    }).setOrigin(originX, originX === 0 ? 0 : 0.5).setResolution(6).setDepth(18_000)
  }

  private fitZoom() {
    if (!this.office) return 1
    const b = officeBounds(this.office.w, this.office.h)
    const { top = 120, bottom = 70, left = 0 } = this.bridge.insets ?? {}
    return Phaser.Math.Clamp(Math.min(Math.max(1, this.scale.width - left - 24) / b.w, Math.max(1, this.scale.height - top - bottom - 24) / b.h), 0.1, 4)
  }

  private fitCamera(reset: boolean, wholeOffice = false) {
    if (!this.office) return
    const cam = this.cameras.main, o = this.office
    const { top = 120, bottom = 70, left = 0 } = this.bridge.insets ?? {}
    if (reset) this.userZoom = 0
    // The smallest trimmed character is ~48 logical pixels at the reduced scale.
    const zoom = this.userZoom || (wholeOffice ? this.fitZoom() : Math.max(this.fitZoom(), this.scale.width < 600 ? 0.85 : 0.6))
    const b = officeBounds(o.w, o.h)
    const ceo = o.rooms.find(r => r.type === 'ceo')
    const focus = ceo && zoom > this.fitZoom() ? toScreen(ceo.x + 1, ceo.y + 1) : { x: b.x + b.w / 2, y: b.y + b.h / 2 }
    cam.setZoom(zoom)
    cam.centerOn(focus.x - left / 2 / zoom, focus.y - (top - bottom) / 2 / zoom)
    this.clampCamera()
    this.cameraControls?.style.setProperty('top', `${top + 8}px`)
  }

  private clampCamera() {
    if (!this.office) return
    const cam = this.cameras.main, b = officeBounds(this.office.w, this.office.h)
    const { top = 120, bottom = 70, left = 0 } = this.bridge.insets ?? {}
    const w = Math.max(1, cam.width - left) / cam.zoom, h = Math.max(1, cam.height - top - bottom) / cam.zoom
    const centerX = cam.scrollX + cam.width / 2 + left / 2 / cam.zoom
    const centerY = cam.scrollY + cam.height / 2 + (top - bottom) / 2 / cam.zoom
    const cx = w >= b.w ? b.x + b.w / 2 : Phaser.Math.Clamp(centerX, b.x + w * 0.3, b.x + b.w - w * 0.3)
    const cy = h >= b.h ? b.y + b.h / 2 : Phaser.Math.Clamp(centerY, b.y + h * 0.3, b.y + b.h - h * 0.3)
    cam.centerOn(cx - left / 2 / cam.zoom, cy - (top - bottom) / 2 / cam.zoom)
  }

  // ---------- people ----------

  private walkable(x: number, y: number) {
    const o = this.office
    return !!o && x >= 0 && y >= 0 && x < o.w && y < o.h && !this.solid[y][x]
  }

  private findPath(sx: number, sy: number, goals: [number, number][]): [number, number][] | null {
    const goalSet = new Set(goals.filter(([x, y]) => this.walkable(x, y)).map(([x, y]) => key(x, y)))
    if (goalSet.size === 0) return null
    if (goalSet.has(key(sx, sy))) return []
    const prev = new Map<string, string | null>([[key(sx, sy), null]])
    const q: [number, number][] = [[sx, sy]]
    while (q.length) {
      const [x, y] = q.shift()!
      for (const [dx, dy] of STEP) {
        const nx = x + dx
        const ny = y + dy
        const k = key(nx, ny)
        if (prev.has(k) || !this.walkable(nx, ny)) continue
        prev.set(k, key(x, y))
        if (goalSet.has(k)) {
          const path: [number, number][] = []
          let cur: string | null = k
          while (cur && cur !== key(sx, sy)) {
            const [px, py] = cur.split(',').map(Number)
            path.unshift([px, py])
            cur = prev.get(cur) ?? null
          }
          return path
        }
        q.push([nx, ny])
      }
    }
    return null
  }

  private playActor(a: Actor) {
    const model = MODELS[a.char % MODELS.length]
    const e = this.bridge.state?.team.find(e => e.id === a.id)
    const action = a.moving ? 'walk' : a.seated ? this.reducedMotion() ? 'sit_idle' : e?.role === 'sales' ? 'sit_phone' : 'sit_type' : 'idle'
    const anim = animationKey(model, action, a.facing)
    if (a.sprite.anims.currentAnim?.key !== anim || !a.sprite.anims.isPlaying) a.sprite.play(anim)
  }

  private makeActor(kind: Kind, id: string, char: number, x: number, y: number): Actor {
    const model = MODELS[char % MODELS.length]
    const shadow = this.add.image(0, 0, 'shadow').setScale(2, 1)
    const sprite = this.add.sprite(0, 0, manifest.characters[model].atlas, `char_${model}_idle_SW_0`).setScale(CHARACTER_SCALE)
    const a: Actor = { kind, id, char, sprite, shadow, tx: x, ty: y, facing: 'SW', path: [], moving: false, seated: false, nextActionAt: this.time.now + 3000 + Math.random() * 8000 }
    const name = this.label(0, 0, kind === 'founder' ? 'You' : this.bridge.state?.team.find(e => e.id === id)?.name.split(' ')[0] ?? this.bridge.state?.candidates.find(e => e.id === id)?.name.split(' ')[0] ?? 'Visitor', '#ffffff')
    sprite.setData('nameLabel', name)
    this.place(a, x, y)
    return a
  }

  private place(a: Actor, x: number, y: number, seated = false) {
    this.tweens.killTweensOf(a.sprite)
    a.tx = x; a.ty = y; a.seated = seated; a.moving = false; a.path = []
    const p = characterPosition(x, y, seated)
    a.sprite.setPosition(p.x, p.y)
    this.playActor(a)
    this.syncActor(a)
  }

  private syncActor(a: Actor) {
    const tile = characterTile(a.sprite.x, a.sprite.y, a.seated)
    const depth = objectDepth(tile.x, tile.y)
    a.sprite.setDepth(depth)
    a.box?.setPosition(a.sprite.x, a.sprite.y - 15).setDepth(depth + 0.2).setAlpha(a.sprite.alpha)
    a.shadow.setPosition(a.sprite.x, a.sprite.y + 16).setDepth(depth - 0.2).setVisible(!a.seated)
    const head = this.actorHead(a)
    a.icon?.setPosition(head.x, head.y - (a.kind === 'founder' ? 62 : 18) + (a.icon.getData('bob') ?? 0)).setDepth(20_500)
    a.bubble?.setPosition(head.x, head.y - 28).setDepth(20_400)
    const name = a.sprite.getData('nameLabel') as Phaser.GameObjects.Text | undefined
    name?.setPosition(head.x, head.y - 7).setAlpha(a.sprite.alpha)
      .setVisible(a.kind === 'founder' || this.cameras.main.zoom >= 1.6 || (this.hovered !== null && this.hovered === this.labelFor(a)))
  }

  private actorHead(a: Actor) { return this.spriteHead(a.sprite) }

  private spriteHead(s: Phaser.GameObjects.Sprite | Phaser.GameObjects.Image) {
    return { x: s.x + (s.frame.x + s.frame.width / 2 - s.displayOriginX) * s.scaleX,
      y: s.y + (s.frame.y - s.displayOriginY) * s.scaleY }
  }

  private face(a: Actor, dir: Dir) {
    a.facing = dir
    this.playActor(a)
    this.syncActor(a)
  }

  private walk(a: Actor, path: [number, number][], onArrive?: () => void) {
    a.path = path
    a.onArrive = onArrive
    if (a.seated) {
      const p = toScreen(a.tx, a.ty)
      a.sprite.setPosition(p.x, p.y)
    }
    a.seated = false
    if (!a.moving) this.stepNext(a)
  }

  private stepNext(a: Actor) {
    const next = a.path.shift()
    if (!next) {
      a.moving = false
      this.playActor(a)
      const cb = a.onArrive
      a.onArrive = undefined
      cb?.()
      return
    }
    const [nx, ny] = next
    const dir: Dir = nx > a.tx ? 'SE' : nx < a.tx ? 'NW' : ny > a.ty ? 'SW' : 'NE'
    a.facing = dir
    a.moving = true
    this.playActor(a)
    a.tx = nx
    a.ty = ny
    this.tweens.add({
      targets: a.sprite, ...toScreen(nx, ny), duration: 260,
      onUpdate: () => this.syncActor(a), onComplete: () => this.stepNext(a),
    })
  }

  private destroyActor(a: Actor) {
    this.transientActors.delete(a)
    a.waitTimer?.remove()
    this.tweens.killTweensOf(a.sprite)
    this.tweens.killTweensOf(a.shadow)
    if (a.icon) this.tweens.killTweensOf(a.icon)
    a.box?.destroy()
    a.sprite.getData('nameLabel')?.destroy()
    a.sprite.destroy()
    a.shadow.destroy()
    this.setIcon(a, null)
    this.clearBubble(a)
  }

  private clearBubble(a: Actor) {
    a.bubbleTimer?.remove()
    a.bubbleTimer = undefined
    if (a.bubble) this.tweens.killTweensOf(a.bubble)
    a.bubble?.destroy()
    a.bubble = undefined
  }

  private setIcon(a: Actor, tex: string | null) {
    if (!tex) {
      if (a.icon) this.tweens.killTweensOf(a.icon)
      a.icon?.destroy()
      a.icon = undefined
      return
    }
    if (a.icon?.texture.key === tex) return
    if (a.icon) this.tweens.killTweensOf(a.icon)
    a.icon?.destroy()
    const icon = this.add.image(0, 0, tex).setOrigin(0.5, 1).setScale(2)
    a.icon = icon
    this.tweens.add({ targets: icon, duration: 450, yoyo: true, repeat: -1, onUpdate: (tw) => { icon.setData('bob', -Math.round(tw.progress * 2)); this.syncActor(a) } })
    this.syncActor(a)
  }

  private doorTile(): [number, number] {
    const r = reception(this.office!)
    return [r.x + Math.floor(r.w / 2), this.office!.h - 1]
  }

  private leave(a: Actor) {
    a.leaving = true
    this.transientActors.add(a)
    a.waitTimer?.remove()
    this.clearBubble(a)
    this.setIcon(a, null)
    const path = this.findPath(a.tx, a.ty, [this.doorTile()])
    if (!path) return this.destroyActor(a)
    this.walk(a, path, () => this.tweens.add({ targets: [a.sprite, a.shadow], alpha: 0, duration: 250, onComplete: () => this.destroyActor(a) }))
  }

  private sitDown(a: Actor) {
    if (!a.home) return
    this.place(a, a.home[0], a.home[1], true)
    this.face(a, this.chairs.get(key(a.tx, a.ty))?.dir ?? 'NE')
  }

  private goHome(a: Actor) {
    if (!a.home) return
    const path = this.findPath(a.tx, a.ty, [a.home])
    if (!path) return this.sitDown(a)
    this.walk(a, path, () => this.sitDown(a))
  }

  private syncActors(s: GameState, o: Office, fresh: boolean) {
    const ceo = o.rooms.find((r) => r.type === 'ceo')
    if (ceo && !this.founder) {
      this.founder = this.makeActor('founder', 'founder', s.avatar, ceo.x + 1, ceo.y + 1)
      this.founder.home = [ceo.x + 1, ceo.y + 1]
      this.sitDown(this.founder)
    }

    const here = s.team.filter((e) => e.officeId === o.id)
    const ids = new Set(here.map((e) => e.id))
    for (const [id, a] of this.actors) {
      if (a.kind === 'employee' && !ids.has(id)) {
        this.actors.delete(id)
        this.leave(a)
      }
    }
    for (const e of here) {
      const room = o.rooms.find((r) => r.id === e.roomId)
      const seat = room ? seatOf(s, room, e.id) : null
      if (!seat) continue
      let a = this.actors.get(e.id)
      if (a && a.kind === 'candidate') {
        a.kind = 'employee'
        this.setIcon(a, null)
        a.home = seat
        this.showBubble(a, 'Welcome!', 1100)
        if (this.reducedMotion()) this.sitDown(a)
        else this.goHome(a)
        continue
      }
      if (!a) {
        const walkIn = !fresh && e.monthsIn === 0 && !this.reducedMotion()
        const [dx, dy] = this.doorTile()
        a = walkIn ? this.makeActor('employee', e.id, hashChar(e.id), dx, dy) : this.makeActor('employee', e.id, hashChar(e.id), seat[0], seat[1])
        a.home = seat
        this.actors.set(e.id, a)
        if (walkIn) { this.showBubble(a, 'Welcome!', 1100); this.goHome(a) }
        else this.sitDown(a)
      } else if (!a.home || a.home[0] !== seat[0] || a.home[1] !== seat[1]) {
        a.home = seat
        if (!a.moving) this.sitDown(a)
      }
    }

    const spots = receptionTiles(o)
    const cands = s.candidates.filter((c) => c.officeId === o.id).slice(0, spots.length)
    const cids = new Set(cands.map((c) => c.id))
    for (const [id, a] of this.actors) {
      if (a.kind === 'candidate' && !cids.has(id) && !ids.has(id)) {
        this.actors.delete(id)
        this.leave(a)
      }
    }
    cands.forEach((c, i) => {
      if (this.actors.has(c.id)) return
      const [x, y] = spots[i]
      const a = this.makeActor('candidate', c.id, hashChar(c.id), x, y)
      this.face(a, this.chairs.get(key(a.tx, a.ty))?.dir ?? 'NE')
      this.setIcon(a, 'cv')
      this.actors.set(c.id, a)
    })
  }

  private clearRoomMarks() {
    for (const mark of this.roomMarks.values()) {
      this.tweens.killTweensOf(mark.img)
      mark.img.destroy()
      mark.count.destroy()
    }
    this.roomMarks.clear()
  }

  private syncMarks(s: GameState, o: Office) {
    this.actorMessage.clear()
    this.founderMessage = null
    const roomMsg = new Map<string, string[]>()
    let visitorMsg: string | null = null
    for (const { m, a } of anchors(s)) {
      if (a.officeId !== o.id) continue
      if (a.kind === 'employee') {
        if (!this.actorMessage.has(a.id)) this.actorMessage.set(a.id, m.id)
      }
      else if (a.kind === 'visitor') visitorMsg ??= m.id
      else if (a.kind === 'room') roomMsg.set(a.roomId, [...(roomMsg.get(a.roomId) ?? []), m.id])
      else this.founderMessage ??= m.id
    }
    for (const a of this.actors.values()) if (!a.leaving) this.setIcon(a, this.actorMessage.has(a.id) ? 'mark' : a.kind === 'candidate' ? 'cv' : null)
    if (this.founder) this.setIcon(this.founder, this.founderMessage ? 'mark' : null)

    if (visitorMsg) {
      if (!this.visitor || this.visitor.leaving) {
        const [dx, dy] = this.doorTile()
        const v = this.makeActor('visitor', visitorMsg, VISITOR_CHAR, dx, dy)
        v.sprite.setTint(0xc8d0ff)
        const r = reception(o)
        const path = this.findPath(dx, dy, [[r.x + r.w - 1, r.y], [r.x, r.y]]) ?? []
        this.walk(v, path, () => this.face(v, 'NE'))
        this.visitor = v
      }
      this.visitor.id = visitorMsg
      this.setIcon(this.visitor, 'mark')
    } else if (this.visitor && !this.visitor.leaving) {
      this.leave(this.visitor)
      this.visitor = null
    }

    for (const [id, mk] of this.roomMarks) {
      if (!roomMsg.has(id)) {
        this.tweens.killTweensOf(mk.img)
        mk.img.destroy()
        mk.count.destroy()
        this.roomMarks.delete(id)
      }
    }
    for (const [roomId, messages] of roomMsg) {
      const existing = this.roomMarks.get(roomId)
      if (existing) {
        existing.messageId = messages[0]
        existing.count.setText(messages.length > 1 ? String(messages.length) : '')
        continue
      }
      const top = this.roomTop.get(roomId)
      if (!top) continue
      const img = this.add.image(top.x, top.y - 26, 'mark').setOrigin(0.5, 1).setScale(2).setDepth(20_500)
      this.tweens.add({ targets: img, y: top.y - 28, duration: 450, yoyo: true, repeat: -1 })
      const count = this.label(top.x + 7, top.y - 34, messages.length > 1 ? String(messages.length) : '', '#fff3a3').setDepth(20_501)
      this.roomMarks.set(roomId, { img, count, messageId: messages[0] })
    }
  }

  private syncEffects(s: GameState, o: Office) {
    const room = o.rooms.find((r) => r.type === 'server') ?? o.rooms.find((r) => r.type === 'eng')
    if (!room) return
    const top = this.roomTop.get(room.id)!
    if (s.debt > 50 && !this.smoke) {
      this.smoke = this.add.particles(top.x, top.y + 6, 'smoke', {
        speedY: { min: -14, max: -6 }, speedX: { min: -5, max: 5 }, lifespan: 1700, alpha: { start: 0.8, end: 0 },
        scale: { start: 0.8, end: 2 }, frequency: 500,
      }).setDepth(17_000)
      this.world.push(this.smoke)
    }
    if (this.smoke) this.smoke.frequency = s.debt > 50 ? Math.max(120, 900 - s.debt * 9) : -1
  }

  // ---------- short event moments ----------

  private moment<O extends Phaser.GameObjects.GameObject>(object: O): O {
    this.momentObjects.add(object)
    object.once('destroy', () => {
      this.tweens.killTweensOf(object)
      this.momentObjects.delete(object)
    })
    return object
  }

  private clearMoments() {
    for (const a of this.transientActors) this.destroyActor(a)
    this.transientActors.clear()
    for (const object of this.momentObjects) object.destroy()
    this.momentObjects.clear()
  }

  private burst(x: number, y: number, count: number, sparkle = false) {
    if (this.reducedMotion()) return
    const particles = this.moment(this.add.particles(x, y, 'confetti', {
      emitting: false, lifespan: { min: 450, max: 1100 }, speed: { min: 15, max: sparkle ? 28 : 65 },
      angle: { min: 190, max: 350 }, gravityY: 65,
      tint: sparkle ? [0xfff3a3, 0xffffff] : [0xffd43b, 0x69db7c, 0x74c0fc, 0xda77f2],
      scale: sparkle ? 0.6 : 1, rotate: { min: 0, max: 180 }, alpha: { start: 1, end: 0 },
    }).setDepth(20_600))
    particles.once('complete', () => particles.destroy())
    particles.explode(count)
  }

  private floatText(x: number, y: number, text: string, color = '#fff3a3') {
    const label = this.moment(this.label(x, y, text, color)).setStyle({ fontFamily: 'system-ui, sans-serif', fontSize: '12px', fontStyle: 'bold' }).setDepth(20_700)
    this.tweens.add({ targets: label, y: this.reducedMotion() ? y : y - 20, alpha: this.reducedMotion() ? 1 : 0, duration: 1200, onComplete: () => label.destroy() })
  }

  private syncMoments(s: GameState, o: Office) {
    const prev = this.previous
    if (!prev || prev.officeId !== o.id) return
    const customers = Object.values(s.segments).reduce((n, segment) => n + segment.customers, 0)
    const x = this.founder?.sprite.x ?? toScreen(o.w / 2, o.h / 2).x
    const y = (this.founder ? this.actorHead(this.founder).y : undefined) ?? toScreen(o.w / 2, o.h / 2).y
    if (s.month > prev.month) {
      const revenue = mrr(s) - prev.mrr, cash = s.cash - prev.cash
      if (revenue) this.floatText(x, y - 22, `${revenue > 0 ? '+' : '−'}${money(Math.abs(revenue))} MRR`, revenue > 0 ? '#b7f7c3' : '#ffb9b9')
      if (cash) this.floatText(x, y - 38, `${cash > 0 ? '+' : '−'}${money(Math.abs(cash))}`, cash > 0 ? '#b7f7c3' : '#ffb9b9')
    }
    if ((s.raised?.length ?? 0) > prev.rounds || (s.seedRound && s.seedRound.startMonth !== prev.round)) {
      this.burst(x, y - 25, 64)
      if (!this.reducedMotion()) this.cameras.main.flash(300, 255, 225, 145, false)
    }
    if (customers > prev.customers) this.salesGong(o, customers - prev.customers)
    if (o.id === s.offices[0].id && prev.hqId === o.id && prev.garage && !s.offices[0].garage) this.movingTruck(o)
    // Older saves may expose the funding round under either name.
    const funding = s as GameState & { round?: unknown }
    if (s.report?.quarter && s.report?.month !== prev.reportMonth && (funding?.round != null || funding?.seedRound != null)) this.boardVisitors(o)

    const teamIds = new Set(s.team.map((e) => e.id))
    for (const e of prev.employees) {
      if (teamIds.has(e.id)) continue
      const tile = this.walkable(...e.tile) ? e.tile : this.doorTile()
      const a = this.actors.get(e.id) ?? this.makeActor('employee', e.id, hashChar(e.id), ...tile)
      this.actors.delete(e.id)
      a.box = this.add.image(0, 0, 'carry_box').setScale(2)
      this.syncActor(a)
      this.floatText(a.sprite.x, this.actorHead(a).y - 20, `${e.name.split(' ')[0]} left the company`, '#ffd1bc')
      this.leave(a)
    }
  }

  private salesGong(o: Office, gained: number) {
    const room = o.rooms.find((r) => r.type === 'sales') ?? o.rooms.find((r) => r.type === 'ceo')
    if (!room) return
    const { x, y } = toScreen(room.x + ROOMS[room.type].w / 2, room.y + 1)
    if (this.reducedMotion()) { this.floatText(x, y - 22, `+${gained} customers`); return }
    const gong = this.moment(this.add.sprite(x, y, 'gong').setDepth(y + 2))
    this.tweens.add({ targets: gong, angle: { from: -9, to: 9 }, duration: 65, yoyo: true, repeat: 7, onComplete: () => gong.destroy() })
    this.burst(x, y - 10, 28)
    this.floatText(x, y - 22, `+${gained} customer${gained === 1 ? '' : 's'}`)
  }

  private movingTruck(o: Office) {
    if (this.reducedMotion()) return
    const y = toScreen(o.w, o.h).y + 30
    const truck = this.moment(this.add.sprite(-o.h * 32 - 48, y, 'moving_truck').setScale(2).setDepth(17_500))
    this.floatText(toScreen(...this.doorTile()).x, y - 20, 'Moving day!')
    this.tweens.add({ targets: truck, x: o.w * 32 + 48, duration: 1200, onComplete: () => truck.destroy() })
  }

  private boardVisitors(o: Office) {
    if (this.reducedMotion()) return
    const room = o.rooms.find((r) => r.type === 'meeting') ?? o.rooms.find((r) => r.type === 'ceo')
    if (!room) return
    const goals: [number, number][] = (layoutFor(room).visit ?? [[0, 1], [1, 1], [2, 1]])
      .map(([x, y]) => [room.x + x, room.y + y] as [number, number])
      .filter(([x, y]) => this.walkable(x, y))
    const [dx, dy] = this.doorTile()
    for (let i = 0; i < 3 && goals.length; i++) {
      const path = this.findPath(dx, dy, [goals[i % goals.length]])
      if (!path) continue
      const a = this.makeActor('visitor', `board-${i}`, VISITOR_CHAR, dx, dy)
      this.transientActors.add(a)
      a.sprite.setTint(0xc8d0ff)
      // Stagger their arrival so the group is visible along the route.
      a.waitTimer = this.time.delayedCall(i * 300, () => this.walk(a, path, () => {
        this.face(a, this.chairs.get(key(a.tx, a.ty))?.dir ?? 'NE')
        a.waitTimer = this.time.delayedCall(4000, () => this.leave(a))
      }))
    }
  }

  // ---------- input ----------

  private tileAt(p: Phaser.Input.Pointer) {
    const w = this.cameras.main.getWorldPoint(p.x, p.y)
    const t = tileAt(w.x, w.y)
    return { fx: t.x, fy: t.y, x: w.x, y: w.y }
  }

  private allActors() {
    return [...this.actors.values(), ...(this.visitor ? [this.visitor] : []), ...(this.founder ? [this.founder] : [])]
  }

  private actorContains(a: Actor, x: number, y: number) {
    const s = a.sprite, trim = { x: s.frame.x, y: s.frame.y, w: s.frame.width, h: s.frame.height }
    return new Phaser.Geom.Rectangle(s.x + (trim.x - s.displayOriginX) * s.scaleX, s.y + (trim.y - s.displayOriginY) * s.scaleY, trim.w * s.scaleX, trim.h * s.scaleY).contains(x, y)
  }

  private diamond(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, fill = false) {
    const points = footprint(x, y, w, h)
    if (fill) g.fillPoints(points, true)
    g.strokePoints(points, true)
  }

  private actorAtPoint(x: number, y: number): Actor | null {
    return this.allActors().filter((a) => !a.leaving && a.sprite.active && this.actorContains(a, x, y))
      .sort((a, b) => Number(this.interactionFor(b).kind === 'decision') - Number(this.interactionFor(a).kind === 'decision') ||
        b.sprite.depth - a.sprite.depth)[0] ?? null
  }

  private interactionFor(a: Actor): Interaction {
    if (a.kind === 'visitor') return { kind: 'decision', messageId: a.id }
    if (a.kind === 'founder') return this.founderMessage ? { kind: 'decision', messageId: this.founderMessage } : { kind: 'founder' }
    const msg = this.actorMessage.get(a.id)
    if (msg) return { kind: 'decision', messageId: msg }
    return a.kind === 'candidate' ? { kind: 'candidate', id: a.id } : { kind: 'employee', id: a.id }
  }

  private labelFor(a: Actor): string {
    const s = this.bridge.state!
    if (a.kind === 'visitor') return s.inbox.find((m) => m.id === a.id)?.from ?? 'Visitor'
    if (a.kind === 'founder') return 'You (founder)'
    if (a.kind === 'candidate') {
      const c = s.candidates.find((x) => x.id === a.id)
      return c ? `${c.name}: ${c.seniority} ${ROLE_LABEL[c.role].toLowerCase()} (candidate)` : 'Candidate'
    }
    const e = s.team.find((x) => x.id === a.id)
    if (!e) return ''
    const head = headRoleOf(s, e.id)
    return `${e.name}: ${head ? HEAD_LABEL[head] : ROLE_LABEL[e.role]}`
  }

  private touches() {
    return this.input.manager.pointers.filter((p) => p.isDown && p.wasTouch)
  }

  private onDown(p: Phaser.Input.Pointer) {
    this.longPress?.remove()
    this.hoverTimer?.remove()
    this.setHover(null)
    this.hoverG.clear()
    const touches = this.touches()
    if (touches.length >= 2) {
      const [a, b] = touches
      const cam = this.cameras.main
      const x = (a.x + b.x) / 2
      const y = (a.y + b.y) / 2
      this.pinch = { distance: Math.max(1, Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y)), zoom: cam.zoom,
        x: cam.scrollX + cam.width / 2 + (x - cam.width / 2) / cam.zoom,
        y: cam.scrollY + cam.height / 2 + (y - cam.height / 2) / cam.zoom }
      this.suppressTap = true
      this.lastTap = null
      this.drag = null
      return
    }
    this.suppressTap = false
    this.drag = { id: p.id, x: p.x, y: p.y, sx: this.cameras.main.scrollX, sy: this.cameras.main.scrollY, moved: false, at: this.time.now }
    if (p.wasTouch && !this.bridge.blocked && !this.bridge.build) {
      this.longPress = this.time.delayedCall(450, () => {
        if (!this.drag || this.drag.moved || !p.isDown || this.bridge.blocked || this.bridge.build) return
        this.suppressTap = true
        const { fx, fy, x, y } = this.tileAt(p)
        const a = this.actorAtPoint(x, y)
        const room = this.roomAt.get(key(fx, fy))
        this.setHover(a ? this.labelFor(a) : room ? ROOMS[room.type].name : null)
        this.hoverTimer = this.time.delayedCall(2000, () => this.setHover(null))
      })
    }
  }

  private onUp(p: Phaser.Input.Pointer, outside = false) {
    this.longPress?.remove()
    if (this.pinch || this.suppressTap) {
      if (!this.touches().length) this.pinch = null
      this.drag = null
      return
    }
    const d = this.drag
    if (!d || d.id !== p.id) return
    this.drag = null
    const distance = Math.hypot(p.x - d.x, p.y - d.y)
    if (!outside && !d.moved && (distance <= (p.wasTouch ? 12 : 6) || (!!this.bridge.build && !p.wasTouch)) && (!p.wasTouch || this.time.now - d.at <= 300)) this.onClick(p)
  }

  private onMove(p: Phaser.Input.Pointer) {
    const cam = this.cameras.main
    if (this.pinch) {
      const [a, b] = this.touches()
      if (!a || !b) return
      const z = this.pinch
      this.userZoom = Phaser.Math.Clamp(z.zoom * Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y) / z.distance, this.fitZoom(), 6)
      cam.setZoom(this.userZoom)
      cam.setScroll(z.x - cam.width / 2 - ((a.x + b.x) / 2 - cam.width / 2) / cam.zoom,
        z.y - cam.height / 2 - ((a.y + b.y) / 2 - cam.height / 2) / cam.zoom)
      this.clampCamera()
      return
    }
    if (this.suppressTap && p.isDown) return
    if (this.drag && this.drag.id === p.id && p.isDown) {
      const dx = p.x - this.drag.x
      const dy = p.y - this.drag.y
      if (this.drag.moved || Math.hypot(dx, dy) > (p.wasTouch ? 12 : 6)) {
        this.drag.moved = true
        this.longPress?.remove()
        this.hoverG.clear()
        this.setHover(null)
        if (this.bridge.build && !p.wasTouch && !this.bridge.blocked) {
          this.drag.moved = false
        } else {
          cam.setScroll(this.drag.sx - dx / cam.zoom, this.drag.sy - dy / cam.zoom)
          this.clampCamera()
          return
        }
      }
    }
    if (this.bridge.blocked || p.wasTouch) return
    const { fx, fy, x, y } = this.tileAt(p)
    const o = this.office
    const s = this.bridge.state
    if (!o || !s) return
    this.hoverG.clear()
    const build = this.bridge.build
    if (build) {
      const d = ROOMS[build.type]
      const ok = canPlace(o, build.type, fx, fy, build.roomId) && (!!build.roomId || s.cash >= d.cost)
      this.ghost.clear()
      this.ghost.fillStyle(ok ? 0x40c057 : 0xfa5252, 0.35)
      this.ghost.lineStyle(2, ok ? 0x2b8a3e : 0xc92a2a, 1)
      this.diamond(this.ghost, fx, fy, d.w, d.h, true)
      this.input.setDefaultCursor(ok ? 'copy' : 'not-allowed')
      this.setHover(ok ? `Click to place the ${d.name.toLowerCase()}` : 'Can’t place it here')
      return
    }
    const a = this.allActors().find(a => !a.leaving && a.icon?.getBounds().contains(x, y)) ?? this.actorAtPoint(x, y)
    const room = this.roomAt.get(key(fx, fy))
    if (!a && room) {
      const d = ROOMS[room.type]
      this.hoverG.lineStyle(2, 0xffd43b, 1)
      this.diamond(this.hoverG, room.x, room.y, d.w, d.h)
    }
    this.input.setDefaultCursor(a || room ? 'pointer' : 'grab')
    this.setHover(a ? this.labelFor(a) : room ? (room.type === 'ceo' ? 'Founder’s corner' : ROOMS[room.type].name) : null)
  }

  private setHover(label: string | null) {
    if (label === this.hovered) return
    this.hovered = label
    this.bridge.onHover(label)
    for (const a of this.allActors()) this.syncActor(a)
  }

  private onClick(p: Phaser.Input.Pointer) {
    if (this.bridge.blocked || !this.office) return
    const { fx, fy, x, y } = this.tileAt(p)
    if (this.bridge.build) {
      if (p.wasTouch) {
        const build = this.bridge.build
        const d = ROOMS[build.type]
        const ok = canPlace(this.office, build.type, fx, fy, build.roomId) && (!!build.roomId || (this.bridge.state?.cash ?? 0) >= d.cost)
        this.preview = { x: fx, y: fy, build: { ...build }, officeId: this.office.id }
        this.ghost.clear()
        this.ghost.fillStyle(ok ? 0x40c057 : 0xfa5252, 0.35)
        this.ghost.lineStyle(2, ok ? 0x2b8a3e : 0xc92a2a, 1)
        this.diamond(this.ghost, fx, fy, d.w, d.h, true)
        this.bridge.onPreview?.(fx, fy, ok)
      } else if (canPlace(this.office, this.bridge.build.type, fx, fy, this.bridge.build.roomId) && (this.bridge.build.roomId || (this.bridge.state?.cash ?? 0) >= ROOMS[this.bridge.build.type].cost)) this.bridge.onPlace(fx, fy)
      return
    }
    const iconActor = this.allActors().filter((a) => !a.leaving && a.icon?.active && a.icon.texture.key === 'mark' && a.icon.getBounds().contains(x, y))
      .sort((a, b) => Math.hypot(a.sprite.x - x, a.sprite.y - y) - Math.hypot(b.sprite.x - x, b.sprite.y - y))[0]
    if (iconActor) {
      this.lastTap = null
      return this.bridge.onInteract(this.interactionFor(iconActor))
    }
    const mark = [...this.roomMarks.values()].find((mk) => mk.img.getBounds().contains(x, y) || (mk.count.text && mk.count.getBounds().contains(x, y)))
    if (mark) this.lastTap = null
    if (mark) return this.bridge.onInteract({ kind: 'decision', messageId: mark.messageId })
    const a = this.actorAtPoint(x, y)
    if (a) {
      this.lastTap = null
      return this.bridge.onInteract(this.interactionFor(a))
    }
    const room = this.roomAt.get(key(fx, fy))
    if (!room) {
      if (p.wasTouch && fx >= 0 && fy >= 0 && fx < this.office.w && fy < this.office.h) {
        const last = this.lastTap
        if (last && this.time.now - last.at < 300 && Math.hypot(p.x - last.x, p.y - last.y) < 24) {
          this.fitCamera(true)
          this.lastTap = null
        } else this.lastTap = { x: p.x, y: p.y, at: this.time.now }
      }
      return
    }
    this.lastTap = null
    const msg = this.roomMarks.get(room.id)
    if (msg) return this.bridge.onInteract({ kind: 'decision', messageId: msg.messageId })
    if (room.type === 'ceo') return this.bridge.onInteract(this.founderMessage ? { kind: 'decision', messageId: this.founderMessage } : { kind: 'founder' })
    this.bridge.onInteract({ kind: 'room', officeId: this.office.id, roomId: room.id })
  }

  // ---------- loop ----------

  update(time: number) {
    if (document.hidden) return
    const s = this.bridge.state
    const o = this.office
    if (!s || !o) return


    for (const a of [...this.allActors(), ...this.transientActors]) this.syncActor(a)
    this.guide.followFounder(this.founder ? this.actorHead(this.founder) : null)

    // People get up for coffee or a meeting now and then.
    const visits = o.rooms.flatMap((r) => (layoutFor(r).visit ?? []).map(([x, y]) => [r.x + x, r.y + y] as [number, number]))
    for (const a of this.actors.values()) {
      if (a.kind !== 'employee' || a.moving || !a.seated || time < a.nextActionAt || this.actorMessage.has(a.id)) continue
      a.nextActionAt = time + 8000 + Math.random() * 16000
      if (!this.reducedMotion() && visits.length && Math.random() < 0.35) {
        const goal = visits[Math.floor(Math.random() * visits.length)]
        const path = this.findPath(a.tx, a.ty, [goal])
        if (path) this.walk(a, path, () => {
          a.waitTimer = this.time.delayedCall(2500 + Math.random() * 2500, () => this.goHome(a))
        })
      }
    }

    if (this.cameras.main.zoom >= 0.85 && time > this.nextThoughtAt) {
      this.nextThoughtAt = time + 3000 + Math.random() * 3000
      const list = [...this.actors.values()].filter((a) => a.kind === 'employee' && !a.bubble && !a.icon && !a.leaving)
      const a = list[Math.floor(Math.random() * list.length)]
      const e = a && s.team.find((x) => x.id === a.id)
      if (a && e) this.showBubble(a, thoughtFor(s, e))
    }
  }

  private showBubble(a: Actor, text: string, duration = 3600) {
    this.clearBubble(a)
    const t = this.add.text(0, 0, text, {
      fontFamily: 'system-ui, sans-serif', fontSize: '10px', color: '#1b1d22', wordWrap: { width: 80 }, align: 'center',
    }).setOrigin(0.5, 1).setResolution(6)
    const w = Math.ceil(t.width) + 8
    const h = Math.ceil(t.height) + 5
    const g = this.add.graphics()
    g.fillStyle(0x1b1d22, 1).fillRoundedRect(-w / 2 - 1, -h - 1, w + 2, h + 2, 4)
    g.fillStyle(0xffffff, 1).fillRoundedRect(-w / 2, -h, w, h, 3)
    g.fillStyle(0xffffff, 1).fillTriangle(-3, -1, 3, -1, 0, 3)
    t.setPosition(0, -2.5)
    const bubble = this.add.container(0, 0, [g, t]).setAlpha(0)
    a.bubble = bubble
    this.syncActor(a)
    this.tweens.add({ targets: bubble, alpha: 1, duration: this.reducedMotion() ? 0 : 150 })
    a.bubbleTimer = this.time.delayedCall(duration, () => {
      a.bubbleTimer = undefined
      this.tweens.add({ targets: bubble, alpha: 0, duration: this.reducedMotion() ? 0 : 200, onComplete: () => {
        bubble.destroy()
        if (a.bubble === bubble) a.bubble = undefined
      } })
    })
  }
}
