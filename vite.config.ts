import react from '@vitejs/plugin-react'
import {defineStellarViteConfig} from '@stellar-enclosure/stellar-enclosure-web-shared/vite-plugin'
import {defineConfig, mergeConfig} from 'vitest/config'

const baseConfig = defineStellarViteConfig({
  appCode: 'tianji',
  port: 18153,
  defaultBasePath: '/',
  reactPlugin: react(),
  testGlobals: true,
})

export default defineConfig(env =>
  mergeConfig(baseConfig(env), {
    test: {
      testTimeout: 45000,
      hookTimeout: 30000,
      server: {
        deps: {
          inline: ['@stellar-enclosure/stellar-enclosure-web-shared'],
        },
      },
    },
  }),
)
