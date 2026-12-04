# Local Client-Side ONNX Models

Place quantized, permissively licensed `.onnx` model weights in this directory so `Amp3D Studio` can execute 100% client-side WebGPU/WASM inference with zero cloud API calls and full offline support (cached in browser `Cache API` / `IndexedDB`):

- `cubicasa5k.onnx` — Quantized floor plan segmentation model (`walls`, `doors`, `windows` masks) used by `@openschem/adapter-plan`.
  - If this file is absent, `@openschem/adapter-plan` automatically falls back to deterministic OpenCV / Zhang-Suen adaptive thresholding vectorization.
- `onnx-community/depth-anything-v2-small` (`Apache-2.0`) — Automatically fetched and cached in IndexedDB on first use by `@huggingface/transformers` in `@openschem/adapter-photo`.
