import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: [
    '@openschem/schema',
    '@openschem/core',
    '@openschem/adapter-plan',
    '@openschem/adapter-photo',
    '@openschem/adapter-depth',
  ],
  webpack: (config, { isServer }) => {
    config.resolve.alias = {
      ...config.resolve.alias,
      canvas: false,
      sharp: false,
      'onnxruntime-node': false,
      'ort-wasm-simd-threaded.asyncify.wasm': false,
      'ort.webgpu.bundle.min.mjs': false,
    };
    if (!isServer) {
      config.resolve.conditionNames = ['browser', 'import', 'module', 'default'];
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        path: false,
        crypto: false,
      };
    }
    return config;
  },
};

export default nextConfig;
