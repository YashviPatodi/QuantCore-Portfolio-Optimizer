import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: '/QuantCore-Portfolio-Optimizer/',
  plugins: [react()],
  test: {environment: 'node'},
});
