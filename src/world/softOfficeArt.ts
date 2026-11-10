import Phaser from 'phaser'
import { drawCharacter } from './characterArt.ts'

type Paint = (g: CanvasRenderingContext2D) => void
export function makeSoftOfficeArt(scene: Phaser.Scene) {
  const texture = (key: string, w: number, h: number, paint: Paint) => {
    if (scene.textures.exists(key)) scene.textures.remove(key)
    const canvas = document.createElement('canvas'); canvas.width = w * 4; canvas.height = h * 4
    const g = canvas.getContext('2d')!; g.scale(4, 4); paint(g)
    const t = scene.textures.addCanvas(key, canvas)!
    t.customData = { logicalScale: .25 }
    t.setFilter(Phaser.Textures.FilterMode.LINEAR)
  }
  const rect = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, radius = 0) => {
    g.fillStyle = color; g.beginPath(); g.roundRect(x, y, w, h, radius); g.fill()
  }
  const floor = (key: string, color: string, lines = true) => texture(key, 16, 16, g => {
    rect(g, 0, 0, 16, 16, color)
    if (lines) { g.strokeStyle = '#84674425'; g.lineWidth = .25; for (let y = 4; y <= 16; y += 4) { g.beginPath(); g.moveTo(0, y); g.lineTo(16, y); g.stroke() } g.beginPath(); g.moveTo(6, 0); g.lineTo(6, 4); g.moveTo(12, 8); g.lineTo(12, 12); g.stroke() }
  })
  floor('floor_wood', '#d6bd94'); floor('floor_carpet', '#dccba9'); floor('floor_ceo', '#dccba9')
  floor('floor_concrete', '#c4c6ba', false); floor('floor_tile', '#e0ded0', false)
  for (const [key, color] of Object.entries({ floor_eng: '#c1d0c1', floor_sales: '#c9d5bc', floor_support: '#d4c6d5', floor_meeting: '#c1d5d3' })) floor(key, color, false)
  for (const key of ['wall_front', 'wall_front_brick']) texture(key, 16, 16, g => { rect(g, 0, 0, 16, 16, '#eee4d0'); rect(g, 0, 13, 16, 3, '#b5a081'); rect(g, 0, 0, 16, .5, '#fff8e9') })
  texture('window', 16, 16, g => {
    rect(g, 0, 0, 16, 16, '#eee4d0'); rect(g, 1, 1, 14, 12, '#a98e70', 1); rect(g, 2, 2, 12, 10, '#bddbd6', .5)
    rect(g, 3, 3, 5, 3, '#e4f1e3', 1); rect(g, 7.5, 2, .6, 10, '#f8f0df'); rect(g, 2, 6.5, 12, .6, '#f8f0df'); rect(g, 0, 13, 16, 3, '#b5a081')
  })
  texture('desk', 16, 16, g => {
    rect(g, 1, 5, 14, 9, '#785f48', 1); rect(g, 1, 1, 14, 11, '#bea077', 1.5); rect(g, 2, 2, 12, .6, '#ddc69e', .3); rect(g, 2, 12, 2, 4, '#80694e', .4); rect(g, 12, 12, 2, 4, '#80694e', .4)
  })
  const computer = (key: string, phone = false) => texture(key, 16, 16, g => {
    rect(g, 4, 1, 10, 7, '#4f5c5b', .8); rect(g, 4.7, 1.7, 8.6, 5.3, '#92b6ad', .3); rect(g, 6, 3, 4, .5, '#e3f0dd', .2); rect(g, 6, 4.5, 5, .5, '#c1dbce', .2)
    rect(g, 8, 8, 2, 1.5, '#59615e', .3); rect(g, 6.5, 9, 5, .8, '#59615e', .3); rect(g, 3, 11, 8, 2.5, '#eee8d9', .6); rect(g, 12, 11, 1.5, 2.5, '#eee8d9', .6)
    if (phone) rect(g, .8, 6, 2, 5, '#59645f', .8)
  })
  computer('monitor'); computer('laptop'); computer('phoneset', true)
  texture('chair', 16, 16, g => { rect(g, 3, 3, 10, 10, '#66897b', 3); rect(g, 4, 3, 8, 3, '#89a695', 1.3); rect(g, 6.5, 12, 3, 2, '#5c6760', 1); rect(g, 3, 14, 10, .7, '#5c6760', .3) })
  texture('plant', 16, 16, g => {
    rect(g, 4, 9, 8, 6, '#bd9471', 2); rect(g, 3.5, 8.5, 9, 2, '#d6b291', .8)
    g.strokeStyle = '#6b8966'; g.lineWidth = 1; g.beginPath(); g.moveTo(8, 10); g.lineTo(8, 3); g.stroke()
    for (const [x, y, rot] of [[5, 4, -.6], [11, 3, .6], [5, 7, -.9], [11, 6, .9]]) { g.fillStyle = y % 2 ? '#79966b' : '#8fa879'; g.beginPath(); g.ellipse(x, y, 3.5, 2, rot, 0, Math.PI * 2); g.fill() }
  })
  texture('shelf', 16, 16, g => {
    rect(g, 1, 0, 14, 16, '#aa8b65', .7); rect(g, 2, 1, 12, 14, '#856f55', .3)
    const colors = ['#9fae94', '#c3a27c', '#9babb8', '#cba69e', '#d5c7a3']
    for (let row = 0; row < 3; row++) { for (let i = 0; i < 5; i++) rect(g, 2.5 + i * 2.2, 1.5 + row * 5, 1.6, 3.5, colors[(i + row) % 5], .2); rect(g, 2, 5 + row * 5, 12, 1, '#c6aa83', .2) }
  })
  texture('bed', 16, 32, g => { rect(g, 1, 0, 14, 32, '#aa8b6d', 1.5); rect(g, 2, 2, 12, 28, '#f5edda', 1.5); rect(g, 3, 3, 10, 5, '#fff9e9', 1.2); rect(g, 2, 10, 12, 20, '#91a6a0', .8); rect(g, 2, 10, 12, 2, '#b4c4b9', .5); rect(g, 4, 13, .5, 14, '#a6b9b0', .2) })
  for (const key of ['table_small', 'table_wide']) texture(key, key === 'table_wide' ? 48 : 16, 16, g => {
    const w = key === 'table_wide' ? 48 : 16
    rect(g, 1, 4, w - 2, 11, '#8b7154', 2); rect(g, 1, 2, w - 2, 11, '#c5a77e', 2); rect(g, 3, 3, w - 6, .6, '#e1c69e', .3)
  })
  texture('mat', 16, 16, g => { rect(g, 1, 4, 14, 9, '#b5a183', 1.5); rect(g, 2, 5, 12, 7, '#caba9d', 1); for (let y = 6; y < 12; y += 1.5) rect(g, 3, y, 10, .3, '#b3a083') })
  texture('counter', 16, 16, g => { rect(g, 1, 2, 14, 13, '#b7aa8d', 1); rect(g, 0, 1, 16, 5, '#e8e1cf', 1); rect(g, 2, 7, 12, 7, '#c9bea3', .7); rect(g, 7, 7, .4, 7, '#a1947d'); rect(g, 5, 9, 1, 2, '#8e897c', .3); rect(g, 10, 9, 1, 2, '#8e897c', .3) })
  texture('coffee', 16, 16, g => { rect(g, 3, 3, 10, 10, '#67766b', 1.2); rect(g, 4, 2, 8, 3, '#8c9b88', .7); rect(g, 6, 7, 4, 4, '#dbcdb2', .5); rect(g, 4, 12, 8, 1, '#4f5d53', .3) })
  texture('fridge', 16, 32, g => { rect(g, 2, 1, 12, 31, '#b8c3ba', 1.5); rect(g, 3, 2, 10, 11, '#e9ede0', 1); rect(g, 3, 14, 10, 17, '#e9ede0', 1); rect(g, 10, 6, 1, 4, '#9daea0', .4); rect(g, 10, 17, 1, 5, '#9daea0', .4) })
  for (const [key, light] of [['server', '#95bc9c'], ['server_hot', '#d89a85']]) texture(key, 16, 32, g => {
    rect(g, 2, 1, 12, 31, '#596667', 1.5)
    for (let row = 0; row < 5; row++) { rect(g, 3, 3 + row * 5, 10, 4, '#748181', .5); rect(g, 4, 4 + row * 5, 1, 1, light, .5); rect(g, 7, 4 + row * 5, 4, .4, '#a2b0a9') }
  })
  for (const key of ['cv', 'mark']) texture(key, 8, 11, g => {
    rect(g, .4, .4, 7.2, 10.2, key === 'mark' ? '#efd88e' : '#faf5e8', 1)
    g.strokeStyle = key === 'mark' ? '#aa8c4e' : '#9caa9c'; g.lineWidth = .5; g.strokeRect(.7, .7, 6.6, 9.6)
    if (key === 'mark') { g.fillStyle = '#6a593b'; g.font = 'bold 8px system-ui'; g.fillText('!', 2.3, 8.5) }
    else { rect(g, 2, 2.5, 4, 1, '#97ad9d', .4); for (let y = 5; y < 9; y += 1.5) rect(g, 2, y, 4, .4, '#b5bbaa', .2) }
  })

  const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 18 * 3 * 64
  const g = canvas.getContext('2d')!
  for (let person = 0; person < 18; person++) for (let pose = 0; pose < 3; pose++) for (let dir = 0; dir < 4; dir++) {
    g.save(); g.translate(dir * 64, (person * 3 + pose) * 64); drawCharacter(g, person, pose, dir); g.restore()
  }
  if (scene.textures.exists('people')) scene.textures.remove('people')
  scene.textures.addSpriteSheet('people', canvas as unknown as HTMLImageElement, { frameWidth: 64, frameHeight: 64 })
}
