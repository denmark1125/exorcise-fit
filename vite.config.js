import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

/**
 * vite.config.js
 *
 * @vitejs/plugin-basic-ssl generates a self-signed certificate so that
 * `npx vite --host` serves over HTTPS on the LAN.
 *
 * Phone test method:
 *   1. Run `npx vite --host` in this directory.
 *   2. Note the HTTPS LAN address printed in the terminal (e.g. https://192.168.x.x:5173).
 *   3. On the phone (same Wi-Fi), open that address in Safari or Chrome.
 *   4. Accept the self-signed certificate warning:
 *        Safari — tap "Advanced" → "Proceed to website"
 *        Chrome — tap "Advanced" → "Proceed to <address> (unsafe)"
 *   5. The app should open and request camera permission.
 */
export default defineConfig({
  plugins: [basicSsl()],
  test: {
    // Fixed time zone so local wall-clock tests (demon-time.test.js) give the same result everywhere.
    env: { TZ: 'Asia/Taipei' },
  },
});
