import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { scanCargoContractWithGemini } from './netlify/functions/_lib/cargoVisionServer';
import { scanVaultImageWithGemini } from './netlify/functions/_lib/vaultVisionServer';

/**
 * Local-dev-only Vite middleware exposing `/api/vault-scan` and `/api/cargo-scan`
 * using `GEMINI_API_KEY` from `.env.local` (or shell env) so Vision scans work on localhost.
 */
function localVisionPlugin(env: Record<string, string>): Plugin {
  return {
    name: 'orgforge-local-vision',
    configureServer(server) {
      const readJsonBody = async (req: NodeJS.ReadableStream) => {
        const chunks: Buffer[] = [];
        for await (const chunk of req) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
        return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as {
          imageBase64?: string;
          mimeType?: string;
        };
      };

      const apiKey = () => (env.GEMINI_API_KEY || process.env.GEMINI_API_KEY || '').trim();
      const liteModel = () => env.GEMINI_VAULT_LITE_MODEL || process.env.GEMINI_VAULT_LITE_MODEL;
      const flashModel = () => env.GEMINI_VAULT_FLASH_MODEL || process.env.GEMINI_VAULT_FLASH_MODEL;

      server.middlewares.use('/api/vault-scan', async (req, res, next) => {
        if (req.method !== 'POST') {
          next();
          return;
        }
        try {
          const body = await readJsonBody(req);
          const result = await scanVaultImageWithGemini(
            String(body.imageBase64 ?? ''),
            String(body.mimeType ?? 'image/jpeg'),
            { apiKey: apiKey(), liteModel: liteModel(), flashModel: flashModel() },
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

      server.middlewares.use('/api/cargo-scan', async (req, res, next) => {
        if (req.method !== 'POST') {
          next();
          return;
        }
        try {
          const body = await readJsonBody(req);
          const result = await scanCargoContractWithGemini(
            String(body.imageBase64 ?? ''),
            String(body.mimeType ?? 'image/jpeg'),
            { apiKey: apiKey(), liteModel: liteModel(), flashModel: flashModel() },
          );
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(result));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : 'Local cargo scan failed.',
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
    plugins: [react(), tailwindcss(), localVisionPlugin(env)],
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
