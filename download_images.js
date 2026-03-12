/**
 * download_images.js — downloads all images from Supabase into ./images/
 * Run: node download_images.js
 */
const fs   = require('fs');
const path = require('path');
const https = require('https');
const http  = require('http');

// Load .env
try {
  const env = fs.readFileSync(path.join(__dirname, '.env'), 'utf8');
  for (const line of env.split('\n')) {
    const [key, ...rest] = line.split('=');
    if (key && rest.length) process.env[key.trim()] = rest.join('=').trim();
  }
} catch {}

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_KEY;
const OUT_DIR = path.join(__dirname, 'images');
if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR);

function download(url, dest) {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest);
    const lib = url.startsWith('https') ? https : http;
    lib.get(url, res => {
      if (res.statusCode === 301 || res.statusCode === 302) {
        file.close();
        try { fs.unlinkSync(dest); } catch {}
        return download(res.headers.location, dest).then(resolve).catch(reject);
      }
      res.pipe(file);
      file.on('finish', () => file.close(resolve));
    }).on('error', e => { try { fs.unlinkSync(dest); } catch {} reject(e); });
  });
}

async function run() {
  console.log('Fetching image list from Supabase...');
  const res  = await fetch(`${SUPABASE_URL}/rest/v1/property_images?select=image_url&limit=1000`, {
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` }
  });
  const data = await res.json();
  const urls = data.map(r => r.image_url).filter(Boolean).slice(0, 200);
  console.log(`Found ${urls.length} images. Downloading in parallel batches...`);

  const BATCH = 20;
  let done = 0;
  for (let i = 0; i < urls.length; i += BATCH) {
    const batch = urls.slice(i, i + BATCH);
    await Promise.allSettled(batch.map((url, j) => {
      const idx  = String(i + j + 1).padStart(4, '0');
      const ext  = url.match(/\.(jpe?g|png|webp)/i)?.[1] || 'jpg';
      const dest = path.join(OUT_DIR, `img-${idx}.${ext}`);
      if (fs.existsSync(dest)) { done++; return Promise.resolve(); }
      return download(url, dest)
        .then(() => { done++; process.stdout.write(`\r${done}/${urls.length}`); })
        .catch(() => { done++; });
    }));
  }
  console.log(`\nDone! ${done} images in ./images/`);
}

run().catch(console.error);
