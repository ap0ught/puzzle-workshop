import assert from 'node:assert/strict';
import fs from 'node:fs';
import {puzzles} from '../src/lib/puzzles.ts';
import {STREETS, assetUrl, shouldSkip, manifestEntry, selectRooms} from '../tools/render-rooms.mjs';

// The eight streets are the epic lineup, in that order, and each puzzle kind
// is the item type the game already uses for that puzzle.
const lineup = [
	{order: 1, id: 'GIFPD818SEI26JR', name: 'Baram Sum', biome: 'desert', puzzle: 'Balance Scales', kind: 'weight'},
	{order: 2, id: 'GIF44E96U4I2OQK', name: 'Keidler Caims', biome: 'forest', puzzle: 'Forest Camp', kind: 'tent'},
	{order: 3, id: 'GA9QR2STO832N8E', name: 'Malika Whim', biome: 'water', puzzle: 'Waterworks', kind: 'pipe'},
	{order: 4, id: 'GDOC74759ST2IG1', name: 'Autumn Lodge', biome: 'city', puzzle: 'The Slider', kind: 'tile'},
	{order: 5, id: 'GHF70EIUS0D3RDM', name: 'Icicle Dangles', biome: 'snow', puzzle: 'Beam Routing', kind: 'mirror'},
	{order: 6, id: 'GA524M0OMOE2OGT', name: 'BloodyHell', biome: 'dark', puzzle: 'Lights Out', kind: 'switch'},
	{order: 7, id: 'GM413SQ6LRN58', name: 'East Spice', biome: 'industrial', puzzle: 'Electrical Circuit', kind: 'battery'},
	{order: 8, id: 'GM410QQ0CHARO', name: 'Flipside', biome: 'industrial', puzzle: 'Gear Machine', kind: 'gear'},
];
assert.equal(STREETS.length, 8);
assert.deepEqual(STREETS.map(s => s.order), [1, 2, 3, 4, 5, 6, 7, 8]);
for (const row of lineup) {
	const street = STREETS.find(s => s.id === row.id);
	assert.ok(street, row.id);
	for (const key of Object.keys(row)) assert.equal(street[key], row[key], key);
	assert.equal(street.notes, `${street.biome} · ${street.puzzle} (${street.kind})`);
	const puzzle = puzzles.find(p => p.name === street.puzzle);
	assert.ok(puzzle, street.puzzle);
	assert.equal(puzzle.kind, street.kind);
	assert.equal(assetUrl(street.id), `/assets/glitch-rooms/${street.id}.png`);
}
console.log('PASS: eight locked streets match the lineup table and puzzle kinds');

// A PNG newer than its manifest entry is left alone. Missing, equal, or older files render.
{
	const prior = {width: 3000, height: 800, renderedAt: 1000};
	assert.equal(shouldSkip(1001, prior), true);
	assert.equal(shouldSkip(1000, prior), false);
	assert.equal(shouldSkip(999, prior), false);
	assert.equal(shouldSkip(null, prior), false);
	assert.equal(shouldSkip(5000, null), false);
	assert.equal(shouldSkip(5000, {width: 3000, height: 800}), false);
	assert.equal(shouldSkip(5000, {width: 0, height: 800, renderedAt: 1}), false);
	const street = STREETS[0];
	const captured = manifestEntry(street, null, {width: 4200, height: 900, renderedAt: 50});
	assert.equal(captured.asset, assetUrl(street.id));
	assert.equal(captured.width, 4200);
	assert.equal(captured.renderedAt, 50);
	const kept = manifestEntry({...street, notes: 'desert · Balance Scales (weight)'}, prior, null);
	assert.equal(kept.width, 3000);
	assert.equal(kept.renderedAt, 1000);
	assert.equal(kept.notes, street.notes);
	const mtimes = new Map([[street.id, 2000]]);
	const priors = new Map([[street.id, prior]]);
	const plan = selectRooms(STREETS.slice(0, 2), mtimes, priors);
	assert.equal(plan[0].skip, true);
	assert.equal(plan[1].skip, false);
}
console.log('PASS: a room is skipped only when its PNG is newer than the manifest entry');

// Manifest rows follow the lineup. A finished street has a full-width PNG newer
// than its entry. A street the viewer could not composite has no PNG.
{
	const dir = 'public/assets/glitch-rooms';
	const manifest = JSON.parse(fs.readFileSync(`${dir}/manifest.json`, 'utf8'));
	assert.deepEqual(manifest.rooms.map(r => r.id), STREETS.map(s => s.id));
	let finished = 0;
	for (const street of STREETS) {
		const entry = manifest.rooms.find(r => r.id === street.id);
		assert.equal(entry.name, street.name);
		assert.equal(entry.order, street.order);
		assert.equal(entry.biome, street.biome);
		assert.equal(entry.puzzle, street.puzzle);
		assert.equal(entry.kind, street.kind);
		assert.equal(entry.notes, street.notes);
		assert.equal(entry.asset, assetUrl(street.id));
		const png = `${dir}/${street.id}.png`;
		if (entry.failedImages) {
			assert.ok(entry.failedImages.length > 0);
			assert.equal(fs.existsSync(png), false, street.name);
			assert.equal(shouldSkip(Date.now(), entry), false);
			continue;
		}
		finished++;
		assert.ok(entry.width >= 2500 && entry.width <= 8000, `${street.name} width ${entry.width}`);
		assert.ok(entry.height > 0);
		const fd = fs.openSync(png, 'r');
		const hdr = Buffer.alloc(24);
		fs.readSync(fd, hdr, 0, 24, 0);
		fs.closeSync(fd);
		assert.equal(hdr.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
		assert.equal(hdr.readUInt32BE(16), entry.width);
		assert.equal(hdr.readUInt32BE(20), entry.height);
		assert.equal(shouldSkip(fs.statSync(png).mtimeMs, entry), true);
	}
	assert.ok(finished >= 6, `finished streets ${finished}`);
}
console.log('PASS: street manifest matches the lineup and each finished PNG');
