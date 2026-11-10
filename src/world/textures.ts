import Phaser from 'phaser'

/** Procedural indicators and transient celebration effects. */

type Ctx = CanvasRenderingContext2D

function make(scene: Phaser.Scene, key: string, w: number, h: number, draw: (g: Ctx) => void) {
  if (scene.textures.exists(key)) return
  const tex = scene.textures.createCanvas(key, w, h)!
  const g = tex.getContext()
  g.imageSmoothingEnabled = true
  draw(g)
  tex.refresh()
}

const R = (g: Ctx, c: string, x: number, y: number, w = 1, h = 1) => {
  g.fillStyle = c
  g.fillRect(x, y, w, h)
}

/** Small world UI/effect textures; furniture and surfaces come from the iso atlases. */
export function makeTextures(scene: Phaser.Scene) {
  // ----- effects and UI in the world -----
  make(scene, 'gong', 16, 16, (g) => {
    R(g, '#5a3d27', 1, 0, 2, 16)
    R(g, '#5a3d27', 13, 0, 2, 16)
    R(g, '#a0734a', 1, 0, 14, 2)
    R(g, '#7a5236', 0, 14, 16, 2)
    R(g, '#815224', 4, 3, 8, 9)
    R(g, '#b98032', 3, 5, 10, 5)
    R(g, '#d6a64b', 4, 4, 8, 6)
    R(g, '#f2ce73', 5, 4, 5, 1)
    R(g, '#9c682b', 6, 6, 4, 3)
    R(g, '#e9ba59', 7, 6, 2, 2)
  })
  make(scene, 'moving_truck', 48, 24, (g) => {
    R(g, '#383b45', 1, 17, 46, 4)
    R(g, '#a7afb9', 1, 1, 30, 17)
    R(g, '#e7e8df', 2, 2, 28, 14)
    R(g, '#c8cec9', 3, 3, 1, 12)
    R(g, '#e4ac42', 3, 11, 27, 3)
    R(g, '#3b6da5', 32, 7, 10, 12)
    R(g, '#3b6da5', 40, 12, 7, 7)
    R(g, '#a8dded', 34, 8, 6, 5)
    R(g, '#c9eff6', 35, 8, 2, 4)
    R(g, '#223c59', 34, 15, 3, 1)
    R(g, '#ffe79a', 45, 14, 2, 3)
    R(g, '#d7dce0', 44, 19, 4, 2)
    for (const x of [8, 36]) {
      R(g, '#24262d', x, 18, 7, 6)
      R(g, '#8e98a3', x + 2, 20, 3, 3)
    }
  })
  make(scene, 'carry_box', 8, 6, (g) => {
    R(g, '#8e6239', 0, 0, 8, 6)
    R(g, '#c79a63', 1, 1, 6, 4)
    R(g, '#e0b67f', 0, 0, 8, 2)
    R(g, '#f1d9a8', 3, 0, 2, 4)
  })
  make(scene, 'confetti', 2, 2, (g) => R(g, '#ffffff', 0, 0, 2, 2))
  make(scene, 'shadow', 12, 4, (g) => {
    g.fillStyle = 'rgba(0,0,0,0.25)'
    g.beginPath()
    g.ellipse(6, 2, 6, 2, 0, 0, Math.PI * 2)
    g.fill()
  })
  make(scene, 'mark', 8, 11, (g) => {
    R(g, '#1b1d22', 1, 0, 6, 11)
    R(g, '#1b1d22', 0, 1, 8, 9)
    R(g, '#ffd43b', 1, 1, 6, 9)
    R(g, '#1b1d22', 3, 2, 2, 4)
    R(g, '#1b1d22', 3, 7, 2, 2)
  })
  make(scene, 'cv', 8, 10, (g) => {
    R(g, '#1b1d22', 0, 0, 8, 10)
    R(g, '#ffffff', 1, 1, 6, 8)
    R(g, '#3b5bdb', 2, 2, 4, 1)
    R(g, '#9aa0a6', 2, 4, 4, 1)
    R(g, '#9aa0a6', 2, 6, 3, 1)
  })
  make(scene, 'smoke', 4, 4, (g) => {
    R(g, 'rgba(120,120,130,0.8)', 1, 0, 2, 4)
    R(g, 'rgba(120,120,130,0.8)', 0, 1, 4, 2)
  })
  make(scene, 'spark', 2, 2, (g) => R(g, '#ffd43b', 0, 0, 2, 2))
}
