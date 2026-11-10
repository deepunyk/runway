import Phaser from 'phaser'
import { BEDROOM_FLOOR, ROOMS, reception } from '../game/offices.ts'
import { focusLabel } from '../game/sim.ts'
import type { GuideTarget } from '../game/tutorial.ts'
import type { GameState, Office } from '../game/types.ts'

// Onboarding overlays for the office scene: an arrow and pulsing outline on whatever the guide points at,
// a small product bar over the engineering pod, the founder's focus over their corner, and month-end floaters.
// OfficeScene only creates a Guide and calls sync(); everything else lives here.

const T = 16
const wx = (fx: number) => (fx + 1) * T
const wy = (fy: number) => (fy + 2) * T
const DEPTH = 20_600
const FONT = '"Pixelify Sans", monospace'

interface Rect { x: number; y: number; w: number; h: number }

export class Guide {
  private arrow: Phaser.GameObjects.Graphics
  private outline: Phaser.GameObjects.Graphics
  private productTag: Phaser.GameObjects.Container
  private productText: Phaser.GameObjects.Text
  private productBar: Phaser.GameObjects.Graphics
  private focusTag: Phaser.GameObjects.Text
  private targetKey = ''
  private last: { month: number; product: number; cash: number; officeId: string } | null = null

  private scene: Phaser.Scene

  constructor(scene: Phaser.Scene) {
    this.scene = scene
    this.outline = scene.add.graphics().setDepth(DEPTH - 1).setVisible(false)
    this.arrow = scene.add.graphics().setDepth(DEPTH + 1).setVisible(false)
    this.arrow.fillStyle(0x1b1d22, 1).fillTriangle(-7, -1, 7, -1, 0, 9)
    this.arrow.fillStyle(0xffd43b, 1).fillTriangle(-5, 0, 5, 0, 0, 7)
    this.arrow.fillStyle(0x1b1d22, 1).fillRect(-3, -9, 6, 9)
    this.arrow.fillStyle(0xffd43b, 1).fillRect(-2, -8, 4, 9)
    scene.tweens.add({ targets: this.outline, alpha: { from: 1, to: 0.25 }, duration: 520, yoyo: true, repeat: -1 })

    this.productText = this.text(0, 0, '', '#ffffff')
    this.productBar = scene.add.graphics()
    this.productTag = scene.add.container(0, 0, [this.productBar, this.productText]).setDepth(DEPTH - 2).setVisible(false)
    // Drawn on the floor layer, so people walking or waiting below your corner stay on top of it.
    this.focusTag = this.text(0, 0, '', '#fff3a3').setDepth(0.7).setVisible(false)
  }

  private text(x: number, y: number, t: string, color: string) {
    return this.scene.add.text(x, y, t, { fontFamily: FONT, fontSize: '6px', color, backgroundColor: '#2b2a3add', padding: { x: 2, y: 0 } })
      .setOrigin(0.5, 1).setResolution(6)
  }

  /** Call whenever the state, the office shown or the highlight changes. */
  sync(s: GameState, o: Office, target: GuideTarget | null | undefined) {
    const pod = o.rooms.find((r) => r.type === 'eng')
    const ceo = o.rooms.find((r) => r.type === 'ceo')

    // Product bar above the first engineering pod (or the founder's corner while it's just you).
    const builder = pod ?? ceo
    // While it's just you, the arrow pointing at you would sit on top of the tag: the HUD bar shows it anyway.
    if (builder && !(builder === ceo && target?.kind === 'founder')) {
      const d = ROOMS[builder.type]
      const cx = wx(builder.x) + (d.w * T) / 2
      const top = wy(builder.y) - 3
      this.productText.setText(`Product ${Math.round(s.product)}%`).setPosition(0, -5)
      const w = 36
      this.productBar.clear()
        .fillStyle(0x2b2a3a, 0.9).fillRect(-w / 2 - 1, -5, w + 2, 5)
        .fillStyle(0x4a4860, 1).fillRect(-w / 2, -4, w, 3)
        .fillStyle(0x69db7c, 1).fillRect(-w / 2, -4, Math.max(1, (w * s.product) / 100), 3)
      this.productTag.setPosition(cx, top + 4).setVisible(this.scene.scale.width >= 600)
    } else this.productTag.setVisible(false)

    // What the founder is doing this month.
    if (ceo) {
      const d = ROOMS.ceo
      // The bedroom's waiting area is directly below the desk: put the tag on the wall instead.
      const bedroom = o.garage && o.w <= BEDROOM_FLOOR[0]
      this.focusTag.setDepth(bedroom ? DEPTH - 2 : 0.7)
        .setText(focusLabel(s.founderFocus)).setOrigin(0.5, 0)
        .setPosition(wx(ceo.x) + (d.w * T) / 2, bedroom ? wy(ceo.y) - 24 : wy(ceo.y + d.h) + 1).setVisible(false)
    } else this.focusTag.setVisible(false)

    this.syncTarget(o, target)
    this.monthFloaters(s, o)
  }

  private rectFor(o: Office, t: GuideTarget): Rect | null {
    if (t.kind === 'room') {
      const r = o.rooms.find((x) => x.type === t.roomType)
      if (!r) return null
      const d = ROOMS[r.type]
      return { x: wx(r.x), y: wy(r.y), w: d.w * T, h: d.h * T }
    }
    if (t.kind === 'founder') {
      const r = o.rooms.find((x) => x.type === 'ceo')
      if (!r) return null
      return { x: wx(r.x + 1) - 2, y: wy(r.y + 1) - 12, w: T + 4, h: T + 12 }
    }
    const rec = reception(o)
    return { x: wx(rec.x), y: wy(rec.y), w: rec.w * T, h: rec.h * T }
  }

  private syncTarget(o: Office, t: GuideTarget | null | undefined) {
    const rect = t ? this.rectFor(o, t) : null
    const key = rect ? `${o.id}|${rect.x},${rect.y},${rect.w},${rect.h}` : ''
    if (key === this.targetKey) return
    this.targetKey = key
    this.scene.tweens.killTweensOf(this.arrow)
    if (!rect) {
      this.arrow.setVisible(false)
      this.outline.setVisible(false)
      return
    }
    this.outline.clear()
      .lineStyle(3, 0x1b1d22, 0.8).strokeRect(rect.x - 2, rect.y - 2, rect.w + 4, rect.h + 4)
      .lineStyle(2, 0xffd43b, 1).strokeRect(rect.x - 2, rect.y - 2, rect.w + 4, rect.h + 4)
      .setVisible(true)
    const ax = rect.x + rect.w / 2
    // Rooms: point into the room (their top edge carries labels); people and the entrance: from above.
    const ay = t?.kind === 'room' ? rect.y + rect.h / 2 - 2 : rect.y - 6
    this.arrow.setPosition(ax, ay - 4).setVisible(true)
    this.scene.tweens.add({ targets: this.arrow, y: ay, duration: 380, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
  }

  private monthFloaters(s: GameState, o: Office) {
    const prev = this.last
    this.last = { month: s.month, product: s.product, cash: s.cash, officeId: o.id }
    if (!prev || prev.month === s.month || prev.officeId !== o.id || o.id !== s.offices[0].id) return
    const pod = o.rooms.find((r) => r.type === 'eng')
    const ceo = o.rooms.find((r) => r.type === 'ceo')
    const dp = s.product - prev.product
    const builder = pod ?? ceo
    if (builder && Math.abs(dp) >= 0.5) this.float(wx(builder.x) + (ROOMS[builder.type].w * T) / 2, wy(builder.y) + T, `${dp > 0 ? '+' : ''}${Math.round(dp)}% product`, '#b2f2bb')
    const dc = s.cash - prev.cash
    if (ceo && Math.abs(dc) >= 500) {
      const k = Math.abs(dc) >= 10_000 ? `${Math.round(Math.abs(dc) / 1000)}k` : `${(Math.abs(dc) / 1000).toFixed(1)}k`
      this.float(wx(ceo.x) + (ROOMS.ceo.w * T) / 2, wy(ceo.y) + T + (pod ? 0 : 10), `${dc < 0 ? '-' : '+'}$${k}`, dc < 0 ? '#ffd1bc' : '#b2f2bb')
    }
  }

  private float(x: number, y: number, t: string, color: string) {
    const label = this.text(x, y, t, color).setDepth(DEPTH + 2)
    this.scene.tweens.add({ targets: label, y: y - 22, alpha: { from: 1, to: 0 }, delay: 400, duration: 2200, onComplete: () => label.destroy() })
  }
}
