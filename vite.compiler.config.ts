import { defineConfig } from 'vite'

// compiler/ with its dependencies in it, so the container image needs nothing but node and blood
export default defineConfig({
  publicDir: false,
  ssr: { noExternal: true },
  build: {
    ssr: true,
    outDir: 'dist-compiler',
    rolldownOptions: {
      input: { server: 'compiler/server.ts', warm: 'compiler/warm.ts' },
      output: { entryFileNames: '[name].mjs', chunkFileNames: '[name]-[hash].mjs' },
    },
  },
})
