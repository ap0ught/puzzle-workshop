import assert from 'node:assert/strict';
import { initial, act } from '../src/lib/game.ts';
import { rewardRoom } from '../src/lib/defense.ts';
import { defenseHost, isDefenseHost, defenseGame, applyIncremancerAction } from '../src/lib/incremancer.ts';

function room() {
	const s = initial();
	s.players = [{ id: 1, token: 'a', name: 'A' }, { id: 2, token: 'b', name: 'B' }];
	return s;
}
function save(levelUnlocked = 1) {
	return JSON.stringify({ saveCreated: 1, dateOfSave: 2, levelUnlocked, blood: 10, brains: 0, upgrades: [] });
}

// Host rule: lowest player id; empty room has no host.
const s = room();
assert.equal(defenseHost(s).id, 1);
assert.ok(isDefenseHost(s, 1));
assert.ok(!isDefenseHost(s, 2));
assert.equal(defenseHost(initial()), null);

// Host syncs the shared save.
act(s, 'a', { type: 'incremancerSync', player: 1, save: save(1), level: 1, state: 'playingLevel' });
const g = defenseGame(s);
assert.equal(g.level, 1);
assert.equal(g.hostId, 1);
assert.equal(g.state, 'playingLevel');
assert.equal(g.save, save(1));
assert.ok(g.updatedAt > 0);

// Non-host cannot sync or report towns.
assert.throws(() => act(s, 'b', { type: 'incremancerSync', player: 2, save: save(2), level: 2 }), /Only the defense host/);
assert.throws(() => act(s, 'b', { type: 'townDefeated', player: 2, level: 1 }), /Only the defense host/);
assert.equal(defenseGame(s).level, 1);

// Corrupt or missing saves are rejected.
assert.throws(() => act(s, 'a', { type: 'incremancerSync', player: 1, save: '' }), /empty save/);
assert.throws(() => act(s, 'a', { type: 'incremancerSync', player: 1, save: '{nope' }), /corrupted/);
assert.throws(() => act(s, 'a', { type: 'incremancerSync', player: 1, save: '{"blood":1}' }), /corrupted/);
assert.throws(() => act(s, 'a', { type: 'incremancerSync', player: 1, save: 'x'.repeat(257 * 1024) }), /too large/);

// Town report: host only, integer level, announces and logs.
act(s, 'a', { type: 'townDefeated', player: 1, level: 1 });
assert.equal(s.defense.log, 'Town 1 conquered! The horde grows stronger. Next town: 2.');
assert.equal(s.announcements[0], 'Town 1 conquered!');
assert.throws(() => act(s, 'a', { type: 'townDefeated', player: 1, level: 1.5 }), /Corrupt town report/);
assert.throws(() => act(s, 'a', { type: 'townDefeated', player: 1, level: 0 }), /Corrupt town report/);

// Host migration: when the host leaves, the next player can sync without any
// explicit election — hostship is derived from the player list.
s.players = s.players.filter((p) => p.id !== 1);
assert.throws(() => act(s, 'a', { type: 'incremancerSync', player: 1, save: save(9) }), /Player session expired|Only the defense host/);
act(s, 'b', { type: 'incremancerSync', player: 2, save: save(3), level: 3, state: 'startGame' });
assert.equal(defenseGame(s).level, 3);
assert.equal(defenseGame(s).hostId, 2);

// applyIncremancerAction returns false for foreign action types (defenseAction contract).
const t = room();
assert.equal(applyIncremancerAction(t, { type: 'noop' }), false);

// Regression: the pre-existing defense actions still work through act().
rewardRoom(t, 0);
const pack = t.packages[0];
pack.tiles = Array.from({ length: pack.size * pack.size }, (_, i) => i + 1);
const last = pack.tiles.length - 1;
[pack.tiles[last], pack.tiles[last - 1]] = [pack.tiles[last - 1], pack.tiles[last]];
act(t, 'a', { type: 'swapFighter', package: pack.id, from: last, to: last - 1 });
assert.ok(pack.recruited);
act(t, 'a', { type: 'fightWave' });
assert.ok(t.announcements[0].includes('zombies'));

console.log('PASS: derived host rule, shared horde sync validation, town reports, host migration, foreign-type passthrough');
