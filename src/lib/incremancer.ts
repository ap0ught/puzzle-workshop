/**
 * Incremancer co-op defense: the embedded idle game runs one shared save in
 * the room state. The save blob (verified against the vendored build) is the
 * game's persistent state only — resources, upgrades, constructions,
 * prestige, graveyard, levelUnlocked/levelsCompleted — NOT in-level combat
 * state, so an in-progress town is played by the host alone and its outcome
 * (levelUnlocked, rewards) syncs to everyone through the shared save.
 *
 * Host rule: the lowest player id in the room. It is derived, never stored
 * as authority, so when the host leaves the next player's client flips to
 * host mode automatically (no election protocol).
 */
export const INCREMANCER_PATH = './incremancer/index.html';
const MAX_SAVE_BYTES = 256 * 1024;

export function defenseHost(s: any): any {
	const ps = (s.players ?? []).slice().sort((a: any, b: any) => a.id - b.id);
	return ps[0] ?? null;
}
export function isDefenseHost(s: any, playerId: any): boolean {
	const h = defenseHost(s);
	return !!h && h.id === playerId;
}
export function defenseGame(s: any): any {
	return s.defense?.game ?? null;
}

function parsedSave(a: any): any {
	if (typeof a.save !== 'string' || !a.save.length) throw Error('The horde sent an empty save.');
	if (a.save.length > MAX_SAVE_BYTES) throw Error('The horde save is too large.');
	let p: any;
	try { p = JSON.parse(a.save); } catch { throw Error('The horde save is corrupted.'); }
	if (typeof p !== 'object' || p === null || typeof p.levelUnlocked !== 'number') throw Error('The horde save is corrupted.');
	return p;
}

/**
 * Room-side handler for the bridge actions. Returns true when the action
 * was an Incremancer one (mirrors defenseAction's contract).
 */
export function applyIncremancerAction(s: any, a: any): boolean {
	s.defense ??= { wave: 1, zombies: 6, wall: 100, log: 'Keep the workshop standing.' };
	if (a.type === 'incremancerSync') {
		const h = defenseHost(s);
		if (!h) throw Error('No one is in the room to defend.');
		if (h.id !== a.player) throw Error('Only the defense host can sync the horde.');
		const p = parsedSave(a);
		s.defense.game = { save: a.save, level: p.levelUnlocked, state: typeof a.state === 'string' ? a.state : 'playingLevel', hostId: h.id, updatedAt: Date.now() };
		return true;
	}
	if (a.type === 'townDefeated') {
		const h = defenseHost(s);
		if (!h) throw Error('No one is in the room to defend.');
		if (h.id !== a.player) throw Error('Only the defense host can report a conquered town.');
		const level = Number(a.level);
		if (!Number.isInteger(level) || level < 1) throw Error('Corrupt town report.');
		s.defense.log = 'Town ' + level + ' conquered! The horde grows stronger. Next town: ' + (level + 1) + '.';
		s.announcements ??= [];
		s.announcements.unshift('Town ' + level + ' conquered!');
		return true;
	}
	return false;
}
