import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Guests open the link on whatever phone they have, including older iPhones.
  build: { target: ['es2021', 'safari15'] },
})
