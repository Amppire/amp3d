# Amp3D

Amp3D is a monorepo for parametric floor-plan drafting, spatial reconstruction, and interactive 2D/3D architectural modeling built around the **OpenSchem** (`@openschem/*`) schema and ingestion pipeline.

## Repository Structure

```text
amp3d/
├── apps/
│   └── amp3d-studio/              # Next.js 16 + React 19 interactive 2D/3D studio
└── packages/
    ├── openschem-schema/          # Canonical Zod schemas, units, and adapter interfaces
    ├── openschem-core/            # Graph builder, orthogonalizer, scale solver, polygonizer
    ├── openschem-adapter-plan/    # 2D floor-plan image segmentation & vectorization
    ├── openschem-adapter-depth/   # Mobile RGB-D / LiDAR point-cloud cross-section adapter
    └── openschem-adapter-photo/   # Single-photo depth estimation (Depth Anything V2) & RANSAC
```

## Architecture

All ingestion adapters produce a canonical `OpenSchemDocument` (stored in millimeters) using `@openschem/core` and `@openschem/schema`, which powers both the 2D drafting canvas and the procedural 3D viewport in `amp3d-studio`.

```mermaid
flowchart LR
  Plan["2D Floor Plan\n(@openschem/adapter-plan)"] --> Core["@openschem/core\nGraph, Orthogonalize, Scale, Rooms"]
  Depth["RGB-D / LiDAR\n(@openschem/adapter-depth)"] --> Core
  Photo["Single Photo\n(@openschem/adapter-photo)"] --> Core
  Core --> Doc["OpenSchemDocument\n(@openschem/schema)"]
  Doc --> Studio2D["2D Drafting Stage\n(Konva)"]
  Doc --> Studio3D["3D Viewport\n(React Three Fiber)"]
```

## Packages

### `@openschem/schema`
Defines the canonical `OpenSchemDocument` (`version: '1.0.0'`) using Zod:
- **Primitives**: `OpenSchemNode` (canonical millimeter coordinates), `OpenSchemWall` (thickness, height, openings), `OpenSchemOpening` (`door`, `double_door`, `sliding_door`, `window`, `archway`), `OpenSchemRoom` (closed node loops and floor materials), and `OpenSchemReferenceLayer` (`image` or `point_cloud`).
- **Units**: Length conversion and formatting helpers supporting `mm`, `cm`, `m`, `in`, and `ft`.
- **Adapter Contract**: `OpenSchemAdapter`, `IngestOptions`, `IngestResult`, and progress stage types.

### `@openschem/core`
Core geometric processing for converting raw wall segments into a clean parametric building graph:
- **Graph Builder** (`graph-builder.ts`): Snaps endpoints within a configurable tolerance and constructs nodes and walls.
- **Orthogonalizer** (`orthogonalize.ts`): Snaps near-orthogonal wall angles to cardinal axes.
- **Scale Solver** (`scale-solver.ts`): Rescales documents from reference measurements.
- **Polygonizer** (`polygonize.ts`): Extracts closed room loops from wall graphs.

### `@openschem/adapter-plan`
Ingests 2D floor-plan raster images (`PlanAdapter`):
- Segments walls, doors, and windows via ONNX (`onnxruntime-web`), with an adaptive thresholding fallback when weights are not loaded.
- Vectorizes wall centerlines (`@techstark/opencv-js`), estimates scale from detected doors, and attaches openings to walls.

### `@openschem/adapter-depth`
Ingests mobile RGB-D / LiDAR bundles (`DepthAdapter`):
- Unprojects depth buffers to metric 3D world coordinates (`rgbd-parser.ts`).
- Slices a horizontal band around `1100–1300 mm` above the floor (`cross-section.ts`) to extract wall segments and attaches the 3D point cloud reference.

### `@openschem/adapter-photo`
Ingests single room photographs (`PhotoAdapter`):
- Estimates relative depth with Depth Anything V2 Small (`@huggingface/transformers`).
- Back-projects a 3D ghost point cloud and fits dominant vertical wall planes via RANSAC (`ransac-planes.ts`).

## Studio Application (`apps/amp3d-studio`)

`amp3d-studio` is a Next.js 16 (React 19) web application combining a 2D drafting canvas and a 3D procedural viewport:

- **2D Drafting (`src/components/canvas2d/`)**: Interactive Konva stage (`DraftingStage`) with endpoint/axis snapping (`snapEngine.ts`), wall/opening rendering (`WallLayer`), live dimensions (`DimensionLayer`), background reference overlay (`ReferenceLayer`), and interactive scale calibration (`ScaleCalibrator`).
- **3D Viewport (`src/components/viewport3d/`)**: React Three Fiber scene (`SceneCanvas`) with orbit/walkthrough camera modes (`CameraRig`), CSG-cut procedural walls/floors (`ProceduralBuilding` using `three-bvh-csg` and `earcut`), ghost point-cloud overlay (`GhostPointCloud`), and 3D point-to-point measurement (`LaserMeasure3D`).
- **State & History (`src/store/`)**: Zustand store (`useStudioStore`) with undo/redo history via `zundo` (`Cmd/Ctrl+Z`, `Cmd/Ctrl+Shift+Z`).
- **Background Ingestion (`src/workers/ingest.worker.ts`)**: Runs adapters off the main thread and persists point-cloud buffers in IndexedDB (`src/lib/pointCloudStore.ts`).
- **Toolbar & Panels (`src/components/toolbar/`)**: Import modal, property inspector, and export menu.

## Getting Started

### Prerequisites

- **Node.js** `>= 22.0.0`
- **pnpm** `>= 9.0.0` (`packageManager: pnpm@9.15.4`)

### Install Dependencies

```bash
pnpm install
```

### Workspace Commands

All tasks are orchestrated from the repository root via Turborepo:

```bash
pnpm dev        # Start development servers
pnpm build      # Build all packages and apps
pnpm typecheck  # Run TypeScript type checking across the workspace
pnpm test       # Run Vitest unit tests across all packages and apps
pnpm lint       # Run linting
pnpm clean      # Remove build outputs (.next, dist)
```
