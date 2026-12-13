// Las pruebas corren dentro del runtime de Workers (workerd) con la configuración de wrangler.toml.
import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    plugins: [cloudflareTest({ wrangler: { configPath: './wrangler.toml' } })],
});
