import Phaser from 'phaser'
import { ROOMS, reception } from '../game/offices.ts'
import { focusLabel } from '../game/sim.ts'
import type { GuideTarget } from '../game/tutorial.ts'
import type { GameState, Office } from '../game/types.ts'
import { toScreen, footprint } from './iso.ts'

// Onboarding overlays for the office scene: an arrow and pulsing outline on whatever the guide points at,
// a small product bar over the engineering pod, the founder's focus over their corner, and month-end floaters.
// OfficeScene only creates a Guide and calls sync(); everything else lives here.

const DEPTH = 20_600
const FONT = 'system-ui, sans-serif'

interface Rect { x: number; y: number; w: number; h: number }

export class Guide {
  private arrow: Phaser.GameObjects.Graphics
  private outline: Phaser.GameObjects.Graphics
  private productTag: Phaser.GameObjects.Container
  private productText: Phaser.GameObjects.Text
  private productBar: Phaser.GameObjects.Graphics
  private focusTag: Phaser.GameObjects.Text
  private targetKey = ''
  private founderTarget = false
  private founderProduct = false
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
    this.focusTag = this.text(0, 0, '', '#fff3a3').setDepth(DEPTH - 2).setVisible(false)
  }

  private text(x: number, y: number, t: string, color: string) {
    return this.scene.add.text(x, y, t, { fontFamily: FONT, fontSize: '10px', color, backgroundColor: '#2b2a3add', padding: { x: 2, y: 0 } })
      .setOrigin(0.5, 1).setResolution(6)
  }

  /** Call whenever the state, the office shown or the highlight changes. */
  sync(s: GameState, o: Office, target: GuideTarget | null | undefined, roomHeads: ReadonlyMap<string, { x: number; y: number }>) {
    const pod = o.rooms.find((r) => r.type === 'eng')
    const ceo = o.rooms.find((r) => r.type === 'ceo')

    // Product bar above the first engineering pod (or the founder's corner while it's just you).
    const builder = pod ?? ceo
    // While it's just you, the arrow pointing at you would sit on top of the tag: the HUD bar shows it anyway.
    if (builder && !(builder === ceo && target?.kind === 'founder')) {
      const p = roomHeads.get(builder.id)!
      const cx = p.x, top = p.y - 8
      this.productText.setText(`Product ${Math.round(s.product)}%`).setPosition(0, -5)
      const w = 36
      this.productBar.clear()
        .fillStyle(0x2b2a3a, 0.9).fillRect(-w / 2 - 1, -5, w + 2, 5)
        .fillStyle(0x4a4860, 1).fillRect(-w / 2, -4, w, 3)
        .fillStyle(0x69db7c, 1).fillRect(-w / 2, -4, Math.max(1, (w * s.product) / 100), 3)
      this.productTag.setPosition(cx, top + 4).setVisible(true)
    } else this.productTag.setVisible(false)

    this.founderProduct = builder === ceo

    // What the founder is doing this month.
    if (ceo) {
      const p = toScreen(ceo.x + 1, ceo.y + 1)
      this.focusTag.setDepth(DEPTH - 2).setText(focusLabel(s.founderFocus)).setOrigin(0.5, 1)
        .setPosition(p.x, p.y - 50).setVisible(true)
    } else this.focusTag.setVisible(false)

    this.syncTarget(o, target)
    this.monthFloaters(s, o)
  }

  private rectFor(o: Office, t: GuideTarget): Rect | null {
    if (t.kind === 'room') {
      const r = o.rooms.find((x) => x.type === t.roomType)
      if (!r) return null
      const d = ROOMS[r.type]
      return { x: r.x, y: r.y, w: d.w, h: d.h }
    }
    if (t.kind === 'founder') {
      const r = o.rooms.find((x) => x.type === 'ceo')
      if (!r) return null
      return { x: r.x + 1, y: r.y + 1, w: 1, h: 1 }
    }
    const rec = reception(o)
    return rec
  }

  private syncTarget(o: Office, t: GuideTarget | null | undefined) {
    this.founderTarget = t?.kind === 'founder'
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
      .lineStyle(3, 0x1b1d22, 0.8).strokePoints(footprint(rect.x, rect.y, rect.w, rect.h), true)
      .lineStyle(2, 0xffd43b, 1).strokePoints(footprint(rect.x, rect.y, rect.w, rect.h), true)
      .setVisible(true)
    const p = toScreen(rect.x + rect.w / 2, rect.y + rect.h / 2)
    const ax = p.x
    // Rooms: point into the room (their top edge carries labels); people and the entrance: from above.
    const ay = p.y - (t?.kind === 'founder' ? 55 : 25)
    this.arrow.setPosition(ax, ay - 4).setVisible(true)
    if (!this.founderTarget) this.scene.tweens.add({ targets: this.arrow, y: ay, duration: 380, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
  }

  /** Follow the actual animated sprite head, including walks and frame changes. */
  followFounder(head: { x: number; y: number } | null) {
    if (!head) return
    this.focusTag.setPosition(head.x, head.y - 18)
    if (this.founderProduct) this.productTag.setPosition(head.x, head.y - 36)
    if (this.founderTarget) this.arrow.setPosition(head.x, head.y - 45 + Math.sin(this.scene.time.now / 240) * 2)
  }

  private monthFloaters(s: GameState, o: Office) {
    const prev = this.last
    this.last = { month: s.month, product: s.product, cash: s.cash, officeId: o.id }
    if (!prev || prev.month === s.month || prev.officeId !== o.id || o.id !== s.offices[0].id) return
    const pod = o.rooms.find((r) => r.type === 'eng')
    const ceo = o.rooms.find((r) => r.type === 'ceo')
    const dp = s.product - prev.product
    const builder = pod ?? ceo
    if (builder && Math.abs(dp) >= 0.5) {
      const p = toScreen(builder.x + 1, builder.y + 1)
      this.float(p.x, p.y - 60, `${dp > 0 ? '+' : ''}${Math.round(dp)}% product`, '#b2f2bb')
    }
    const dc = s.cash - prev.cash
    if (ceo && Math.abs(dc) >= 500) {
      const k = Math.abs(dc) >= 10_000 ? `${Math.round(Math.abs(dc) / 1000)}k` : `${(Math.abs(dc) / 1000).toFixed(1)}k`
      const p = toScreen(ceo.x + 1, ceo.y + 1)
      this.float(p.x, p.y - 76, `${dc < 0 ? '-' : '+'}$${k}`, dc < 0 ? '#ffd1bc' : '#b2f2bb')
    }
  }

  private float(x: number, y: number, t: string, color: string) {
    const label = this.text(x, y, t, color).setDepth(DEPTH + 2)
    this.scene.tweens.add({ targets: label, y: y - 22, alpha: { from: 1, to: 0 }, delay: 400, duration: 2200, onComplete: () => label.destroy() })
  }
}
