// Render the eight locked Glitch streets to full-resolution PNGs.
// Usage: node tools/render-rooms.mjs [roomId...]
// Sizes the viewport to the room bounds, loads the hosted viewer
// (?render=1#/ID), waits for __RENDER_READY__, and clips the stage to
// __RENDER_W/__RENDER_H. A room is skipped when its PNG is newer than the
// timestamp stored on that room's manifest entry.
import {chromium} from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {pathToFileURL, fileURLToPath} from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const OUT_DIR = path.join(REPO, 'public', 'assets', 'glitch-rooms');
// The hosted viewer only requests img/scenery/<name>.png. A few Ilmenskie
// pieces were published as SWF, not PNG, so those requests 404 and the street
// never composites. A PNG dropped here under the same filename is served
// instead. Sources: glitch-locations source/ilmenskie/{cave_crystal_1,
// cave_crystal_3,cave_drip_03}.swf, rendered with tools/flash-pipeline.
export const SCENERY_DIR = path.join(REPO, 'public', 'assets', 'glitch', 'scenery');
export const VIEWER = 'https://ap0ught.github.io/CAT422-glitch-location-viewer/?render=1#/';

// Locked lineup from the Glitch Streets epic (issue 14), in street order.
// `kind` is the puzzle item type. `notes` restates that row of the lineup table.
export const STREETS = [
  {order: 1, id: 'GIFPD818SEI26JR', name: 'Baram Sum', biome: 'desert', puzzle: 'Balance Scales', kind: 'weight', notes: 'desert · Balance Scales (weight)'},
  {order: 2, id: 'GIF44E96U4I2OQK', name: 'Keidler Caims', biome: 'forest', puzzle: 'Forest Camp', kind: 'tent', notes: 'forest · Forest Camp (tent)'},
  {order: 3, id: 'GA9QR2STO832N8E', name: 'Malika Whim', biome: 'water', puzzle: 'Waterworks', kind: 'pipe', notes: 'water · Waterworks (pipe)'},
  {order: 4, id: 'GDOC74759ST2IG1', name: 'Autumn Lodge', biome: 'city', puzzle: 'The Slider', kind: 'tile', notes: 'city · The Slider (tile)'},
  {order: 5, id: 'GHF70EIUS0D3RDM', name: 'Icicle Dangles', biome: 'snow', puzzle: 'Beam Routing', kind: 'mirror', notes: 'snow · Beam Routing (mirror)'},
  {order: 6, id: 'GA524M0OMOE2OGT', name: 'BloodyHell', biome: 'dark', puzzle: 'Lights Out', kind: 'switch', notes: 'dark · Lights Out (switch)'},
  {order: 7, id: 'GM413SQ6LRN58', name: 'East Spice', biome: 'industrial', puzzle: 'Electrical Circuit', kind: 'battery', notes: 'industrial · Electrical Circuit (battery)'},
  {order: 8, id: 'GM410QQ0CHARO', name: 'Flipside', biome: 'industrial', puzzle: 'Gear Machine', kind: 'gear', notes: 'industrial · Gear Machine (gear)'},
];

export function assetUrl(id) {
  return `/assets/glitch-rooms/${id}.png`;
}

// Skip only when the PNG on disk is strictly newer than the timestamp recorded
// for that manifest entry. A missing file, a missing timestamp, or a PNG that
// is older than the entry is rendered again.
export function shouldSkip(pngMtimeMs, entry) {
  if (typeof pngMtimeMs !== 'number' || !Number.isFinite(pngMtimeMs)) return false;
  if (!entry || typeof entry.renderedAt !== 'number' || !Number.isFinite(entry.renderedAt)) return false;
  if (!(entry.width > 0) || !(entry.height > 0)) return false;
  return pngMtimeMs > entry.renderedAt;
}

export function manifestEntry(street, prior, capture) {
  const size = capture || prior || {};
  return {
    id: street.id,
    name: street.name,
    order: street.order,
    biome: street.biome,
    puzzle: street.puzzle,
    kind: street.kind,
    notes: street.notes,
    width: size.width ?? null,
    height: size.height ?? null,
    asset: assetUrl(street.id),
    renderedAt: capture ? capture.renderedAt : (prior ? prior.renderedAt ?? null : null),
  };
}

export function selectRooms(streets, pngMtimeById, priorById) {
  return streets.map(street => {
    const prior = priorById.get(street.id) || null;
    const mtime = pngMtimeById.has(street.id) ? pngMtimeById.get(street.id) : null;
    return {street, prior, skip: shouldSkip(mtime, prior)};
  });
}

export function loadManifest(file) {
  if (!fs.existsSync(file)) return [];
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const rooms = Array.isArray(data) ? data : data.rooms;
  if (!Array.isArray(rooms)) throw new Error('manifest has no rooms array');
  return rooms;
}

function writeManifest(file, rooms) {
  const body = {
    viewer: VIEWER,
    rooms,
  };
  fs.writeFileSync(file, JSON.stringify(body, null, 2) + '\n');
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

// Decode selected scanlines from a non-interlaced 8-bit RGB or RGBA PNG.
function pngRows(buf, ys) {
  if (buf.length < 8 || buf.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('not a png');
  let off = 8;
  let width, height, depth, color, interlace;
  const idat = [];
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    off += 4;
    const type = buf.toString('ascii', off, off + 4);
    off += 4;
    const data = buf.subarray(off, off + len);
    off += len + 4;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      depth = data[8];
      color = data[9];
      interlace = data[12];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
  }
  if (depth !== 8 || interlace !== 0 || (color !== 2 && color !== 6)) {
    throw new Error(`unsupported png ${width}x${height} depth=${depth} color=${color} interlace=${interlace}`);
  }
  const bpp = color === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const want = new Set(ys);
  const rows = new Map();
  let pos = 0;
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[pos++];
    const row = Buffer.alloc(stride);
    for (let i = 0; i < stride; i++) {
      const x = raw[pos++];
      const a = i >= bpp ? row[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      let v = x;
      if (filter === 1) v = (x + a) & 255;
      else if (filter === 2) v = (x + b) & 255;
      else if (filter === 3) v = (x + ((a + b) >> 1)) & 255;
      else if (filter === 4) v = (x + paeth(a, b, c)) & 255;
      else if (filter !== 0) throw new Error('bad png filter ' + filter);
      row[i] = v;
    }
    prev = row;
    if (want.has(y)) rows.set(y, row);
  }
  return {width, height, bpp, rows};
}

function uniqueColors(row, x0, x1, bpp) {
  const colors = new Set();
  const step = Math.max(1, Math.floor((x1 - x0) / 80));
  for (let x = x0; x < x1; x += step) {
    const i = x * bpp;
    colors.add((row[i] << 16) | (row[i + 1] << 8) | row[i + 2]);
  }
  return colors.size;
}

function pngSize(buf) {
  return {width: buf.readUInt32BE(16), height: buf.readUInt32BE(20)};
}

// A viewport clip leaves the right side of the street a flat fill (the stage
// gradient, a couple of colors) while the middle of the street still has scenery.
export function fullWidthTexture(buf) {
  const size = pngSize(buf);
  const ys = [0.55, 0.7, 0.85, 0.95].map(t => Math.min(size.height - 1, Math.floor(size.height * t)));
  const {width, height, bpp, rows} = pngRows(buf, ys);
  let texturedMid = 0;
  let flatRight = 0;
  for (const y of ys) {
    const row = rows.get(y);
    const mid = uniqueColors(row, Math.floor(width * 0.35), Math.floor(width * 0.65), bpp);
    const right = uniqueColors(row, Math.floor(width * 0.82), width, bpp);
    if (mid >= 12) texturedMid++;
    if (right <= 8) flatRight++;
  }
  const clipped = texturedMid >= 2 && flatRight === ys.length;
  return {width, height, ok: !clipped};
}

// Room bounds come from the viewer location file. The viewport has to be that
// size before the room paints: canvases drawn while the window is smaller stay
// blank past the old viewport edge even if it is resized afterwards.
async function roomBounds(id) {
  const url = 'https://ap0ught.github.io/CAT422-glitch-location-viewer/locations/' + id + '.callback.json';
  const response = await fetch(url);
  if (!response.ok) throw new Error('room json ' + response.status);
  const text = await response.text();
  const json = JSON.parse(text.slice(text.indexOf('(') + 1, text.lastIndexOf(')')));
  const box = json.dynamic;
  const width = parseInt(box.r, 10) - parseInt(box.l, 10);
  const height = parseInt(box.b, 10) - parseInt(box.t, 10);
  if (!(width > 0) || !(height > 0)) throw new Error('bad room bounds for ' + id);
  return {width, height};
}

export function localSceneryPath(filename) {
  const name = path.basename(String(filename || ''));
  if (!name || name !== filename || !name.endsWith('.png') || name.startsWith('.')) return null;
  return path.join(SCENERY_DIR, name);
}

// Fulfill scenery requests from SCENERY_DIR when that PNG exists. Everything
// else continues to the hosted viewer.
async function routeLocalScenery(page) {
  await page.route('**/img/scenery/*.png', async route => {
    const name = path.basename(new URL(route.request().url()).pathname);
    const local = localSceneryPath(name);
    if (!local || !fs.existsSync(local)) return route.continue();
    await route.fulfill({path: local, contentType: 'image/png'});
  });
}

async function loadReady(page, id) {
  await page.goto(VIEWER + id, {waitUntil: 'load', timeout: 120000});
  await page.waitForFunction(
    roomId => window.__RENDER_READY__ === true && window.control && control.currentRoomId === roomId,
    id,
    {timeout: 180000},
  );
  await page.waitForTimeout(700);
  const st = await page.evaluate(() => ({
    rw: window.__RENDER_W,
    rh: window.__RENDER_H,
    failed: Object.keys((window.control && control.failedImageLoad) || {}),
  }));
  if (!(st.rw > 0) || !(st.rh > 0)) throw new Error('viewer did not report a room size');
  if (st.failed.length) {
    const error = new Error(`failedImageLoad ${st.failed.length}: ${st.failed.slice(0, 8).join(', ')}`);
    error.failedImages = st.failed;
    throw error;
  }
  return st;
}

async function renderStreet(browser, street, outDir) {
  const bounds = await roomBounds(street.id);
  const page = await browser.newPage({viewport: {width: bounds.width, height: bounds.height}, deviceScaleFactor: 1});
  const tmp = path.join(outDir, '.' + street.id + '.part.png');
  try {
    await routeLocalScenery(page);
    let st = await loadReady(page, street.id);
    if (st.rw !== bounds.width || st.rh !== bounds.height) {
      await page.setViewportSize({width: st.rw, height: st.rh});
      st = await loadReady(page, street.id);
    }
    await page.screenshot({
      path: tmp,
      clip: {x: 0, y: 0, width: st.rw, height: st.rh},
      animations: 'disabled',
    });
    const texture = fullWidthTexture(fs.readFileSync(tmp));
    if (texture.width !== st.rw || texture.height !== st.rh) {
      throw new Error(`png ${texture.width}x${texture.height} != stage ${st.rw}x${st.rh}`);
    }
    if (texture.width < 2500) throw new Error(`street is ${texture.width}px wide, clipped short of the room`);
    if (!texture.ok) throw new Error(`no texture across the full ${texture.width}px width`);
    const outPath = path.join(outDir, street.id + '.png');
    fs.renameSync(tmp, outPath);
    const renderedAt = fs.statSync(outPath).mtimeMs - 1;
    return {width: st.rw, height: st.rh, renderedAt};
  } finally {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    await page.close();
  }
}

async function main() {
  const wanted = new Set(process.argv.slice(2));
  const streets = wanted.size ? STREETS.filter(s => wanted.has(s.id)) : STREETS.slice();
  if (wanted.size && streets.length !== wanted.size) {
    const known = new Set(STREETS.map(s => s.id));
    const bad = [...wanted].filter(id => !known.has(id));
    console.error('unknown room id: ' + bad.join(', '));
    process.exit(2);
  }
  fs.mkdirSync(OUT_DIR, {recursive: true});
  const manifestPath = path.join(OUT_DIR, 'manifest.json');
  const priorById = new Map(loadManifest(manifestPath).map(entry => [entry.id, entry]));
  const pngMtimeById = new Map();
  for (const street of STREETS) {
    const png = path.join(OUT_DIR, street.id + '.png');
    if (fs.existsSync(png)) pngMtimeById.set(street.id, fs.statSync(png).mtimeMs);
  }
  const plan = selectRooms(streets, pngMtimeById, priorById);
  const byId = new Map(priorById);
  const failures = [];
  const needsBrowser = plan.some(item => !item.skip);
  const browser = needsBrowser
    ? await chromium.launch({args: ['--enable-unsafe-swiftshader', '--force-color-profile=srgb', '--hide-scrollbars']})
    : null;
  try {
    for (const item of plan) {
      if (item.skip) {
        byId.set(item.street.id, manifestEntry(item.street, item.prior, null));
        console.log(`skip ${item.street.id} ${item.street.name}`);
        continue;
      }
      try {
        const capture = await renderStreet(browser, item.street, OUT_DIR);
        byId.set(item.street.id, manifestEntry(item.street, item.prior, capture));
        console.log(`ok   ${item.street.id} ${item.street.name} ${capture.width}x${capture.height}`);
      } catch (err) {
        const message = err && err.message ? err.message : String(err);
        failures.push({id: item.street.id, error: message});
        console.error(`FAIL ${item.street.id} ${item.street.name}: ${message}`);
        const entry = manifestEntry(item.street, null, null);
        if (Array.isArray(err.failedImages) && err.failedImages.length) entry.failedImages = err.failedImages;
        byId.set(item.street.id, entry);
      }
      writeManifest(manifestPath, STREETS.map(street => byId.get(street.id)).filter(Boolean));
    }
  } finally {
    if (browser) await browser.close();
  }
  writeManifest(manifestPath, STREETS.map(street => byId.get(street.id)).filter(Boolean));
  if (failures.length) process.exit(1);
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(path.resolve(entry)).href) await main();
