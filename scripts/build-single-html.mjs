import fs from 'fs';
import path from 'path';

const rootDir = process.cwd();
const distDir = path.resolve(rootDir, 'dist');
const distHtmlPath = path.join(distDir, 'index.html');
const srcImagesDir = path.resolve(rootDir, 'src/assets/images');
const publicDir = path.resolve(rootDir, 'public');

if (!fs.existsSync(distHtmlPath)) {
  console.error('[build-single-html] dist/index.html not found. Run vite build first.');
  process.exit(1);
}

function fileToDataUri(filePath, mimeType) {
  if (!fs.existsSync(filePath)) return '';
  const b64 = fs.readFileSync(filePath).toString('base64');
  return `data:${mimeType};base64,${b64}`;
}

let html = fs.readFileSync(distHtmlPath, 'utf8');

// 1. Strip PWA manifest / SW registration tags that cannot run inside standalone file:// APKs
html = html.replace(/<link[^>]*rel=["']manifest["'][^>]*>\s*/gi, '');
html = html.replace(/<script[^>]*id=["']vite-plugin-pwa:register-sw["'][^>]*>[\s\S]*?<\/script>\s*/gi, '');
html = html.replace(/<script[^>]*src=["']\/?registerSW\.js["'][^>]*><\/script>\s*/gi, '');

// 2. Embed local icons directly as data URIs
const svgIconDataUri = fileToDataUri(path.join(publicDir, 'icon.svg'), 'image/svg+xml');
const appleIconDataUri = fileToDataUri(path.join(publicDir, 'apple-touch-icon.png'), 'image/png');
if (svgIconDataUri) {
  html = html.replaceAll('href="/icon.svg"', `href="${svgIconDataUri}"`);
}
if (appleIconDataUri) {
  html = html.replaceAll('href="/apple-touch-icon.png"', `href="${appleIconDataUri}"`);
}

// 3. Inline all stylesheet <link rel="stylesheet" ... href="/assets/...">
html = html.replace(
  /<link[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+\.css)["'][^>]*>/gi,
  (match, href) => {
    const relPath = href.replace(/^\//, '');
    const cssPath = path.join(distDir, relPath);
    if (!fs.existsSync(cssPath)) return match;
    const css = fs.readFileSync(cssPath, 'utf8').replaceAll('</style>', '<\\/style>');
    return `<style>\n${css}\n</style>`;
  }
);

// 4. Build image data-URI replacement map (encode only images referenced in JS)
const imageFiles = fs.existsSync(srcImagesDir) ? fs.readdirSync(srcImagesDir) : [];
const aistudioAssetsDir = path.join(publicDir, 'assets', 'aistudio');
const aistudioFiles = fs.existsSync(aistudioAssetsDir) ? fs.readdirSync(aistudioAssetsDir) : [];

// 5. Inline module scripts <script type="module" ... src="/assets/...">
html = html.replace(
  /<script[^>]*type=["']module["'][^>]*src=["']([^"']+\.js)["'][^>]*><\/script>/gi,
  (match, src) => {
    const relPath = src.replace(/^\//, '');
    const jsPath = path.join(distDir, relPath);
    if (!fs.existsSync(jsPath)) return match;
    let js = fs.readFileSync(jsPath, 'utf8');
    const inlineAssetMap = [
      ...imageFiles.map((name) => ({
        publicRef: `/src/assets/images/${name}`,
        fullPath: path.join(srcImagesDir, name),
      })),
      ...aistudioFiles.map((name) => ({
        publicRef: `/assets/aistudio/${name}`,
        fullPath: path.join(aistudioAssetsDir, name),
      })),
    ];
    for (const item of inlineAssetMap) {
      if (!js.includes(item.publicRef)) continue;
      const ext = path.extname(item.publicRef).toLowerCase();
      const mime =
        ext === '.png'
          ? 'image/png'
          : ext === '.webp'
            ? 'image/webp'
            : ext === '.svg'
              ? 'image/svg+xml'
              : 'image/jpeg';
      const dataUri = fileToDataUri(item.fullPath, mime);
      if (dataUri) {
        js = js.replaceAll(item.publicRef, dataUri);
      }
    }
    js = js.replaceAll('/pwa-192x192.png', appleIconDataUri || svgIconDataUri || '');
    js = js.replaceAll('</script>', '<\\/script>');
    return `<script type="module">\n${js}\n</script>`;
  }
);

// 6. Write outputs for both dist (production server) & public (dev server download route)
const distOutDir = path.join(distDir, 'downloads');
const publicOutDir = path.join(publicDir, 'downloads');
fs.mkdirSync(distOutDir, { recursive: true });
fs.mkdirSync(publicOutDir, { recursive: true });

const distOutFile = path.join(distOutDir, 'worldwin-game.html');
const publicOutFile = path.join(publicOutDir, 'worldwin-game.html');
fs.writeFileSync(distOutFile, html, 'utf8');
fs.writeFileSync(publicOutFile, html, 'utf8');

const sizeMb = (Buffer.byteLength(html, 'utf8') / (1024 * 1024)).toFixed(2);
console.log(`[build-single-html] Built self-contained APK-ready HTML bundle (${sizeMb} MB):`);
console.log(`  - ${distOutFile}`);
console.log(`  - ${publicOutFile}`);
