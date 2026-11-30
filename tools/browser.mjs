import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
const local = process.env.CHROME_PATH || (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : undefined);
/** Local runs prefer the installed Chrome; CI uses the Chromium downloaded by
 *  `playwright-core install chromium`. Software rendering is opt-in for CI runs. */
export const launchOptions = {
  ...(local ? { executablePath: local } : {}),
  headless: true,
  args: process.env.SOFTWARE_RENDERING
    ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox']
    : ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-gpu-sandbox', '--no-sandbox'],
  ...(process.env.BROWSER_PROXY ? { proxy: { server: process.env.BROWSER_PROXY } } : {})
};
export { chromium };