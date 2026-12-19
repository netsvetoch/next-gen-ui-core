import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: ['src/index.js'],
  format: 'esm',
  platform: 'browser',
  fixedExtension: true,
  dts: {
    generator: 'tsgo',
  },
  exports: true,
})
