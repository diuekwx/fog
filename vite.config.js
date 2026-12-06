export default {
  esbuild: { jsx: 'automatic' },
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  // This app deliberately includes the 3D renderer and an embedded offline map.
  build: { chunkSizeWarningLimit: 1000 },
};
