import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'
import { fileURLToPath } from 'node:url'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 3001
  },
  resolve:{
    alias:{
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    }
  }
})
