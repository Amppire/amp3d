import { z } from 'zod';

export const LengthUnitSchema = z.enum(['mm', 'cm', 'm', 'in', 'ft']);
export type LengthUnit = z.infer<typeof LengthUnitSchema>;

export const OpenSchemNodeSchema = z.object({
  id: z.string(),
  x: z.number(), // Canonical millimeters
  y: z.number(), // Canonical millimeters
  locked: z.boolean().default(false),
});

export const OpenSchemOpeningSchema = z.object({
  id: z.string(),
  type: z.enum(['door', 'double_door', 'sliding_door', 'window', 'archway']),
  offsetMm: z.number().nonnegative(), // Distance from startNode along wall axis
  widthMm: z.number().positive(),
  heightMm: z.number().positive(),
  sillHeightMm: z.number().nonnegative().default(0), // 0 for doors, e.g. 900 for windows
  swingDirection: z.enum(['in-left', 'in-right', 'out-left', 'out-right']).optional(),
});

export const OpenSchemWallSchema = z.object({
  id: z.string(),
  startNodeId: z.string(),
  endNodeId: z.string(),
  thicknessMm: z.number().positive().default(150),
  heightMm: z.number().positive().default(2743), // 9 ft default
  openings: z.array(OpenSchemOpeningSchema).default([]),
});

export const OpenSchemRoomSchema = z.object({
  id: z.string(),
  name: z.string(),
  nodeIds: z.array(z.string()).min(3), // Ordered closed loop
  floorMaterial: z.string().default('hardwood'),
  ceilingHeightMm: z.number().positive().optional(),
});

export const OpenSchemReferenceLayerSchema = z.object({
  type: z.enum(['image', 'point_cloud']),
  dataUrl: z.string().optional(), // Blob/Object URL for 2D background raster
  pixelsPerMm: z.number().positive().optional(),
  originOffsetMm: z.tuple([z.number(), z.number()]).default([0, 0]),
  pointCloudBinaryKey: z.string().optional(), // Reference to IndexedDB Float32Array (XYZRGB)
  transformMatrix: z.array(z.number()).length(16).optional(),
});

export const OpenSchemDocumentSchema = z.object({
  version: z.literal('1.0.0'),
  id: z.string(),
  name: z.string().default('Untitled Space'),
  displayUnit: LengthUnitSchema.default('ft'),
  defaultCeilingHeightMm: z.number().positive().default(2743),
  defaultWallThicknessMm: z.number().positive().default(150),
  nodes: z.record(z.string(), OpenSchemNodeSchema),
  walls: z.record(z.string(), OpenSchemWallSchema),
  rooms: z.record(z.string(), OpenSchemRoomSchema).default({}),
  reference: OpenSchemReferenceLayerSchema.optional(),
});

export type OpenSchemNode = z.infer<typeof OpenSchemNodeSchema>;
export type OpenSchemOpening = z.infer<typeof OpenSchemOpeningSchema>;
export type OpenSchemWall = z.infer<typeof OpenSchemWallSchema>;
export type OpenSchemRoom = z.infer<typeof OpenSchemRoomSchema>;
export type OpenSchemReferenceLayer = z.infer<typeof OpenSchemReferenceLayerSchema>;
export type OpenSchemDocument = z.infer<typeof OpenSchemDocumentSchema>;

export function createEmptyDocument(
  overrides: Partial<Omit<OpenSchemDocument, 'version'>> = {}
): OpenSchemDocument {
  return OpenSchemDocumentSchema.parse({
    version: '1.0.0',
    id: overrides.id ?? `doc_${Date.now().toString(36)}`,
    name: overrides.name ?? 'Untitled Space',
    displayUnit: overrides.displayUnit ?? 'ft',
    defaultCeilingHeightMm: overrides.defaultCeilingHeightMm ?? 2743,
    defaultWallThicknessMm: overrides.defaultWallThicknessMm ?? 150,
    nodes: overrides.nodes ?? {},
    walls: overrides.walls ?? {},
    rooms: overrides.rooms ?? {},
    ...(overrides.reference ? { reference: overrides.reference } : {}),
  });
}
