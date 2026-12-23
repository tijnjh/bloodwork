/// <reference types="vitest/config" />
import process from 'node:process'
import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
  ],
  server: {
    port: 4040,
    proxy: {
      '/api': {
        target: `http://127.0.0.1:${process.env.COMPILER_PORT ?? 4041}`,
        changeOrigin: true,
        rewrite: path => path.replace(/^\/api/, ''),
      },
    },
  },
  test: {
    include: ['test/**/*.test.ts'],
  },
})
