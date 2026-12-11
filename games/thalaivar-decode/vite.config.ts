import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `npm run build` -> dist/ for vaagaimedia.in/rajinikanth/thalaivar-decode/
// `npm run build:single` -> dist-single/index.html, one self-contained file (used for the preview).
export default defineConfig(({ mode }) => mode === 'single'
  ? { base: './', plugins: [react(), viteSingleFile()], build: { outDir: 'dist-single' } }
  : { base: '/rajinikanth/thalaivar-decode/', plugins: [react()], build: { outDir: 'dist' } });
