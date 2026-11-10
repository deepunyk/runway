import Phaser from 'phaser'
import { mrr } from '../game/core.ts'
import { money } from '../game/format.ts'
import './touch.css'
import { ROLE_LABEL } from '../game/data.ts'
import { BEDROOM_FLOOR, CITIES, ROOMS, canPlace, headRoleOf, HEAD_LABEL, officeById, reception } from '../game/offices.ts'
import { thoughtFor } from '../game/thoughts.ts'
import type { GameState, Office, Room } from '../game/types.ts'
import type { Bridge, Interaction } from './bridge.ts'
import { LAYOUTS, anchors, receptionTiles, seatOf } from './topDownLayout.ts'
import { Guide } from './topDownGuide.ts'
import { makeTextures } from './topDownTextures.ts'
import { makeSoftOfficeArt } from './softOfficeArt.ts'
import { PEOPLE_COUNT, PEOPLE_TEXTURE_KEY, charFor, peopleFrame } from './people.ts'

const T = 16
type Dir = 'up' | 'down' | 'left' | 'right'
const DIRS: Dir[] = ['left', 'down', 'up', 'right']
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

/** Floor tile (inside the walls) → world pixel of the tile's top-left. */
const wx = (fx: number) => (fx + 1) * T
const wy = (fy: number) => (fy + 2) * T
const key = (x: number, y: number) => `${x},${y}`
// Stable staff appearances; founders use the avatar chosen at career creation.
const hashChar = (id: string) => 1 + (charFor(id) % (PEOPLE_COUNT - 1))

export class TopDownScene extends Phaser.Scene {
  private reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
  private bridge!: Bridge
  private office: Office | null = null
  private layoutSig = ''
  private insetSig = ''
  private world: Phaser.GameObjects.GameObject[] = []
  private solid: boolean[][] = []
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
  private previous: MomentSnapshot | null = null
  private momentObjects = new Set<Phaser.GameObjects.GameObject>()
  // These actors are deliberately excluded from clickable actors and idle decisions.
  private transientActors = new Set<Actor>()
  private guide!: Guide
  private cameraControls?: HTMLDivElement

  constructor() {
    super('office')
  }

  init(data: { bridge: Bridge }) {
    this.bridge = data.bridge
  }

  preload() {
    this.load.spritesheet('indoor', 'assets/indoor.png', { frameWidth: 16, frameHeight: 16, spacing: 1 })
  }

  create() {
    makeTextures(this)
    makeSoftOfficeArt(this)
    for (let c = 0; c < PEOPLE_COUNT; c++) {
      for (const dir of DIRS) {
        const frames = [peopleFrame(c, 1, dir), peopleFrame(c, 0, dir), peopleFrame(c, 2, dir), peopleFrame(c, 0, dir)]
        this.anims.create({ key: `c${c}_${dir}`, frames: this.anims.generateFrameNumbers(PEOPLE_TEXTURE_KEY, { frames }), frameRate: 8, repeat: -1 })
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
    const controls = document.createElement('div')
    controls.className = 'iso-camera-controls'
    for (const [text, label, factor] of [['−', 'Zoom out', .85], ['+', 'Zoom in', 1.18], ['Fit', 'Fit office', 0]] as const) {
      const button = document.createElement('button')
      button.type = 'button'; button.textContent = text; button.setAttribute('aria-label', label)
      button.addEventListener('click', () => {
        if (this.bridge.blocked) return
        if (!factor) this.fitCamera(true)
        else { this.userZoom = Phaser.Math.Clamp(this.cameras.main.zoom * factor, this.fitZoom(), 6); this.cameras.main.setZoom(this.userZoom); this.clampCamera() }
      })
      controls.append(button)
    }
    this.game.canvas.parentElement?.append(controls)
    this.cameraControls = controls

    const onChange = () => this.sync()
    const onMonth = () => { if (!this.reducedMotion()) this.cameras.main.flash(250, 255, 244, 214, false) }
    this.bridge.listeners.add(onChange)
    this.bridge.monthListeners.add(onMonth)
    const cleanup = () => {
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
      controls.remove()
      this.events.off('shutdown', cleanup)
      this.events.off('destroy', cleanup)
    }
    this.events.once('shutdown', cleanup)
    this.events.once('destroy', cleanup)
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
          this.burst(this.founder.sprite.x, this.founder.sprite.y - 15, 12, true)
          this.floatText(this.founder.sprite.x, this.founder.sprite.y - 28 - i * 10, u.text.split(':')[0])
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
    this.setHover(null)
    this.syncMoments(s, o)
    this.syncActors(s, o, fresh)
    this.layoutSig = sig
    this.syncMarks(s, o)
    this.syncEffects(s, o)
    this.guide.sync(s, o, this.bridge.highlight)
    if (!this.bridge.build || this.preview?.officeId !== o.id ||
      this.preview.build?.type !== this.bridge.build.type || this.preview.build?.roomId !== this.bridge.build.roomId) {
      this.preview = null
      this.ghost.clear()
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

  private image(x: number, y: number, texture: string, frame?: number) {
    const data = this.textures.get(texture).customData as { logicalScale?: number }
    return this.add.image(x, y, texture, frame).setScale(data.logicalScale ?? 1)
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
    const rec = reception(o)
    const doorXs = Array.from({ length: rec.w }, (_, i) => rec.x + 1 + i)
    const bedroom = o.garage && o.w <= BEDROOM_FLOOR[0]
    const baseFloor = bedroom ? 'floor_wood' : o.garage ? 'floor_concrete' : o.city === 'bangalore' ? 'floor_tile' : 'floor_wood'
    const wallFront = o.garage && !bedroom ? 'wall_front_brick' : 'wall_front'
    const shell = add(this.add.graphics().setDepth(-1))
    shell.fillStyle(0x52634c, .13).fillRoundedRect(12, 18, (o.w + .5) * T, (o.h + 1.2) * T, 4)
    shell.fillStyle(0x8f7a63).fillRoundedRect(12, 12, o.w * T + 8, (o.h + 1) * T + 24, 3)
    for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) add(this.image(wx(x), wy(y), baseFloor).setOrigin(0).setDepth(0))
    for (let x = 0; x < o.w; x++) add(this.image(wx(x), T, bedroom && x === 1 || !o.garage && x % 4 === 1 ? 'window' : wallFront).setOrigin(0).setDepth(1))
    for (const dx of doorXs) add(this.image(dx * T, wy(o.h), 'door').setOrigin(0).setDisplaySize(T, 5).setDepth(1))
    const sunlight = add(this.add.graphics().setDepth(.7))
    if (bedroom || !o.garage) sunlight.fillStyle(0xfff5c9, .22).fillPoints([{ x: wx(1), y: wy(0) }, { x: wx(2), y: wy(0) }, { x: wx(3.2), y: wy(2) }, { x: wx(1.6), y: wy(2) }], true)
    for (const [x, y] of receptionTiles(o)) add(this.image(wx(x), wy(y), 'floor_tile').setOrigin(0).setDepth(0.2))
    for (const dx of doorXs) add(this.image(dx * T, wy(o.h - 1), 'mat').setOrigin(0).setDepth(0.3))
    if (!bedroom) add(this.label(wx(rec.x) + (rec.w * T) / 2, wy(o.h) + 8, `${CITIES[o.city].name} entrance`, '#fff9e9'))

    this.solid = Array.from({ length: o.h }, () => Array(o.w).fill(false))
    if (bedroom) {
      add(this.image(wx(o.w - 1), wy(0), 'bed').setOrigin(0).setDepth(wy(2)))
      this.solid[0][o.w - 1] = true
      if (this.solid[1]) this.solid[1][o.w - 1] = true
    }
    for (const r of o.rooms) {
      const d = ROOMS[r.type]
      const L = LAYOUTS[r.type]
      for (let y = r.y; y < r.y + d.h; y++) {
        for (let x = r.x; x < r.x + d.w; x++) {
          this.roomAt.set(key(x, y), r)
          add(this.image(wx(x), wy(y), bedroom ? baseFloor : L.floor).setOrigin(0).setDepth(0.5))
        }
      }
      const g = add(this.add.graphics().setDepth(0.6))
      g.lineStyle(.5, 0x8b795e, 0.35).strokeRect(wx(r.x) + 1, wy(r.y) + 1, d.w * T - 2, d.h * T - 2)
      g.lineStyle(1, 0xffffff, 0.25).strokeRect(wx(r.x) + 3, wy(r.y) + 3, d.w * T - 6, d.h * T - 6)
      for (const f of L.furniture) {
        if ((f.minLevel ?? 1) > (r.level ?? 1)) continue
        const fx = r.x + f.x
        const fy = r.y + f.y
        const px = wx(fx)
        const py = wy(fy + (f.dy ?? 0))
        const img = f.tex === 'indoor' ? this.image(px, py, 'indoor', f.frame) : this.image(px, py, f.tex)
        img.setOrigin(0).setDepth(wy(fy + (f.h ?? 1)) + (f.over ? 1 : 0))
        add(img)
        if (f.solid) for (let y = fy; y < fy + (f.h ?? 1); y++) for (let x = fx; x < fx + (f.w ?? 1); x++) if (this.solid[y]) this.solid[y][x] = true
      }
      this.roomTop.set(r.id, { x: wx(r.x) + (d.w * T) / 2, y: wy(r.y) })
      if (r.type !== 'ceo') add(this.label(wx(r.x) + 3, wy(r.y + d.h) - 9, d.name, '#ffffff', 0))
    }
  }

  private label(x: number, y: number, text: string, color: string, originX = 0.5) {
    return this.add.text(x, y, text, {
      fontFamily: '"Pixelify Sans", monospace', fontSize: '6px', color, backgroundColor: '#2b2a3acc', padding: { x: 2, y: 0 },
    }).setOrigin(originX, originX === 0 ? 0 : 0.5).setResolution(6).setDepth(18_000)
  }

  private fitZoom() {
    if (!this.office) return 1
    const { top = 120, bottom = 70, left = 0 } = this.bridge.insets ?? {}
    const fit = Math.min((this.scale.width - left - 24) / ((this.office.w + 1) * T),
      Math.max(1, this.scale.height - top - bottom) / ((this.office.h + 3) * T))
    return Phaser.Math.Clamp(fit, 0.1, 4)
  }

  private fitCamera(reset: boolean) {
    if (!this.office) return
    const cam = this.cameras.main
    const { top = 120, bottom = 70, left = 0 } = this.bridge.insets ?? {}
    if (reset) this.userZoom = 0
    const zoom = this.userZoom || this.fitZoom()
    cam.setZoom(zoom)
    cam.centerOn((this.office.w + 2) * T / 2 - left / 2 / zoom, (this.office.h + 3) * T / 2 - (top - bottom) / 2 / zoom)
    this.clampCamera()
    this.cameraControls?.style.setProperty('top', `${Math.max(top + 8, this.scale.width > 760 ? 128 : 0)}px`)
  }

  private clampCamera() {
    if (!this.office) return
    const cam = this.cameras.main
    const w = (this.office.w + 2) * T
    const h = (this.office.h + 3) * T
    const { top = 120, bottom = 70, left = 0 } = this.bridge.insets ?? {}
    const visibleW = Math.max(1, cam.width - left) / cam.zoom
    const visibleH = Math.max(1, cam.height - top - bottom) / cam.zoom
    const keepW = Math.min(w, visibleW) * 0.3
    const keepH = Math.min(h, visibleH) * 0.3
    const offsetX = cam.width / 2 * (1 - 1 / cam.zoom) + left / cam.zoom
    const offsetY = cam.height / 2 * (1 - 1 / cam.zoom) + top / cam.zoom
    cam.setScroll(
      Phaser.Math.Clamp(cam.scrollX, keepW - visibleW - offsetX, w - keepW - offsetX),
      Phaser.Math.Clamp(cam.scrollY, keepH - visibleH - offsetY, h - keepH - offsetY),
    )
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

  private idleFrame(char: number, dir: Dir) {
    return peopleFrame(char, 0, dir)
  }

  private makeActor(kind: Kind, id: string, char: number, x: number, y: number): Actor {
    const shadow = this.image(0, 0, 'shadow')
    const sprite = this.add.sprite(0, 0, PEOPLE_TEXTURE_KEY, this.idleFrame(char, 'down')).setScale(.25).setOrigin(0.5, 1)
    const a: Actor = { kind, id, char, sprite, shadow, tx: x, ty: y, facing: 'down', path: [], moving: false, seated: false, nextActionAt: this.time.now + 3000 + Math.random() * 8000 }
    this.place(a, x, y)
    return a
  }

  private place(a: Actor, x: number, y: number, seated = false) {
    this.tweens.killTweensOf(a.sprite)
    a.tx = x
    a.ty = y
    a.seated = seated
    a.moving = false
    a.path = []
    a.sprite.setPosition(wx(x) + 8, wy(y) + T - (seated ? 2 : 1))
    this.syncActor(a)
  }

  private syncActor(a: Actor) {
    a.sprite.setDepth(a.sprite.y + 0.5)
    a.box?.setPosition(a.sprite.x, a.sprite.y - 5).setDepth(a.sprite.y + 1).setAlpha(a.sprite.alpha)
    a.shadow.setPosition(a.sprite.x, a.sprite.y - 1).setDepth(a.sprite.y - 0.5).setVisible(!a.seated)
    a.icon?.setPosition(a.sprite.x, a.sprite.y - 18 + (a.icon.getData('bob') ?? 0)).setDepth(20_500)
    a.bubble?.setPosition(a.sprite.x, a.sprite.y - 18).setDepth(20_400)
  }

  private face(a: Actor, dir: Dir) {
    a.facing = dir
    if (!a.moving) {
      a.sprite.anims.stop()
      a.sprite.setFrame(this.idleFrame(a.char, dir))
    }
  }

  private walk(a: Actor, path: [number, number][], onArrive?: () => void) {
    a.path = path
    a.onArrive = onArrive
    a.seated = false
    if (!a.moving) this.stepNext(a)
  }

  private stepNext(a: Actor) {
    const next = a.path.shift()
    if (!next) {
      a.moving = false
      a.sprite.anims.stop()
      a.sprite.setFrame(this.idleFrame(a.char, a.facing))
      const cb = a.onArrive
      a.onArrive = undefined
      cb?.()
      return
    }
    const [nx, ny] = next
    const dir: Dir = nx > a.tx ? 'right' : nx < a.tx ? 'left' : ny > a.ty ? 'down' : 'up'
    a.facing = dir
    a.moving = true
    if (a.sprite.anims.currentAnim?.key !== `c${a.char}_${dir}` || !a.sprite.anims.isPlaying) a.sprite.play(`c${a.char}_${dir}`)
    a.tx = nx
    a.ty = ny
    this.tweens.add({
      targets: a.sprite, x: wx(nx) + 8, y: wy(ny) + T - 1, duration: 260,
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
    const icon = this.image(0, 0, tex).setOrigin(0.5, 1)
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
    this.face(a, 'up')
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
      this.face(a, 'up')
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
        this.walk(v, path, () => this.face(v, 'up'))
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
      const img = this.image(top.x, top.y + 2, 'mark').setOrigin(0.5, 1).setDepth(20_500)
      this.tweens.add({ targets: img, y: top.y, duration: 450, yoyo: true, repeat: -1 })
      const count = this.label(top.x + 7, top.y - 6, messages.length > 1 ? String(messages.length) : '', '#fff3a3').setDepth(20_501)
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
    const label = this.moment(this.label(x, y, text, color)).setStyle({ fontFamily: 'system-ui, sans-serif', fontSize: '7px', fontStyle: 'bold' }).setDepth(20_700)
    this.tweens.add({ targets: label, y: this.reducedMotion() ? y : y - 20, alpha: this.reducedMotion() ? 1 : 0, duration: 1200, onComplete: () => label.destroy() })
  }

  private syncMoments(s: GameState, o: Office) {
    const prev = this.previous
    if (!prev || prev.officeId !== o.id) return
    const customers = Object.values(s.segments).reduce((n, segment) => n + segment.customers, 0)
    const x = this.founder?.sprite.x ?? wx(o.w / 2)
    const y = this.founder?.sprite.y ?? wy(o.h / 2)
    if (s.month > prev.month) {
      const revenue = mrr(s) - prev.mrr, cash = s.cash - prev.cash
      if (revenue) this.floatText(x, y - 42, `${revenue > 0 ? '+' : '−'}${money(Math.abs(revenue))} MRR`, revenue > 0 ? '#b7f7c3' : '#ffb9b9')
      if (cash) this.floatText(x, y - 56, `${cash > 0 ? '+' : '−'}${money(Math.abs(cash))}`, cash > 0 ? '#b7f7c3' : '#ffb9b9')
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
      a.box = this.image(0, 0, 'carry_box')
      this.syncActor(a)
      this.floatText(a.sprite.x, a.sprite.y - 22, `${e.name.split(' ')[0]} left the company`, '#ffd1bc')
      this.leave(a)
    }
  }

  private salesGong(o: Office, gained: number) {
    const room = o.rooms.find((r) => r.type === 'sales') ?? o.rooms.find((r) => r.type === 'ceo')
    if (!room) return
    const x = wx(room.x) + ROOMS[room.type].w * T - 8
    const y = wy(room.y + 1) + 8
    if (this.reducedMotion()) { this.floatText(x, y - 22, `+${gained} customers`); return }
    const gong = this.moment(this.add.sprite(x, y, 'gong').setDepth(y + 2))
    this.tweens.add({ targets: gong, angle: { from: -9, to: 9 }, duration: 65, yoyo: true, repeat: 7, onComplete: () => gong.destroy() })
    this.burst(x, y - 10, 28)
    this.floatText(x, y - 22, `+${gained} customer${gained === 1 ? '' : 's'}`)
  }

  private movingTruck(o: Office) {
    if (this.reducedMotion()) return
    const y = (o.h + 3) * T + 12
    const truck = this.moment(this.add.sprite(-24, y, 'moving_truck').setDepth(17_500))
    this.floatText(wx(this.doorTile()[0]) + 8, y - 20, 'Moving day!')
    this.tweens.add({ targets: truck, x: (o.w + 2) * T + 24, duration: 1200, onComplete: () => truck.destroy() })
  }

  private boardVisitors(o: Office) {
    if (this.reducedMotion()) return
    const room = o.rooms.find((r) => r.type === 'meeting') ?? o.rooms.find((r) => r.type === 'ceo')
    if (!room) return
    const goals: [number, number][] = (LAYOUTS[room.type].visit ?? [[0, 1], [1, 1], [2, 1]])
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
        this.face(a, 'up')
        a.waitTimer = this.time.delayedCall(4000, () => this.leave(a))
      }))
    }
  }

  // ---------- input ----------

  private tileAt(p: Phaser.Input.Pointer) {
    const w = this.cameras.main.getWorldPoint(p.x, p.y)
    return { fx: Math.floor(w.x / T) - 1, fy: Math.floor(w.y / T) - 2, x: w.x, y: w.y }
  }

  private allActors() {
    return [...this.actors.values(), ...(this.visitor ? [this.visitor] : []), ...(this.founder ? [this.founder] : [])]
  }

  private actorAtPoint(x: number, y: number): Actor | null {
    return this.allActors().filter((a) => !a.leaving && a.sprite.active && a.sprite.getBounds().contains(x, y))
      .sort((a, b) => Number(this.interactionFor(b).kind === 'decision') - Number(this.interactionFor(a).kind === 'decision') ||
        Math.hypot(a.sprite.x - x, a.sprite.y - y) - Math.hypot(b.sprite.x - x, b.sprite.y - y))[0] ?? null
  }

  private interactionFor(a: Actor): Interaction {
    if (a.kind === 'visitor') return { kind: 'decision', messageId: a.id }
    if (a.kind === 'founder') return { kind: 'founder' }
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
    if (!outside && !d.moved && distance <= (p.wasTouch ? 12 : 6) && (!p.wasTouch || this.time.now - d.at <= 300)) this.onClick(p)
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
        cam.setScroll(this.drag.sx - dx / cam.zoom, this.drag.sy - dy / cam.zoom)
        this.clampCamera()
        return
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
      this.ghost.fillStyle(ok ? 0x40c057 : 0xfa5252, 0.35).fillRect(wx(fx), wy(fy), d.w * T, d.h * T)
      this.ghost.lineStyle(2, ok ? 0x2b8a3e : 0xc92a2a, 1).strokeRect(wx(fx), wy(fy), d.w * T, d.h * T)
      this.input.setDefaultCursor(ok ? 'copy' : 'not-allowed')
      this.setHover(ok ? `Click to place the ${d.name.toLowerCase()}` : 'Can’t place it here')
      return
    }
    const a = this.actorAtPoint(x, y)
    const room = this.roomAt.get(key(fx, fy))
    if (!a && room) {
      const d = ROOMS[room.type]
      this.hoverG.lineStyle(2, 0xffd43b, 1).strokeRect(wx(room.x), wy(room.y), d.w * T, d.h * T)
    }
    this.input.setDefaultCursor(a || room ? 'pointer' : 'grab')
    this.setHover(a ? this.labelFor(a) : room ? (room.type === 'ceo' ? 'Founder’s corner' : ROOMS[room.type].name) : null)
  }

  private setHover(label: string | null) {
    if (label === this.hovered) return
    this.hovered = label
    this.bridge.onHover(label)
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
        this.ghost.fillStyle(ok ? 0x40c057 : 0xfa5252, 0.35).fillRect(wx(fx), wy(fy), d.w * T, d.h * T)
        this.ghost.lineStyle(2, ok ? 0x2b8a3e : 0xc92a2a, 1).strokeRect(wx(fx), wy(fy), d.w * T, d.h * T)
        this.bridge.onPreview?.(fx, fy, ok)
      } else this.bridge.onPlace(fx, fy)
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

    // People get up for coffee or a meeting now and then.
    const visits = o.rooms.flatMap((r) => (LAYOUTS[r.type].visit ?? []).map(([x, y]) => [r.x + x, r.y + y] as [number, number]))
    for (const a of this.actors.values()) {
      if (a.kind !== 'employee' || a.moving || !a.seated || time < a.nextActionAt || this.actorMessage.has(a.id)) continue
      a.nextActionAt = time + 8000 + Math.random() * 16000
      if (visits.length && Math.random() < 0.35) {
        const goal = visits[Math.floor(Math.random() * visits.length)]
        const path = this.findPath(a.tx, a.ty, [goal])
        if (path) this.walk(a, path, () => {
          a.waitTimer = this.time.delayedCall(2500 + Math.random() * 2500, () => this.goHome(a))
        })
      }
    }

    if (time > this.nextThoughtAt) {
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
      fontFamily: '"Pixelify Sans", monospace', fontSize: '6px', color: '#1b1d22', wordWrap: { width: 80 }, align: 'center',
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
