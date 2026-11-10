import Phaser from 'phaser'

/** Pixel-art textures drawn in code for things the CC0 packs don't have (office props, floors, walls). */

type Ctx = CanvasRenderingContext2D

function make(scene: Phaser.Scene, key: string, w: number, h: number, draw: (g: Ctx) => void) {
  if (scene.textures.exists(key)) return
  const tex = scene.textures.createCanvas(key, w, h)!
  const g = tex.getContext()
  g.imageSmoothingEnabled = false
  draw(g)
  tex.refresh()
}

const R = (g: Ctx, c: string, x: number, y: number, w = 1, h = 1) => {
  g.fillStyle = c
  g.fillRect(x, y, w, h)
}

/** Deterministic noise so textures look the same every load. */
function noise(seed: number) {
  let t = seed
  return () => {
    t = (t * 1103515245 + 12345) & 0x7fffffff
    return t / 0x7fffffff
  }
}

export function makeTextures(scene: Phaser.Scene) {
  // ----- floors -----
  make(scene, 'floor_wood', 16, 16, (g) => {
    R(g, '#c08f5e', 0, 0, 16, 16)
    for (let y = 0; y < 16; y += 4) {
      R(g, '#a87a4c', 0, y + 3, 16, 1)
      R(g, '#cd9c6b', 0, y, 16, 1)
      const j = (y / 4) % 2 === 0 ? 5 : 12
      R(g, '#a87a4c', j, y, 1, 3)
    }
  })
  make(scene, 'floor_concrete', 16, 16, (g) => {
    R(g, '#9a9aa0', 0, 0, 16, 16)
    const n = noise(7)
    for (let i = 0; i < 22; i++) R(g, n() > 0.5 ? '#8c8c93' : '#a7a7ad', Math.floor(n() * 16), Math.floor(n() * 16))
    R(g, '#8a8a90', 0, 15, 16, 1)
    R(g, '#8a8a90', 15, 0, 1, 16)
  })
  make(scene, 'floor_carpet', 16, 16, (g) => {
    R(g, '#d6c49f', 0, 0, 16, 16)
    for (let y = 0; y < 16; y += 2) for (let x = (y / 2) % 2; x < 16; x += 2) R(g, '#ddccaa', x, y)
  })
  const carpet = (key: string, a: string, b: string) =>
    make(scene, key, 16, 16, (g) => {
      R(g, a, 0, 0, 16, 16)
      for (let y = 0; y < 16; y += 2) for (let x = (y / 2) % 2; x < 16; x += 2) R(g, b, x, y)
    })
  carpet('floor_eng', '#c2cfbf', '#c9d5c6')
  carpet('floor_sales', '#bccdb6', '#c5d5bf')
  carpet('floor_support', '#d3c4d4', '#dacddd')
  carpet('floor_meeting', '#c0d5d3', '#c9ddda')
  make(scene, 'floor_ceo', 16, 16, (g) => {
    R(g, '#cfb284', 0, 0, 16, 16)
    for (let y = 0; y < 16; y += 4) {
      R(g, '#bea174', 0, y + 3, 16, 1)
      R(g, '#bea174', (y / 4) % 2 === 0 ? 6 : 13, y, 1, 3)
    }
  })
  make(scene, 'mat', 16, 16, (g) => {
    R(g, '#5b4636', 1, 3, 14, 10)
    R(g, '#6e5644', 2, 4, 12, 8)
  })
  make(scene, 'phoneset', 16, 16, (g) => {
    R(g, '#3a3d45', 2, 2, 8, 6)
    R(g, '#f2c94c', 3, 3, 6, 4)
    R(g, '#9aa0aa', 1, 8, 10, 2)
    R(g, '#1f2127', 11, 4, 4, 5)
    R(g, '#e03131', 12, 5, 2, 1)
  })
  make(scene, 'shelf', 16, 16, (g) => {
    R(g, '#5a3d27', 1, 0, 14, 16)
    R(g, '#7a5236', 2, 1, 12, 14)
    const cols = ['#3b5bdb', '#e03131', '#2b8a3e', '#f2c94c', '#a05ec2']
    for (let row = 0; row < 3; row++) {
      R(g, '#5a3d27', 2, 5 + row * 5, 12, 1)
      for (let i = 0; i < 5; i++) R(g, cols[(i + row) % 5], 3 + i * 2, 2 + row * 5, 1, 3)
    }
  })
  make(scene, 'fridge', 16, 32, (g) => {
    R(g, '#c9ced6', 2, 2, 12, 30)
    R(g, '#e6e9ee', 3, 3, 10, 28)
    R(g, '#9aa0aa', 3, 13, 10, 1)
    R(g, '#6b7280', 11, 6, 1, 4)
    R(g, '#6b7280', 11, 16, 1, 6)
  })
  make(scene, 'table_wide', 48, 16, (g) => {
    R(g, '#5a3d27', 1, 2, 46, 13)
    R(g, '#a0734a', 1, 2, 46, 10)
    R(g, '#b98a5e', 2, 3, 44, 2)
    R(g, '#fbfbf7', 8, 5, 6, 4)
    R(g, '#fbfbf7', 30, 6, 5, 3)
  })
  make(scene, 'floor_tile', 16, 16, (g) => {
    R(g, '#d9d4c7', 0, 0, 16, 16)
    R(g, '#c4beaf', 0, 7, 16, 1)
    R(g, '#c4beaf', 7, 0, 1, 16)
    R(g, '#c4beaf', 0, 15, 16, 1)
    R(g, '#c4beaf', 15, 0, 1, 16)
  })

  // ----- walls -----
  const wallTop = (key: string, a: string, b: string) =>
    make(scene, key, 16, 16, (g) => {
      R(g, a, 0, 0, 16, 16)
      R(g, b, 0, 0, 16, 2)
      R(g, b, 0, 14, 16, 2)
    })
  wallTop('wall_top', '#8d7864', '#6a594c')
  wallTop('wall_top_brick', '#5c5660', '#46414a')

  make(scene, 'wall_front', 16, 16, (g) => {
    R(g, '#efe3c6', 0, 0, 16, 16)
    R(g, '#e2d4b2', 0, 0, 16, 2)
    R(g, '#9b7c5c', 0, 13, 16, 3)
    R(g, '#b8946e', 0, 13, 16, 1)
  })
  make(scene, 'wall_front_brick', 16, 16, (g) => {
    R(g, '#a4564a', 0, 0, 16, 16)
    for (let y = 0; y < 13; y += 4) {
      R(g, '#8a443b', 0, y + 3, 16, 1)
      const off = (y / 4) % 2 === 0 ? 0 : 4
      for (let x = off; x < 16; x += 8) R(g, '#8a443b', x, y, 1, 3)
    }
    R(g, '#5c5660', 0, 13, 16, 3)
  })
  make(scene, 'window', 16, 16, (g) => {
    R(g, '#efe3c6', 0, 0, 16, 16)
    R(g, '#9b7c5c', 0, 13, 16, 3)
    R(g, '#6d5a47', 2, 1, 12, 11)
    R(g, '#9fd8f2', 3, 2, 10, 9)
    R(g, '#c9ecfb', 4, 3, 3, 2)
    R(g, '#6d5a47', 8, 2, 1, 9)
    R(g, '#6d5a47', 3, 6, 10, 1)
  })
  make(scene, 'garage_door', 16, 16, (g) => {
    R(g, '#b9bcc4', 0, 0, 16, 16)
    for (let y = 1; y < 13; y += 3) R(g, '#8f939c', 0, y, 16, 1)
    R(g, '#5c5660', 0, 13, 16, 3)
  })
  make(scene, 'door', 16, 16, (g) => {
    R(g, '#3a2f28', 0, 0, 16, 16)
    R(g, '#6b4f3a', 1, 0, 14, 16)
    R(g, '#8a6a4e', 2, 0, 12, 14)
    R(g, '#4f6d3f', 2, 13, 12, 3)
  })

  // ----- props -----
  make(scene, 'desk', 16, 16, (g) => {
    R(g, '#6e4e34', 0, 2, 16, 12)
    R(g, '#9c7149', 0, 2, 16, 9)
    R(g, '#b08259', 0, 2, 16, 2)
    R(g, '#55392a', 1, 13, 2, 3)
    R(g, '#55392a', 13, 13, 2, 3)
  })
  make(scene, 'desk_folding', 16, 16, (g) => {
    R(g, '#c9cdd3', 0, 3, 16, 8)
    R(g, '#e0e3e7', 0, 3, 16, 2)
    R(g, '#7d828a', 1, 11, 1, 5)
    R(g, '#7d828a', 14, 11, 1, 5)
  })
  make(scene, 'monitor', 16, 16, (g) => {
    R(g, '#24262d', 3, 0, 10, 8)
    R(g, '#5fb8f0', 4, 1, 8, 6)
    R(g, '#c8ecff', 5, 2, 4, 1)
    R(g, '#c8ecff', 5, 4, 5, 1)
    R(g, '#24262d', 7, 8, 2, 2)
    R(g, '#24262d', 5, 9, 6, 1)
    R(g, '#e8e8ec', 2, 10, 7, 2)
    R(g, '#bdbdc4', 10, 10, 2, 2)
  })
  make(scene, 'laptop', 16, 16, (g) => {
    R(g, '#3a3d45', 4, 2, 9, 6)
    R(g, '#7ad19a', 5, 3, 7, 4)
    R(g, '#d6f5e1', 6, 4, 3, 1)
    R(g, '#9aa0aa', 3, 8, 11, 2)
    R(g, '#f4e2b8', 1, 6, 2, 3)
    R(g, '#ffffff', 1, 6, 2, 1)
  })
  make(scene, 'chair', 16, 16, (g) => {
    R(g, '#2f3440', 4, 4, 8, 7)
    R(g, '#454c5c', 5, 5, 6, 5)
    R(g, '#2f3440', 7, 11, 2, 3)
    R(g, '#2f3440', 4, 14, 8, 1)
  })
  const rack = (key: string, led: string) =>
    make(scene, key, 16, 32, (g) => {
      R(g, '#1f2127', 1, 2, 14, 30)
      R(g, '#33363f', 2, 3, 12, 28)
      for (let y = 5; y < 30; y += 4) {
        R(g, '#1f2127', 3, y, 10, 3)
        R(g, led, 4, y + 1)
        R(g, y % 8 === 1 ? led : '#2f6b3a', 6, y + 1)
        R(g, '#5a5f6b', 9, y + 1, 3, 1)
      }
    })
  rack('server', '#4ade80')
  rack('server_hot', '#ff4d4d')
  make(scene, 'whiteboard', 32, 16, (g) => {
    R(g, '#8d939b', 1, 1, 30, 12)
    R(g, '#fbfbf7', 2, 2, 28, 10)
    R(g, '#3b5bdb', 4, 4, 9, 1)
    R(g, '#3b5bdb', 4, 6, 6, 1)
    R(g, '#e03131', 4, 8, 8, 1)
    R(g, '#2b8a3e', 16, 9, 2, 2)
    R(g, '#2b8a3e', 19, 7, 2, 4)
    R(g, '#2b8a3e', 22, 5, 2, 6)
    R(g, '#2b8a3e', 25, 3, 2, 8)
    R(g, '#6c727a', 6, 13, 20, 1)
  })
  make(scene, 'tv', 32, 16, (g) => {
    R(g, '#16171c', 2, 1, 28, 12)
    R(g, '#14304a', 3, 2, 26, 10)
    const pts = [10, 9, 9, 8, 8, 6, 7, 5, 4, 4, 3]
    pts.forEach((y, i) => R(g, '#4ade80', 5 + i * 2, y + 1, 2, 1))
    R(g, '#ffd43b', 24, 3, 3, 1)
    R(g, '#16171c', 14, 13, 4, 2)
  })
  make(scene, 'crt', 32, 16, (g) => {
    R(g, '#c7c0ad', 7, 1, 18, 13)
    R(g, '#2a2c33', 9, 3, 14, 9)
    const pts = [9, 8, 8, 7, 5, 4]
    pts.forEach((y, i) => R(g, '#4ade80', 10 + i * 2, y, 2, 1))
    R(g, '#8c8676', 10, 14, 12, 2)
  })
  make(scene, 'map', 32, 16, (g) => {
    R(g, '#7a5a3c', 1, 1, 30, 12)
    R(g, '#4a90c2', 2, 2, 28, 10)
    R(g, '#6cbf62', 4, 3, 6, 4)
    R(g, '#6cbf62', 6, 7, 3, 4)
    R(g, '#6cbf62', 13, 3, 5, 3)
    R(g, '#6cbf62', 14, 6, 3, 4)
    R(g, '#6cbf62', 20, 3, 8, 4)
    R(g, '#6cbf62', 25, 8, 3, 2)
    R(g, '#e03131', 7, 4, 1, 1)
    R(g, '#e03131', 22, 4, 1, 1)
    R(g, '#e03131', 15, 7, 1, 1)
  })
  make(scene, 'calendar', 16, 16, (g) => {
    R(g, '#e5e5e5', 2, 1, 12, 12)
    R(g, '#ffffff', 3, 4, 10, 8)
    R(g, '#e03131', 2, 1, 12, 3)
    R(g, '#ffffff', 5, 2, 6, 1)
    for (let y = 5; y < 12; y += 2) for (let x = 4; x < 12; x += 2) R(g, '#9aa0a6', x, y)
    R(g, '#e03131', 8, 9, 1, 1)
  })
  make(scene, 'counter', 16, 16, (g) => {
    R(g, '#8a6a4e', 0, 0, 16, 16)
    R(g, '#d9d4c7', 0, 0, 16, 4)
    R(g, '#6b4f3a', 2, 6, 12, 1)
    R(g, '#c9a27a', 7, 9, 2, 1)
  })
  make(scene, 'coffee', 16, 16, (g) => {
    R(g, '#2f3138', 4, 0, 8, 10)
    R(g, '#4a4d57', 5, 1, 6, 3)
    R(g, '#ff6b6b', 10, 5, 1, 1)
    R(g, '#1f2127', 6, 6, 4, 2)
    R(g, '#ffffff', 6, 8, 3, 2)
    R(g, '#6b3f1f', 6, 8, 3, 1)
  })
  make(scene, 'booth', 16, 32, (g) => {
    R(g, '#2b4d7a', 1, 2, 14, 30)
    R(g, '#9fd8f2', 3, 5, 10, 22)
    R(g, '#c9ecfb', 4, 6, 3, 8)
    R(g, '#2b4d7a', 3, 15, 10, 1)
    R(g, '#24262d', 9, 18, 3, 4)
    R(g, '#ffd43b', 4, 2, 8, 2)
  })
  make(scene, 'easel', 16, 32, (g) => {
    R(g, '#7a5a3c', 3, 14, 1, 18)
    R(g, '#7a5a3c', 12, 14, 1, 18)
    R(g, '#7a5a3c', 8, 14, 1, 16)
    R(g, '#fbfbf7', 1, 3, 14, 13)
    R(g, '#8d939b', 1, 3, 14, 1)
    R(g, '#2b8a3e', 3, 12, 2, 2)
    R(g, '#2b8a3e', 6, 10, 2, 4)
    R(g, '#2b8a3e', 9, 7, 2, 7)
    R(g, '#e03131', 3, 6, 9, 1)
    R(g, '#e03131', 10, 5, 2, 1)
  })
  make(scene, 'jobboard', 16, 16, (g) => {
    R(g, '#7a5a3c', 1, 1, 14, 12)
    R(g, '#c69c6d', 2, 2, 12, 10)
    R(g, '#ffffff', 3, 3, 4, 4)
    R(g, '#fff3a3', 8, 4, 5, 3)
    R(g, '#ffffff', 5, 8, 6, 3)
    R(g, '#e03131', 4, 3, 1, 1)
    R(g, '#e03131', 10, 4, 1, 1)
    R(g, '#7a5a3c', 7, 13, 2, 3)
  })
  make(scene, 'boxes', 16, 16, (g) => {
    R(g, '#a77b4a', 1, 6, 9, 9)
    R(g, '#c79a63', 1, 6, 9, 2)
    R(g, '#a77b4a', 7, 2, 8, 8)
    R(g, '#d8ae76', 7, 2, 8, 2)
    R(g, '#e8d3a6', 10, 4, 2, 4)
  })
  const table = (key: string, w: number, h: number) =>
    make(scene, key, w, h, (g) => {
      R(g, '#5a3d27', 1, 2, w - 2, h - 3)
      R(g, '#a0734a', 1, 2, w - 2, h - 6)
      R(g, '#b98a5e', 2, 3, w - 4, 2)
      R(g, '#8a603c', 1, h - 5, w - 2, 1)
      R(g, '#4a3220', 2, h - 4, 2, 4)
      R(g, '#4a3220', w - 4, h - 4, 2, 4)
    })
  table('table_long', 48, 32)
  table('table_small', 16, 16)
  make(scene, 'bed', 16, 32, (g) => {
    R(g, '#5a3d27', 1, 1, 14, 30)
    R(g, '#f4efe2', 2, 2, 12, 6)
    R(g, '#ffffff', 3, 3, 10, 4)
    R(g, '#3b5bdb', 2, 9, 12, 20)
    R(g, '#4d6ef0', 2, 9, 12, 3)
    R(g, '#2f49b0', 2, 26, 12, 3)
    R(g, '#e9e4d4', 5, 15, 3, 2)
  })
  make(scene, 'sofa', 32, 16, (g) => {
    R(g, '#3b5bdb', 0, 2, 32, 7)
    R(g, '#2f49b0', 0, 8, 32, 6)
    R(g, '#4d6ef0', 2, 9, 13, 4)
    R(g, '#4d6ef0', 17, 9, 13, 4)
    R(g, '#2f49b0', 0, 2, 3, 12)
    R(g, '#2f49b0', 29, 2, 3, 12)
  })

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
