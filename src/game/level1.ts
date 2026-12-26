import { block, ground, plat, wall } from './build';
import type { Level } from './levels';

/** Şifreli Kale */
export const LEVEL: Level = {
  start: 3,
  gateX: 112,
  bossTriggerX: 116.5,
  arena: { x0: 113.5, x1: 137 },
  solids: [
    ground(-6, 26),
    ground(29, 52),
    ground(57, 84),
    ground(88, 144),
    wall(-6, 6),
    wall(137, 7),
    plat(9, 2.4, 4),
    plat(14, 4.6, 4),
    block(33, 3, 2),
    block(36, 4, 4),
    plat(42, 4.6, 5),
    plat(53.2, 1.4, 2.6),
    plat(62, 2.4, 4),
    plat(67.5, 4.6, 5),
    plat(74, 2.4, 4),
    block(80, 3, 2),
    plat(93, 2.4, 4),
    plat(103, 2.4, 4),
    plat(117, 2.8, 4),
    plat(129, 2.8, 4),
  ],

  slots: [
    { creature: 'kaplumbaga', x: 20, y: 0, x0: 14, x1: 25 },
    { creature: 'kilit', x: 45, y: 4.6, x0: 42.6, x1: 46.4 },
    { creature: 'zincir', x: 70, y: 4.6, x0: 63, x1: 77 },
    { creature: 'hirsiz', x: 100, y: 0, x0: 90, x1: 110 },
    { creature: 'sertifika', x: 60, y: 0, x0: 58, x1: 66 },
    { creature: 'kaplumbaga', x: 49.5, y: 0, x0: 41, x1: 51 },
    { creature: 'kilit', x: 81.5, y: 2, x0: 80.6, x1: 82.4 },
    { creature: 'kaplumbaga', x: 31, y: 0, x0: 30, x1: 32.2 },
    { creature: 'sertifika', x: 95, y: 2.4, x0: 93.6, x1: 96.4 },
    { creature: 'kilit', x: 76, y: 2.4, x0: 74.6, x1: 77.4 },
    { creature: 'kilit', x: 105, y: 2.4, x0: 103.6, x1: 106.4 },
    { creature: 'zincir', x: 11, y: 2.4, x0: 8, x1: 14 },
  ],

  vases: [
    [11, 2.4], [16, 4.6], [23.5, 0], [31, 0], [43.4, 4.6], [49.5, 0],
    [60, 0], [64, 2.4], [68.6, 4.6], [76, 2.4], [90, 0], [95, 2.4], [105, 2.4], [108, 0],
  ],

  minions: [
    { kind: 'bocek', x: 12, y: 0, x0: 9, x1: 15 },
    { kind: 'bocek', x: 38, y: 4, x0: 36.6, x1: 39.4 },
    { kind: 'guve', x: 48, y: 1.6, x0: 43, x1: 51 },
    { kind: 'bocek', x: 62, y: 0, x0: 59, x1: 66 },
    { kind: 'bocek', x: 73, y: 0, x0: 69, x1: 78 },
    { kind: 'guve', x: 81, y: 4, x0: 77, x1: 87 },
    { kind: 'bocek', x: 93, y: 0, x0: 90, x1: 97 },
    { kind: 'guve', x: 104, y: 3.6, x0: 99, x1: 109 },
  ],

  coins: [
    [6, 1], [7, 1], [10, 3.4], [11, 3.4], [12, 3.4], [15, 5.6], [16, 5.6], [17, 5.6],
    [26.5, 2.6], [27.5, 3.1], [28.5, 2.6], [34.5, 3], [40.7, 6], [41.5, 6.4],
    [54, 2.6], [55, 2.6], [63, 3.4], [64, 3.4], [65, 3.4], [69, 5.6], [71, 5.6],
    [75, 3.4], [76, 3.4], [84.8, 3.4], [86, 3.9], [87.2, 3.4],
    [94, 3.4], [95, 3.4], [96, 3.4], [104, 3.4], [105, 3.4], [106, 3.4],
  ],
};
