import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // The nightmare opponent's evaluation network: a file to be fetched, not code.
  assetsInclude: ['**/*.nnue'],
})
