/**
 * Built-in furniture bank. Data-driven: every preset renders as a parametric
 * box proxy until a GLTF asset lands (the `modelRef` seam is already in the
 * schema).
 *
 * Clearance figures are sourced from Panero & Zelnik, “Human Dimension &
 * Interior Space” (Whitney Library of Design, 1979) — bedroom, dining and
 * workspace circulation standards; converted to metres and rounded:
 * - dressing/circulation zone in front of clothes storage: 36 in ≈ 0.9 m
 * - circulation along the side of a bed: 24 in minimum ≈ 0.6 m
 * - chair + circulation zone behind a desk or dining table edge: 30 in ≈ 0.75 m
 */
import type { FurniturePreset } from '@shared/types';

const PZ = 'Panero & Zelnik, Human Dimension & Interior Space (1979)';

export const FURNITURE_PRESETS: FurniturePreset[] = [
  // ── Seating ──
  {
    id: 'sofa-3seat',
    name: 'Sofa (3-seat)',
    category: 'seating',
    mount: 'floor',
    defaultDims: { w: 2.2, d: 0.9, h: 0.85 },
    minDims: { w: 1.4, d: 0.7, h: 0.6 },
    maxDims: { w: 4, d: 1.2, h: 1.1 },
    clearances: { front: 0.45 },
    clearanceSource: PZ,
    color: '#4a5568',
    tags: ['couch', 'living'],
  },
  {
    id: 'loveseat',
    name: 'Loveseat (2-seat)',
    category: 'seating',
    mount: 'floor',
    defaultDims: { w: 1.6, d: 0.9, h: 0.85 },
    clearances: { front: 0.45 },
    clearanceSource: PZ,
    color: '#50556e',
    tags: ['couch', 'living'],
  },
  {
    id: 'armchair',
    name: 'Armchair',
    category: 'seating',
    mount: 'floor',
    defaultDims: { w: 0.9, d: 0.85, h: 0.85 },
    clearances: { front: 0.4 },
    clearanceSource: PZ,
    color: '#553c4a',
  },
  // ── Bedroom ──
  {
    id: 'bed-king',
    name: 'King Bed',
    category: 'bedroom',
    mount: 'floor',
    defaultDims: { w: 1.8, d: 2.0, h: 0.55 },
    clearances: { sides: 0.6, front: 0.6 },
    clearanceSource: PZ,
    color: '#4a4a7a',
  },
  {
    id: 'bed-double',
    name: 'Double Bed',
    category: 'bedroom',
    mount: 'floor',
    defaultDims: { w: 1.5, d: 2.0, h: 0.55 },
    clearances: { sides: 0.6, front: 0.6 },
    clearanceSource: PZ,
    color: '#3a3a7a',
  },
  {
    id: 'bed-single',
    name: 'Single Bed',
    category: 'bedroom',
    mount: 'floor',
    defaultDims: { w: 0.9, d: 2.0, h: 0.55 },
    clearances: { sides: 0.6 },
    clearanceSource: PZ,
    color: '#2a2a6a',
  },
  {
    id: 'nightstand',
    name: 'Nightstand',
    category: 'bedroom',
    mount: 'floor',
    defaultDims: { w: 0.5, d: 0.4, h: 0.55 },
    canSupport: true,
    color: '#4b3621',
  },
  // ── Storage ──
  {
    id: 'wardrobe',
    name: 'Wardrobe',
    category: 'storage',
    mount: 'floor',
    defaultDims: { w: 1.6, d: 0.6, h: 2.1 },
    clearances: { front: 0.9 },
    clearanceSource: PZ,
    color: '#5a3e2b',
  },
  {
    id: 'dresser',
    name: 'Dresser',
    category: 'storage',
    mount: 'floor',
    defaultDims: { w: 1.2, d: 0.5, h: 0.9 },
    clearances: { front: 0.9 },
    clearanceSource: PZ,
    canSupport: true,
    color: '#6b4c30',
  },
  {
    id: 'bookshelf',
    name: 'Bookshelf',
    category: 'storage',
    mount: 'floor',
    defaultDims: { w: 0.8, d: 0.3, h: 1.8 },
    clearances: { front: 0.75 },
    clearanceSource: PZ,
    color: '#3d2b0a',
  },
  {
    id: 'cupboard',
    name: 'Cupboard',
    category: 'storage',
    mount: 'floor',
    defaultDims: { w: 0.9, d: 0.5, h: 1.8 },
    clearances: { front: 0.9 },
    clearanceSource: PZ,
    color: '#2d4a3e',
  },
  // ── Dining ──
  {
    id: 'dining-table',
    name: 'Dining Table',
    category: 'dining',
    mount: 'floor',
    defaultDims: { w: 1.6, d: 0.9, h: 0.75 },
    clearances: { front: 0.75, back: 0.75, sides: 0.75 },
    clearanceSource: PZ,
    canSupport: true,
    color: '#5c3d1e',
  },
  {
    id: 'dining-chair',
    name: 'Dining Chair',
    category: 'dining',
    mount: 'floor',
    defaultDims: { w: 0.45, d: 0.45, h: 0.9 },
    color: '#3d2b1a',
  },
  // ── Living ──
  {
    id: 'tv-unit',
    name: 'TV Unit',
    category: 'living',
    mount: 'floor',
    defaultDims: { w: 1.8, d: 0.4, h: 0.5 },
    canSupport: true,
    color: '#2c2c2c',
  },
  {
    id: 'coffee-table',
    name: 'Coffee Table',
    category: 'living',
    mount: 'floor',
    defaultDims: { w: 1.1, d: 0.6, h: 0.45 },
    canSupport: true,
    color: '#6e5021',
  },
  {
    id: 'side-table',
    name: 'Side Table',
    category: 'living',
    mount: 'floor',
    defaultDims: { w: 0.5, d: 0.5, h: 0.6 },
    canSupport: true,
    color: '#5a4a2a',
  },
  {
    id: 'tv-wall',
    name: 'TV (wall-mounted)',
    category: 'living',
    mount: 'wall',
    defaultDims: { w: 1.2, d: 0.08, h: 0.7 },
    color: '#111318',
    tags: ['screen'],
  },
  {
    id: 'shelf-wall',
    name: 'Wall Shelf',
    category: 'storage',
    mount: 'wall',
    defaultDims: { w: 0.8, d: 0.25, h: 0.05 },
    color: '#7a5a35',
  },
  {
    id: 'mirror-wall',
    name: 'Wall Mirror',
    category: 'decor',
    mount: 'wall',
    defaultDims: { w: 0.6, d: 0.03, h: 1.2 },
    color: '#9fb4c7',
  },
  {
    id: 'rug',
    name: 'Rug',
    category: 'decor',
    mount: 'floor',
    defaultDims: { w: 2.0, d: 1.4, h: 0.02 },
    canSupport: true,
    collides: false, // furniture legitimately overlaps a rug
    color: '#7a3b3b',
    tags: ['carpet'],
  },
  // ── Office ──
  {
    id: 'desk',
    name: 'Desk',
    category: 'office',
    mount: 'floor',
    defaultDims: { w: 1.4, d: 0.7, h: 0.75 },
    clearances: { front: 0.75 },
    clearanceSource: PZ,
    canSupport: true,
    color: '#4a3728',
  },
  {
    id: 'desk-chair',
    name: 'Desk Chair',
    category: 'office',
    mount: 'floor',
    defaultDims: { w: 0.6, d: 0.6, h: 1.1 },
    color: '#1a2a3a',
  },
  // ── Decor ──
  {
    id: 'plant-pot',
    name: 'Plant / Pot',
    category: 'decor',
    mount: 'floor',
    defaultDims: { w: 0.4, d: 0.4, h: 0.8 },
    color: '#2d5a1b',
  },
  {
    id: 'floor-lamp',
    name: 'Floor Lamp',
    category: 'decor',
    mount: 'floor',
    defaultDims: { w: 0.3, d: 0.3, h: 1.6 },
    color: '#7a6a3a',
  },
  {
    id: 'table-lamp',
    name: 'Table Lamp',
    category: 'decor',
    mount: 'floor',
    defaultDims: { w: 0.25, d: 0.25, h: 0.45 },
    color: '#8a7a4a',
  },
];

export const CATEGORY_LABELS: Record<FurniturePreset['category'], string> = {
  seating: 'Seating',
  bedroom: 'Bedroom',
  dining: 'Dining',
  living: 'Living',
  storage: 'Storage',
  office: 'Office',
  decor: 'Decor',
};
