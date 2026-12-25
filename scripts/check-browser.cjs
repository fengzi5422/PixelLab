const { chromium } = require('playwright-core');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const path = require('node:path');

async function run() {
  const server = spawn(process.env.PYTHON || 'python',
    ['-u', '-m', 'http.server', '0', '--bind', '127.0.0.1'],
    { cwd: path.join(__dirname, '..'), stdio: ['ignore', 'pipe', 'inherit'] });
  let browser;
  try {
    const started = await Promise.race([
      once(server.stdout, 'data'),
      once(server, 'exit').then(() => { throw Error('HTTP server exited'); }),
      once(server, 'error').then(([err]) => { throw err; })
    ]);
    const port = String(started[0]).match(/port (\d+)/)?.[1];
    if (!port) throw Error('Cannot detect HTTP port');
    browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
    console.log('Browser', browser.version());
    for (const mode of ['static', 'offline']) {
      const page = await browser.newPage();
      const url = new URL('http://127.0.0.1:' + port + '/tests/index.html');
      if (mode === 'offline') url.searchParams.set('offline', '1');
      if (process.argv.includes('--stress')) url.searchParams.set('stress', '1');
      await page.goto(url.href);
      try {
        await page.waitForFunction(() => /通过 ·|失败 ·/.test(document.querySelector('#status').textContent),
          null, { timeout: 240000 });
        const result = await page.locator('#status').innerText();
        console.log(result);
        if (!result.includes('通过 ·')) process.exitCode = 1;
      } catch (err) {
        console.error(mode, err);
        process.exitCode = 1;
      }
      console.log(await page.locator('#log').innerText());
      await page.close();
    }
  } finally {
    server.kill();
    await browser?.close();
  }
}
run().catch(err => { console.error(err); process.exitCode = 1; });
