/**
 * server.js
 * Serves property pages with random images pulled fresh from Supabase on every request.
 * Run: node server.js
 * Requires Node 18+ (built-in fetch)
 */

const http = require('http');
const fs   = require('fs');
const path = require('path');

// Load .env file if present (no dotenv needed)
try {
  const env = fs.readFileSync(path.join(__dirname, '.env'), 'utf8');
  for (const line of env.split('\n')) {
    const [key, ...rest] = line.split('=');
    if (key && rest.length) process.env[key.trim()] = rest.join('=').trim();
  }
} catch { /* no .env file, rely on real env vars */ }

const PORT         = process.env.PORT         || 3000;
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('ERROR: SUPABASE_URL and SUPABASE_KEY environment variables are required');
  process.exit(1);
}

// ── Image source: local ./images/ folder or Supabase fallback ────────────────
const IMAGES_DIR = path.join(__dirname, 'images');

let _cache = [];
let _cacheAt = 0;
const CACHE_TTL = 10 * 60 * 1000;

async function getAllImages() {
  if (_cache.length && Date.now() - _cacheAt < CACHE_TTL) return _cache;

  // Prefer local images folder
  if (fs.existsSync(IMAGES_DIR)) {
    const files = fs.readdirSync(IMAGES_DIR).filter(f => /\.(jpe?g|png|webp)$/i.test(f));
    if (files.length > 0) {
      _cache   = files.map(f => `/images/${f}`);
      _cacheAt = Date.now();
      console.log(`[images] using ${_cache.length} local images`);
      return _cache;
    }
  }

  // Fallback: fetch from Supabase
  console.log('[supabase] fetching images...');
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/property_images?select=image_url&limit=1000`,
    { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
  );
  const data = await res.json();
  _cache  = data.map(r => r.image_url).filter(Boolean);
  _cacheAt = Date.now();
  console.log(`[supabase] cached ${_cache.length} images`);
  return _cache;
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function pickRandom(arr, min = 20, max = 40) {
  const n = min + Math.floor(Math.random() * (max - min + 1));
  return shuffle(arr).slice(0, n);
}

const MIME = {
  '.html': 'text/html',
  '.css':  'text/css',
  '.js':   'application/javascript',
  '.json': 'application/json',
  '.ico':  'image/x-icon',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
};

// ── Route map: slug → HTML file path ─────────────────────────────────────────
const ROUTES = {
  '/':                                           'index.html',
  '/index.html':                                 'index.html',
  '/victorian-4bd-1847-maple-ave-san-francisco': 'victorian-4bd-1847-maple-ave-san-francisco/index.html',
  '/modern-3bd-42-horizon-dr-san-jose':          'modern-3bd-42-horizon-dr-san-jose/index.html',
  '/craftsman-3bd-892-elm-st-portland':          'craftsman-3bd-892-elm-st-portland/index.html',
  '/colonial-5bd-341-oak-lane-boston':           'colonial-5bd-341-oak-lane-boston/index.html',
  '/loft-2bd-88-industrial-ave-chicago':         'loft-2bd-88-industrial-ave-chicago/index.html',
  '/ranch-4bd-520-sunset-blvd-scottsdale':       'ranch-4bd-520-sunset-blvd-scottsdale/index.html',
  '/townhouse-3bd-77-park-row-new-york':         'townhouse-3bd-77-park-row-new-york/index.html',
  '/midcentury-4bd-1230-canyon-rd-los-angeles':  'midcentury-4bd-1230-canyon-rd-los-angeles/index.html',
  '/farmhouse-5bd-302-creek-rd-nashville':       'farmhouse-5bd-302-creek-rd-nashville/index.html',
  '/condo-2bd-88-harbor-view-miami':             'condo-2bd-88-harbor-view-miami/index.html',
  '/tudor-4bd-14-oak-park-chicago':              'tudor-4bd-14-oak-park-chicago/index.html',
  '/penthouse-3bd-900-skyline-dr-seattle':       'penthouse-3bd-900-skyline-dr-seattle/index.html',
  '/adobe-4bd-550-mesa-trail-santa-fe':          'adobe-4bd-550-mesa-trail-santa-fe/index.html',
  '/beach-3bd-22-ocean-walk-malibu':             'beach-3bd-22-ocean-walk-malibu/index.html',
};

// ── Server ────────────────────────────────────────────────────────────────────
const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = reqUrl.pathname;
  const query = Object.fromEntries(reqUrl.searchParams);

  // ── /api/images — returns JSON array of random image URLs ──────────────────
  if (pathname === '/api/images') {
    try {
      const all    = await getAllImages();
      const count  = Math.min(parseInt(query.count) || 30, all.length);
      const min    = Math.max(20, count - 5);
      const max    = Math.min(40, count + 5);
      const images = pickRandom(all, min, max);
      res.writeHead(200, {
        'Content-Type':                'application/json',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control':               'no-store',
      });
      res.end(JSON.stringify(images));
    } catch (err) {
      console.error('[api/images]', err.message);
      res.writeHead(500).end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // ── Property / marketplace pages — inject random images server-side ─────────
  const filePath = ROUTES[pathname];
  if (filePath) {
    try {
      const all    = await getAllImages();
      const images = pickRandom(all, 20, 40);
      let   html   = fs.readFileSync(path.join(__dirname, filePath), 'utf8');

      // Replace the IMAGES_JSON placeholder the templates expose
      html = html.replace('__IMAGES_JSON__', () => JSON.stringify(images));

      res.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' });
      res.end(html);
    } catch (err) {
      console.error('[page]', err.message);
      res.writeHead(500).end('Server error: ' + err.message);
    }
    return;
  }

  // ── Static file fallback ───────────────────────────────────────────────────
  try {
    const filePath = path.join(__dirname, pathname);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext  = path.extname(filePath).toLowerCase();
      const mime = MIME[ext] || 'application/octet-stream';
      // Inject images into any HTML file that has the placeholder
      if (ext === '.html') {
        const all    = await getAllImages();
        const images = pickRandom(all, 20, 40);
        let   html   = fs.readFileSync(filePath, 'utf8');
        html = html.replace('__IMAGES_JSON__', () => JSON.stringify(images));
        res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store' });
        res.end(html);
      } else {
        res.writeHead(200, { 'Content-Type': mime });
        fs.createReadStream(filePath).pipe(res);
      }
    } else {
      res.writeHead(404).end('Not found');
    }
  } catch {
    res.writeHead(404).end('Not found');
  }
});

server.listen(PORT, async () => {
  console.log(`\n🏡 PropertyVerse running at http://localhost:${PORT}\n`);
  console.log('  Routes:');
  Object.keys(ROUTES).forEach(r => console.log(`    http://localhost:${PORT}${r}`));
  console.log('  API:');
  console.log(`    http://localhost:${PORT}/api/images?count=30\n`);
  // Warm up the cache
  try { await getAllImages(); } catch(e) { console.warn('Cache warm-up failed:', e.message); }
});
