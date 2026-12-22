import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    // Über 500 kB liegen nur nachgeladene Teile: die 3D-Ansicht (three.js, Kartenmaler3D) und die Monsterdaten
    // des Bestiariums – beide erst beim Öffnen. Der Start-Chunk liegt bei rund 430 kB (P20, docs/QUALITAET.md).
    chunkSizeWarningLimit: 650,
  },
});
