import data from '../../public/assets/iso/manifest.json' with { type: 'json' }
import type { IsoDirection } from './iso.ts'
export interface IsoFrame { atlas: string; frame: string; footprint: number[] }
interface Furniture { rooms: string[]; dirs: Partial<Record<IsoDirection | 'any', IsoFrame>> }
interface Animation { fps: number; loop: boolean; frames: Record<IsoDirection, string[]> }
export const manifest = data as unknown as {
  atlases: Record<string, string[]>;
  floors: Record<string, IsoFrame>;
  walls: Record<string, IsoFrame>;
  furniture: Record<string, Furniture>;
  characters: Record<string, { atlas: string; animations: Record<string, Animation> }>;
}
export const MODELS = Object.keys(manifest.characters)
export function furnitureFrame(name: string, dir: IsoDirection = 'NE') {
  const f = manifest.furniture[name]
  const frame = f.dirs[dir] ?? f.dirs.any
  if (!frame) throw new Error(`Missing isometric furniture ${name}/${dir}`)
  return frame
}
export function animationKey(model: string, action: string, dir: IsoDirection) { return `${model}_${action}_${dir}` }
