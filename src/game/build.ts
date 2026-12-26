import type { Solid } from './levels';

/** Bölüm haritalarını kuran kısa yardımcılar. */
export const ground = (x0: number, x1: number): Solid => ({ x: x0, y: -6, w: x1 - x0, h: 6, look: 'zemin' });
export const block = (x: number, w: number, h: number): Solid => ({ x, y: 0, w, h, look: 'blok' });
/** y: basılan üst yüzey. */
export const plat = (x: number, y: number, w: number): Solid => ({ x, y: y - 0.6, w, h: 0.6, oneWay: true, look: 'platform' });
export const wall = (x: number, w: number): Solid => ({ x, y: 0, w, h: 14, look: 'blok' });
