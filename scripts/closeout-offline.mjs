// Build one self-contained copy for private review. No runtime server, external scripts or network access.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const read = (name) => readFile(new URL('../site/closeout/' + name, import.meta.url), 'utf8');
const html = await read('index.html');
const script = (await read('check.js')) + '\n' + (await read('app.js'));
const css = await read('style.css');
const rule = (s) => "'sha256-" + createHash('sha256').update(s).digest('base64') + "'";
const result = html
  .replace("script-src 'self'", 'script-src ' + rule(script))
  .replace("style-src 'self'", 'style-src ' + rule(css))
  .replace('<link rel="stylesheet" href="style.css">', () => '<style>' + css + '</style>')
  .replace(/<script src="(?:check|app)\.js" defer><\/script>/g, '')
  .replace('</body>', () => '<script>' + script + '</script></body>');
if (result.includes(' src=') || !result.includes('<script>') || !result.includes('<style>'))
  throw Error('Check the offline template.');
await writeFile(process.argv[2], result, { mode: 0o600 });
