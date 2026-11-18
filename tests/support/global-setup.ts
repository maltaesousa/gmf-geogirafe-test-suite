import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { baseURL } from '../../playwright.config';

/**
 * Restarts the QGIS Server of the local installation before the tests.
 *
 * Known bug of the GeoMapFish QGIS Server plugin: accesscontrol.py calls self.get_roles(self.DBSession())
 * without closing the session, each request leaves a connection "idle in transaction". When the pool is full,
 * the requests fail with 500 after 30 s. Restarting the service gives a clean pool.
 *
 * Set GMF_RESTART_QGISSERVER=false to disable it, GMF_PROJECT_DIR to use another project directory.
 */
export default async function globalSetup() {
  const projectDir = process.env.GMF_PROJECT_DIR ?? path.join(__dirname, '..', '..', 'my-super-gmf-app');
  if (process.env.GMF_RESTART_QGISSERVER === 'false' || !fs.existsSync(path.join(projectDir, 'docker-compose.yaml'))) {
    return;
  }
  console.log('Restarting qgisserver (connection leak of the GeoMapFish plugin)...');
  execSync('docker compose restart qgisserver', { cwd: projectDir, stdio: 'ignore' });

  // Wait until the themes are served without error (the plugin is loaded and QGIS Server answers)
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
  for (let i = 0; i < 60; i++) {
    try {
      const response = await fetch(new URL('themes?interface=desktop', baseURL));
      if (response.ok && (await response.json()).errors?.length === 0) {
        return;
      }
    } catch {
      // Not ready yet
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error('The geoportal is not ready after the restart of qgisserver');
}
