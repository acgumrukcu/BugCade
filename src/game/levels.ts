import type { Creature, StageId } from '../data/scan';
import { LEVEL as kale } from './level1';
import { LEVEL as surlar } from './level2';
import { LEVEL as liman } from './level3';
import { LEVEL as postane } from './level4';
import { LEVEL as magara } from './level5';
import { LEVEL as kule } from './level6';
import { LEVEL as babil } from './level7';
import { LEVEL as laboratuvar } from './level8';

/** x: sol kenar, y: alt kenar. */
export interface Solid {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Alttan geçilebilen, üstüne basılan platform. */
  oneWay?: boolean;
  look: 'zemin' | 'blok' | 'platform';
}

export interface Level {
  start: number;
  gateX: number;
  bossTriggerX: number;
  arena: { x0: number; x1: number };
  solids: Solid[];
  /**
   * Açıkların saklanabileceği yerler, öncelik sırasıyla. Taramada kaç bulgu
   * varsa baştan o kadarı kullanılır; creature o yere en yakışan yaratıktır.
   */
  slots: { creature: Creature; x: number; y: number; x0: number; x1: number }[];
  /** Sıradan eşyalar: kırılınca puan verir, açıklar da bunların kılığına girer. */
  vases: [x: number, y: number][];
  minions: { kind: 'bocek' | 'guve'; x: number; y: number; x0: number; x1: number }[];
  coins: [x: number, y: number][];
}

export const LEVELS: Record<StageId, Level> = {
  sovalye: kale, kalkan: surlar, kapi: liman, ulak: postane, hazine: magara, antikaci: kule, tercuman: babil, simyaci: laboratuvar,
};
