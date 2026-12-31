import type { OpenSchemFixtureCategory } from '@openschem/schema';

export interface FixturePreset {
  id: string;
  name: string;
  category: OpenSchemFixtureCategory;
  widthMm: number;
  depthMm: number;
  heightMm: number;
  elevationMm?: number;
  color: string;
}

export const FIXTURE_CATALOG: FixturePreset[] = [
  {
    id: 'sofa_3seat',
    name: '3-Seat Sofa',
    category: 'sofa',
    widthMm: 2200,
    depthMm: 950,
    heightMm: 820,
    color: '#475569',
  },
  {
    id: 'bed_queen',
    name: 'Queen Bed',
    category: 'bed',
    widthMm: 1524,
    depthMm: 2032,
    heightMm: 560,
    color: '#64748b',
  },
  {
    id: 'dining_table',
    name: 'Dining Table',
    category: 'table',
    widthMm: 1800,
    depthMm: 950,
    heightMm: 750,
    color: '#92400e',
  },
  {
    id: 'office_desk',
    name: 'Office Desk',
    category: 'desk',
    widthMm: 1500,
    depthMm: 750,
    heightMm: 740,
    color: '#78350f',
  },
  {
    id: 'lounge_chair',
    name: 'Lounge Chair',
    category: 'chair',
    widthMm: 820,
    depthMm: 850,
    heightMm: 800,
    color: '#334155',
  },
  {
    id: 'kitchen_counter',
    name: 'Kitchen Counter',
    category: 'counter',
    widthMm: 2400,
    depthMm: 650,
    heightMm: 900,
    color: '#cbd5e1',
  },
  {
    id: 'refrigerator',
    name: 'Refrigerator',
    category: 'appliance',
    widthMm: 900,
    depthMm: 750,
    heightMm: 1800,
    color: '#94a3b8',
  },
  {
    id: 'wardrobe',
    name: 'Wardrobe Cabinet',
    category: 'cabinet',
    widthMm: 1600,
    depthMm: 600,
    heightMm: 2100,
    color: '#6b4c35',
  },
];
