import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { scanVaultImageWithGemini } from './netlify/functions/_lib/vaultVisionServer';

/**
 * Local-dev-only Vite middleware exposing `/api/vault-scan` using `GEMINI_API_KEY`
 * from `.env.local` (or shell env) so Material Vault Vision scans work seamlessly on localhost.
 */
function localVaultVisionPlugin(env: Record<string, string>): Plugin {
  return {
    name: 'orgforge-local-vault-vision',
    configureServer(server) {
      server.middlewares.use('/api/vault-scan', async (req, res, next) => {
        if (req.method !== 'POST') {
          next();
          return;
        }
        try {
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          }
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as {
            imageBase64?: string;
            mimeType?: string;
          };

          const apiKey = (env.GEMINI_API_KEY || process.env.GEMINI_API_KEY || '').trim();
          const result = await scanVaultImageWithGemini(
            String(body.imageBase64 ?? ''),
            String(body.mimeType ?? 'image/jpeg'),
            {
              apiKey,
              liteModel: env.GEMINI_VAULT_LITE_MODEL || process.env.GEMINI_VAULT_LITE_MODEL,
              flashModel: env.GEMINI_VAULT_FLASH_MODEL || process.env.GEMINI_VAULT_FLASH_MODEL,
            },
          );
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(result));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : 'Local vault scan failed.',
            }),
          );
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react(), tailwindcss(), localVaultVisionPlugin(env)],
    optimizeDeps: {
      include: ['tesseract.js'],
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            'react-vendor': ['react', 'react-dom'],
            'lucide-react': ['lucide-react'],
          },
        },
      },
    },
  };
});
