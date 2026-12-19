import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: ['src/index.js'],
  format: 'esm',
  platform: 'browser',
  fixedExtension: true,
  copy: ['src/positioning.css'],
  dts: {
    generator: 'tsgo',
  },
  exports: {
    customExports(exports) {
      exports['./positioning.css'] = './dist/positioning.css'
      return exports
    },
  },
})
