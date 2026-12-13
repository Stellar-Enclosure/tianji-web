import react from '@vitejs/plugin-react'
import {loadEnv} from 'vite'
import {egonFaviconPlugin} from '@stellar-enclosure/stellar-enclosure-web-shared/vite-plugin'
import {defineConfig} from 'vitest/config'

export default defineConfig(({mode}) => {
  const configuredBase = loadEnv(mode, process.cwd(), 'VITE_').VITE_BASE_PATH ?? '/'
  if (!configuredBase.startsWith('/') || configuredBase.startsWith('//') || /[\\?#%]/.test(configuredBase)
      || /\/{2,}/.test(configuredBase) || [...configuredBase].some(character => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)
      || configuredBase.split('/').some(segment => segment === '.' || segment === '..')) throw new Error('Invalid VITE_BASE_PATH')
  const base = configuredBase === '/' ? '/' : configuredBase.replace(/\/?$/, '/')
  return {
    base,
    plugins: [react(), egonFaviconPlugin()],
    resolve: {dedupe: ['react', 'react-dom', 'react-router-dom', 'antd', '@tanstack/react-query', 'i18next', 'react-i18next']},
    server: {host: '127.0.0.1', port: 18153, strictPort: true},
    test: {environment: 'jsdom', globals: true, fileParallelism: false, testTimeout: 20000, setupFiles: './src/test/setup.ts'},
    build: {sourcemap: false, chunkSizeWarningLimit: 900},
  }
})
