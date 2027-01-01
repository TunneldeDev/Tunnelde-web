// Generate a language-neutral link preview with the local typefaces and hero art.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const asset = (file) => fileURLToPath(new URL('../' + file, import.meta.url));
const inline = async (file, mime) =>
  'data:' + mime + ';base64,' + (await readFile(asset(file), 'base64'));
const font = (name) =>
  inline(
    'packages/ui/node_modules/@fontsource-variable/' +
      name +
      '/files/' +
      name +
      '-latin-wght-normal.woff2',
    'font/woff2',
  );
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : 'chrome'),
});
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.setContent(`<!doctype html>
    <style>
      @font-face {font-family:Manrope;font-weight:200 800;src:url(${await font('manrope')})}
      @font-face {font-family:Mono;font-weight:100 800;src:url(${await font('jetbrains-mono')})}
      body {margin:0;background:#0d1117;color:#f0f6fc;overflow:hidden}
      body:before {content:'';position:absolute;inset:0;
        background:
          repeating-linear-gradient(12deg,transparent 0 85px,#58a6ff26 85px 86px),
          repeating-linear-gradient(-33deg,transparent 0 96px,#58a6ff26 96px 97px),
          radial-gradient(ellipse at center,#112448,transparent 60%);
        mask-image:radial-gradient(ellipse 54% 65% at 73% 50%,#000,transparent)}
      img {position:absolute;width:820px;right:-67px;top:30px}
      section {position:absolute;left:76px;top:218px}
      strong {font:760 104px/1.15 Manrope;letter-spacing:-.065em}
      strong:after {content:'';display:inline-block;width:.37em;height:.092em;margin-left:.1em;
        border-radius:3px;background:linear-gradient(90deg,#75e4ff,#58a6ff)}
      p {display:flex;gap:21px;color:#c0cfdf;font:550 26px Mono;margin:29px 0 0 5px}
      i {font-style:normal;color:#58a6ff}
    </style>
    <img alt="" src="${await inline('apps/site/public/media/tunnel-1680.webp', 'image/webp')}">
    <section><strong>Tunnelde</strong><p>SSH <i>·</i> SFTP <i>·</i> RDP <i>·</i> VNC</p></section>`);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await document.images[0].decode();
  });
  await page.screenshot({ path: asset('apps/site/public/media/tunnelde.jpg'), quality: 94 });
} finally {
  await browser.close();
}
