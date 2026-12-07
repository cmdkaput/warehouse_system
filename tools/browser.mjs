import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

/** Шукає встановлений Chrome / Edge / Chromium (puppeteer-core не завантажує браузер сам). */
export function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/microsoft-edge',
  ].filter(Boolean);
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) throw new Error('Не знайдено Chrome/Edge. Вкажіть шлях у змінній CHROME_PATH.');
  return found;
}

export function launch() {
  return puppeteer.launch({ executablePath: findBrowser(), headless: true, args: ['--no-sandbox', '--lang=uk-UA'] });
}
