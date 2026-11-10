const skins = ['#eac5a0', '#bd8764', '#8e5d45', '#f1d7bd', '#ca9b78', '#684735']
const shirts = ['#789c81', '#778fa9', '#b87e76', '#b69c67', '#9c88a7', '#65a2a1']
const hair = ['#674831', '#3c3433', '#ab7950', '#d0b185', '#574f49', '#a4a3a0']
export function characterPalette(index: number) {
  return { skin: skins[index % skins.length], shirt: shirts[(index * 5 + Math.floor(index / 6)) % shirts.length], hair: hair[(index * 3 + Math.floor(index / 3)) % hair.length] }
}

/** Smooth 64px characters, with the same directions and walking frames as the original sheet. */
export function drawCharacter(g: CanvasRenderingContext2D, index: number, pose: number, direction: number) {
  const p = characterPalette(index), step = pose === 1 ? 2 : pose === 2 ? -2 : 0
  const rounded = (x: number, y: number, w: number, h: number, r: number, color: string) => {
    g.fillStyle = color; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill()
  }
  g.fillStyle = '#463e3922'; g.beginPath(); g.ellipse(32, 59, 16, 3, 0, 0, Math.PI * 2); g.fill()
  rounded(22, 48 + step, 8, 12 - step, 3, '#475461')
  rounded(34, 48 - step, 8, 12 + step, 3, '#475461')
  rounded(20, 57 + step / 2, 11, 5, 2, '#54493f'); rounded(33, 57 - step / 2, 11, 5, 2, '#54493f')
  rounded(17, 33, 30, 21, 9, p.shirt)
  rounded(13, 35 + step, 8, 15, 4, p.skin); rounded(43, 35 - step, 8, 15, 4, p.skin)
  rounded(17, 33 + step, 5, 10, 2, p.shirt); rounded(42, 33 - step, 5, 10, 2, p.shirt)
  g.fillStyle = p.skin; g.beginPath(); g.ellipse(direction === 0 ? 29 : direction === 3 ? 35 : 32, 22, 14, 16, 0, 0, Math.PI * 2); g.fill()
  g.fillStyle = p.hair; g.beginPath(); g.ellipse(32, 15, 15, 11, 0, Math.PI, Math.PI * 2); g.lineTo(47, 22); g.quadraticCurveTo(42, 20, 39, 14); g.quadraticCurveTo(30, 23, 17, 20); g.closePath(); g.fill()
  if (direction === 2) { rounded(18, 12, 28, 23, 12, p.hair); return }
  g.fillStyle = '#473c38'
  for (const x of direction === 0 ? [23] : direction === 3 ? [41] : [26, 38]) { g.beginPath(); g.ellipse(x, 25, 1.5, 2, 0, 0, Math.PI * 2); g.fill() }
  if (direction === 1) { g.strokeStyle = '#ac795f'; g.lineWidth = 1.2; g.beginPath(); g.arc(32, 29, 3, .2, Math.PI - .2); g.stroke() }
}
