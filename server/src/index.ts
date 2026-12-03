import { config } from './config.js';
import { createApp } from './app.js';

async function main() {
  const app = await createApp();
  app.listen(config.port, () => {
    console.log(`TBO Nexus API listening on http://localhost:${config.port}`);
  });
}

main().catch((err) => {
  console.error('Failed to start TBO Nexus API:', err);
  process.exit(1);
});
