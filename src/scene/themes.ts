import type { Texture } from 'three';
import type { Scan, StageId } from '../data/scan';
import {
  ALEMBIC, BABEL, BALLOON, BANNER, BOOKS, CANDLE, CHEST, CLOCK, CLOCK_TOWER, CLOUD, COG, CRATE, CRYSTAL, CYPRESS, FLASK, GASLAMP, GEARS, ISLAND, LANTERN, LIGHTHOUSE, MAST,
  MUSHROOM, PALM, PAPYRUS, PARCEL, PILLAR, PIPES, PINWHEEL, PLANE_TREE, POSTBOX, ROCKS, SHELVES, SHIP, STALACTITE, TOWER, TULIP, URN, VASE, VAT, WALL, ZIGGURAT,
} from './models';
import { C } from './palette';
import {
  airmail, bottleShelf, brassPlate, caveRock, clayBrick, deckWood, envelopeTile, glyphStone, kilimGreen, kilimRed, labTile, lapisBrick, parquet, quayStone, tileBlue, tileWhite,
} from './textures';
import type { Vox } from './voxel';

export interface Theme {
  sky: string;
  fog: string;
  /** Gökyüzü ve yer ışığı. */
  ambient: [sky: string, ground: string, power: number];
  sun: [color: string, power: number];
  ground: Texture;
  block: Texture;
  trim: string;
  water: string;
  far: string;
  cloud: string;
  /** Yukarıda duran bulut ya da sarkıt. */
  above: Vox[];
  arch: string;
  tree: Vox[];
  flower: Vox[];
  /** Açıkların kılığına girdiği eşya. */
  disguise: Vox[];
  /** Ufukta sıralanan yapılar: yakın ve uzak sıra. */
  near: { parts: Vox[]; every: number; y: number };
  tall: { parts: Vox[]; every: number; y: number };
}

export const THEMES: Record<StageId, Theme> = {
  sovalye: {
    sky: '#8fd6dc', fog: '#bfe6e6', ambient: ['#eafcff', '#7f9fd0', 1.7], sun: ['#fff4dc', 2.4],
    ground: tileWhite, block: tileBlue, trim: C.turq, water: '#2b7fc0', far: '#a5d3dc', cloud: '#ffffff', above: CLOUD, arch: C.cobalt,
    tree: CYPRESS, flower: TULIP, disguise: VASE,
    near: { parts: WALL, every: 16, y: -3 }, tall: { parts: TOWER, every: 21, y: -4 },
  },
  kalkan: {
    sky: '#f7b98a', fog: '#fbd3ab', ambient: ['#fff0dc', '#b98a78', 1.6], sun: ['#ffe2b0', 2.6],
    ground: kilimRed, block: kilimGreen, trim: '#e6c98f', water: '#b5573a', far: '#e59a78', cloud: '#fff0dd', above: CLOUD, arch: '#7a1f2b',
    tree: PLANE_TREE, flower: BANNER, disguise: CHEST,
    near: { parts: WALL, every: 16, y: -1.5 }, tall: { parts: TOWER, every: 14, y: -5 },
  },
  kapi: {
    sky: '#2b3a80', fog: '#41539c', ambient: ['#cdd8ff', '#4f5fa0', 1.7], sun: ['#dfe6ff', 2.1],
    ground: quayStone, block: deckWood, trim: '#d8a765', water: '#1d4c96', far: '#6479bd', cloud: '#7d8fcb', above: CLOUD, arch: '#4a2d1a',
    tree: MAST, flower: LANTERN, disguise: CRATE,
    near: { parts: SHIP, every: 23, y: -4.2 }, tall: { parts: LIGHTHOUSE, every: 47, y: -5 },
  },
  ulak: {
    sky: '#c9a8ec', fog: '#e3cdf6', ambient: ['#fff2ff', '#a08ad0', 1.75], sun: ['#ffeccf', 2.3],
    ground: envelopeTile, block: airmail, trim: C.gold, water: '#f3e6fb', far: '#d9bdf0', cloud: '#fffaff', above: CLOUD, arch: '#6d3fa0',
    tree: POSTBOX, flower: PINWHEEL, disguise: PARCEL,
    near: { parts: ISLAND, every: 19, y: 1.5 }, tall: { parts: BALLOON, every: 17, y: 9 },
  },
  hazine: {
    sky: '#0f3336', fog: '#17484a', ambient: ['#c9fff4', '#3a6a70', 1.9], sun: ['#ffe2a0', 2.3],
    ground: caveRock, block: glyphStone, trim: '#f0c25a', water: '#e0722c', far: '#2f7672', cloud: '#1f5a5a', above: STALACTITE, arch: '#5b4526',
    tree: CRYSTAL, flower: MUSHROOM, disguise: URN,
    near: { parts: ROCKS, every: 17, y: -4 }, tall: { parts: PILLAR, every: 15, y: -5 },
  },
  antikaci: {
    sky: '#b7c25e', fog: '#d3d58c', ambient: ['#fffbe0', '#8a8a50', 1.7], sun: ['#fff0c0', 2.4],
    ground: parquet, block: brassPlate, trim: '#e9d9a8', water: '#4d5a2a', far: '#94a24c', cloud: '#eef0c0', above: CLOUD, arch: '#4a2718',
    tree: GASLAMP, flower: COG, disguise: CLOCK,
    near: { parts: GEARS, every: 19, y: -2 }, tall: { parts: CLOCK_TOWER, every: 24, y: -8 },
  },
  tercuman: {
    sky: '#f29ab0', fog: '#f8bfc4', ambient: ['#fff0ea', '#b07a98', 1.65], sun: ['#ffe6c0', 2.5],
    ground: clayBrick, block: lapisBrick, trim: C.gold, water: '#2f8f9c', far: '#d97a98', cloud: '#fff0ec', above: CLOUD, arch: '#1c3578',
    tree: PALM, flower: PAPYRUS, disguise: BOOKS,
    near: { parts: ZIGGURAT, every: 24, y: -3 }, tall: { parts: BABEL, every: 29, y: -5 },
  },
  simyaci: {
    sky: '#4c2a66', fog: '#66407f', ambient: ['#f0dcff', '#5f7a4a', 1.75], sun: ['#fff0d0', 2.2],
    ground: labTile, block: bottleShelf, trim: '#a3683c', water: '#9be22d', far: '#7d5599', cloud: '#5e3a78', above: PIPES, arch: '#33203f',
    tree: ALEMBIC, flower: CANDLE, disguise: FLASK,
    near: { parts: SHELVES, every: 19, y: -3 }, tall: { parts: VAT, every: 18, y: -5 },
  },
};

/** Baskında gökyüzü kızarır, ufuk kararır. */
const RAID = {
  sky: '#8c2f3a', fog: '#b0483f', ambient: ['#ffd9c4', '#7a4a6a', 1.6], sun: ['#ffb27a', 2.6], far: '#7a2c44', cloud: '#4f1f35',
} satisfies Partial<Theme>;
const raids = new Map<StageId, Theme>();
export function themeOf({ stage, raid }: Pick<Scan, 'stage' | 'raid'>): Theme {
  if (!raid) return THEMES[stage];
  if (!raids.has(stage)) raids.set(stage, { ...THEMES[stage], ...RAID });
  return raids.get(stage)!;
}
