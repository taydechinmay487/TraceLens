import { defineConfig, loadEnv, type ViteDevServer, type PreviewServer } from 'vite'
import react from '@vitejs/plugin-react'
import { handleSearch } from './server/search.ts'
import { createHandler } from './server/trace.ts'

function attach(server: ViteDevServer | PreviewServer) {
  const env = loadEnv(server.config.mode, server.config.root, [
    'X_BEARER_TOKEN',
    'REDDIT_',
    'YOUTUBE_API_KEY',
  ])
  server.middlewares.use('/api/trace', createHandler(env))
  server.middlewares.use('/api/search', handleSearch)
}
export default defineConfig({
  plugins: [react(), { name: 'feed-search', configureServer: attach, configurePreviewServer: attach }],
})
