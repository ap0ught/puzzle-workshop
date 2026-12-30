import { upgradeDefense, rewardRoom, defenseAction } from './defense.ts';
export { systems } from './defense.ts';
import { applyIncremancerAction } from './incremancer.ts';
import { circuitReadings } from './circuit.ts';
export { circuitReadings } from './circuit.ts';
import { toggleLights, newLights } from './lights-out.ts';
export { lightNeighbors, solveLights } from './lights-out.ts';
import { traceBeam, beamSignature } from './beam-routing.ts';
export { traceBeam } from './beam-routing.ts';
import { connections, traceWater, waterSignature } from './waterworks.ts';
export { connections, traceWater } from './waterworks.ts';
import { puzzles, roomPuzzle, compatible, readyToSolve, requiredPieces, filledSockets } from './puzzles.ts';
export { puzzles, roomPuzzle, compatible, readyToSolve, filledSockets, requiredPieces } from './puzzles.ts';

/**
 * A run is a lineup of room instances. Each slot is one puzzle (its `kind` is
 * the index into `puzzles`), so the same puzzle type may appear more than once
 * and every slot carries its own board state. Piece compatibility and the item
 * pool stay shared across the run; a completed room's pieces move to the main
 * room box and can feed another room.
 */
function newRoom(kind: number) {
	const p = puzzles[kind];
	return {
		kind,
		grid: Array(p.size).fill(null),
		rot: kind === 0 ? [1, 2, 3, 1, 2, 3, 1, 2, 3] : [],
		lights: kind === 2 ? Array(9).fill(false) : [],
		settings: kind >= 4 ? Array(p.size).fill(0) : [],
		assembled: false,
		sliderMoves: 0,
		lightMoves: 0,
		locked: [],
		solved: false,
		waterTest: null,
		beamTest: null,
	};
}

/**
 * Idempotent normalization plus one-way migration of the flat 8-board save
 * shape into per-room state. Safe to run on every read and write.
 */
export function upgrade(s: any) {
	// Legacy saves stored one field per board at the top level. Fold them into
	// rooms only if a lineup/rooms structure is absent; a custom lineup can
	// never have existed in an old save, so this is the default 8.
	if (!Array.isArray(s.rooms)) {
		// A custom lineup can never have existed in an old save, so legacy saves
		// always mean the standard eight. Their board fields live at the top
		// level, one per board index.
		const fieldByIndex = ['pipes', 'tiles', 'switches', 'tents', 'balance', 'beam', 'gears', 'circuit'];
		const lineup = Array.isArray(s.lineup) ? s.lineup : puzzles.map((_, i) => i);
		s.lineup = lineup;
		s.rooms = lineup.map((kind, i) => {
			const room = newRoom(kind);
			const field = fieldByIndex[i];
			if (field && Array.isArray(s[field])) room.grid = s[field].slice();
			if (i === 0 && Array.isArray(s.rot)) room.rot = s.rot.slice();
			if (i === 2 && Array.isArray(s.lights)) room.lights = s.lights.slice();
			if (i >= 4 && s.settings && Array.isArray(s.settings[i])) room.settings = s.settings[i].slice();
			if (i === 1) { room.assembled = !!s.assembled; room.sliderMoves = s.sliderMoves ?? 0; }
			if (i === 2) room.lightMoves = s.lightMoves ?? 0;
			if (i === 0) room.waterTest = s.waterTest ?? null;
			if (i === 5) room.beamTest = s.beamTest ?? null;
			if (Array.isArray(s.solved)) room.solved = !!s.solved[i];
			if (Array.isArray(s.locked) && Array.isArray(s.locked[i])) room.locked = s.locked[i].slice();
			return room;
		});
		// The flat copies are dead once rooms exist; drop them to keep saves small.
		for (const key of ['pipes', 'tiles', 'switches', 'tents', 'balance', 'beam', 'gears', 'circuit', 'rot', 'lights', 'settings', 'assembled', 'solved', 'locked', 'sliderMoves', 'lightMoves', 'waterTest', 'beamTest'])
			delete s[key];
	}
	s.lineup ??= puzzles.map((_, i) => i);
	s.unlocked ??= s.lineup.slice(0, 3).map((_, i) => i);
	s.completed ??= [];
	s.closed ??= [];
	s.announcements ??= [];
	for (const room of s.rooms) {
		const p = puzzles[room.kind];
		if (!Array.isArray(room.grid) || room.grid.length !== p.size) room.grid = Array(p.size).fill(null);
		room.rot ??= room.kind === 0 ? [1, 2, 3, 1, 2, 3, 1, 2, 3] : [];
		room.lights ??= room.kind === 2 ? Array(9).fill(false) : [];
		room.settings ??= room.kind >= 4 ? Array(p.size).fill(0) : [];
		room.assembled ??= false;
		room.sliderMoves ??= 0;
		room.lightMoves ??= 0;
		room.locked ??= [];
		room.solved ??= false;
		room.waterTest ??= null;
		room.beamTest ??= null;
		// Waterworks and Lights Out never lock pieces; clear any stale locks.
		if ((room.kind === 0 || room.kind === 2) && !s.closed.includes(s.rooms.indexOf(room))) room.locked = [];
	}
	// Seed each piece type the run needs once; types no room accepts are never
	// added, so the main room only ever holds pieces the lineup can use.
	const needed = neededTypes(s.lineup);
	for (const [type, n] of POOL)
		if (needed.has(type) && !s.items.some((i: any) => i.type === type))
			for (let i = 0; i < n; i++)
				s.items.push(makeItem(type, i, s.items.length));
	upgradeDefense(s);
	return s;
}

function announce(s: any, text: string) {
	s.announcements ??= [];
	s.announcements.unshift(text);
	s.announcements = s.announcements.slice(0, 12);
}

function roomName(s: any, board: number) {
	return roomPuzzle(s.rooms[board]).name;
}

function closeRoom(s: any, board: number) {
	const room = s.rooms[board];
	const pieces = s.items.filter((it: any) => it.cell?.startsWith(board + ':') ||
		it.owner === 'tray:' + board || (it.owner === null && it.cell === null && it.floorRoom === board));
	pieces.forEach((it: any) => {
		const usedInSolution = it.cell?.startsWith(board + ':');
		it.cell = null;
		it.owner = usedInSolution ? 'box' : null;
		if (usedInSolution) it.solvedIn = board;
		it.floorRoom = -1;
		const position = s.items.indexOf(it);
		it.x = 8 + (position % 12) * 7;
		it.y = 30 + Math.floor(position / 12) * 8;
	});
	room.grid.fill(null);
	room.locked = [];
	s.closed.push(board);
	room.solved = true;
	announce(s, roomName(s, board) + ' room closing — locked. Used pieces stored in the main room box; spare pieces returned to the floor.');
}

function progress(s: any) {
	s.closed ??= [];
	for (let board = 0; board < s.lineup.length; board++) {
		const room = s.rooms[board];
		if (s.completed.includes(board)) {
			if (!s.closed.includes(board)) closeRoom(s, board);
			continue;
		}
		if (!room.solved || !s.unlocked.includes(board)) continue;
		s.completed.push(board);
		rewardRoom(s, board);
		const pack = s.packages[s.packages.length - 1];
		announce(s, 'Defense system activated. ' + pack.name + ' fighter package awarded.');
		announce(s, roomName(s, board) + ' room solved!');
		closeRoom(s, board);
		// The unlock chain walks the lineup in order.
		if (s.unlocked.length < s.lineup.length) {
			const next = s.unlocked.length;
			s.unlocked.push(next);
			announce(s, 'New room open: ' + roomName(s, next) + '.');
		}
	}
}

function validateBoard(s: any, b: number) {
	if (!Number.isInteger(b) || b < 0 || b >= s.rooms.length) throw Error('Invalid station.');
	if (s.closed?.includes(b) || s.completed.includes(b)) throw Error('This solved room is closed and locked.');
	if (!s.unlocked.includes(b)) throw Error('Complete an open room to unlock this one.');
}

export const trees = [1, 4, 11, 16, 23], tentSolution = [0, 9, 12, 15, 24];

/** Every piece type the workshop can hold, with its standard count. */
const POOL: [string, number][] = [['pipe', 9], ['tile', 8], ['switch', 9], ['tent', 5], ['weight', 6], ['mirror', 9], ['gear', 9], ['battery', 9], ['wire', 9]];
/** The item types a run needs are the union of what its rooms accept. */
const neededTypes = (lineup: number[]) => { const t = new Set<string>(); for (const k of lineup || []) for (const a of puzzles[k].accepts) t.add(a); return t; };
const makeItem = (type: string, i: number, count: number) => ({ id: type + i, type, n: type === 'weight' ? i % 3 + 1 : i + 1, owner: null, cell: null, x: 12 + (count * 23) % 76, y: 32 + (count * 17) % 48 });

/**
 * Create a fresh run. `lineup` is the ordered list of puzzle kinds (indices
 * into `puzzles`); duplicates are allowed. Omitted, it is the standard eight.
 * Only the piece types the lineup actually uses are placed in the main room.
 */
export function initial(lineup: number[] = puzzles.map((_, i) => i)) {
	const items: any[] = [];
	const needed = neededTypes(lineup);
	for (const [type, n] of POOL)
		if (needed.has(type))
			for (let i = 0; i < n; i++)
				items.push(makeItem(type, i, items.length));
	return upgrade({ items, players: [], lineup: lineup.slice(), rooms: lineup.map(newRoom), log: ['The workshop is waiting for you.'], version: 0 });
}

function tentSolved(room: any): boolean {
	const ts = room.grid.map((v: any, i: number) => v ? i : -1).filter((v: number) => v >= 0);
	const rows = [1, 1, 1, 1, 1], cols = [2, 0, 1, 0, 2];
	const adjacent = (a: number, b: number) => Math.abs(Math.floor(a / 5) - Math.floor(b / 5)) + Math.abs(a % 5 - b % 5) === 1;
	function match(t: number[], used: Set<number>): boolean { if (!t.length) return true; return trees.some(tr => !used.has(tr) && adjacent(t[0], tr) && match(t.slice(1), new Set([...used, tr]))); }
	return ts.length === 5 && rows.every((n, r) => ts.filter((i: number) => Math.floor(i / 5) === r).length === n) && cols.every((n, c) => ts.filter((i: number) => i % 5 === c).length === n) && ts.every((a: number) => ts.every((b: number) => a === b || Math.abs(Math.floor(a / 5) - Math.floor(b / 5)) > 1 || Math.abs(a % 5 - b % 5) > 1)) && match(ts, new Set());
}

export function check(s: any) {
	upgrade(s);
	for (const room of s.rooms) {
		const kind = room.kind;
		if (kind === 0) {
			room.solved = false;
			room.solved = !!room.waterTest?.passed && room.waterTest.signature === waterSignature(room);
		} else if (kind === 1) {
			room.solved = room.assembled && room.grid.every((v: any, i: number) => i === 8 ? v === null : v === 'tile' + i);
		} else if (kind === 2) {
			room.solved = room.grid.every(Boolean) && room.lights.every((v: boolean) => !v);
		} else if (kind === 3) {
			room.solved = tentSolved(room);
		} else if (kind === 4) {
			const values = room.grid;
			room.solved = values.every(Boolean) && values.slice(0, 3).reduce((n: number, id: string) => n + s.items.find((i: any) => i.id === id).n, 0) === values.slice(3).reduce((n: number, id: string) => n + s.items.find((i: any) => i.id === id).n, 0);
		} else if (kind === 5) {
			room.solved = !!room.beamTest?.passed && room.beamTest.signature === beamSignature(room);
		} else if (kind === 6) {
			const values = room.grid;
			room.solved = values.every(Boolean) && values.every((_: any, c: number) => room.settings[c] === c % 3 + 1);
		} else if (kind === 7) {
			room.solved = circuitReadings(room).every((reading: any) => reading.matched);
		}
	}
	for (let board = 0; board < s.rooms.length; board++)
		if (!s.closed.includes(board) && !readyToSolve(s.rooms[board])) s.rooms[board].solved = false;
	progress(s);
	for (const board of s.closed) s.rooms[board].solved = true;
}

export function act(s: any, token: string, a: any) {
	upgrade(s);
	const hasBoard = a.board !== undefined;
	if (hasBoard) validateBoard(s, Number(a.board));
	const b = hasBoard ? Number(a.board) : -1;
	const room = hasBoard ? s.rooms[b] : null;
	const p = s.players.find((p: any) => p.token === token);
	if (!p)
		throw Error('Player session expired. Rejoin the room.');
	let inv = () => s.items.filter((i: any) => i.owner === p.id && i.cell === null);
	const item = s.items.find((i: any) => i.id === a.item);
	if (defenseAction(s, a)) { s.announcements = s.announcements.slice(0, 12); return s; }
	if (applyIncremancerAction(s, a)) { s.announcements = s.announcements.slice(0, 12); return s; }
	if (a.type === 'testBeam') {
		if (room.kind !== 5) throw Error('Invalid station.');
		if (!readyToSolve(room)) throw Error('Fill all nine beam sockets before testing the receiver.');
		room.beamTest = { ...traceBeam(room), signature: beamSignature(room) };
		if (!room.beamTest.passed) announce(s, 'Beam Routing: ' + room.beamTest.reason);
		check(s);
		return s;
	}
	if (room && room.kind === 5 && ['place', 'remove', 'use', 'reset', 'load'].includes(a.type)) room.beamTest = null;
	if (a.type === 'testWater') {
		if (room.kind !== 0) throw Error('Invalid station.');
		if (!readyToSolve(room)) throw Error('Fill all nine sockets before turning on the water.');
		const result = traceWater(room);
		room.waterTest = { ...result, signature: waterSignature(room), pipes: [...room.grid], rot: [...room.rot], startedAt: Date.now(), duration: (result.path.length + 1) * 300 };
		if (!result.passed) announce(s, 'Waterworks leak: ' + result.reason + ' Rotate the pipes and try Done again.');
		check(s);
		return s;
	}
	if (room && room.kind === 0 && ['place', 'remove', 'use', 'reset', 'load', 'assist'].includes(a.type)) room.waterTest = null;
	if (a.type === 'use' && room && !readyToSolve(room))
		throw Error('Fill every required socket before solving this puzzle.');
	if (a.type === 'move') {
		p.x = Math.max(5, Math.min(95, Number(a.x) || 50));
		p.y = Math.max(25, Math.min(90, Number(a.y) || 55));
	}
	if (a.type === 'pickup') {
		if (!item || (item.owner !== null && item.owner !== 'box') || item.cell !== null)
			throw Error('Your partner picked that up.');
		if (inv().length >= 5)
			throw Error('Inventory full. Place or drop an item first.');
		item.owner = p.id;
		p.x = item.x;
		p.y = item.y;
	}
	if (a.type === 'deliver') {
		if (!compatible(room, item))
			throw Error('That item belongs to a different puzzle.');
		if (!item || item.owner !== p.id || item.cell !== null)
			throw Error('Select a carried item first.');
		item.owner = 'tray:' + b;
		return s;
	}
	if (a.type === 'stashRoom') {
		const trayCount = s.items.filter((it: any) => it.owner === 'tray:' + b && it.cell === null).length;
		const space = Math.max(0, requiredPieces(room) - filledSockets(room) - trayCount - inv().filter((it: any) => compatible(room, it)).length);
		const loose = s.items.filter((it: any) => it.owner === null && it.cell === null && compatible(room, it));
		// Prefer this puzzle's own pieces, then reusable alternatives; never overfill.
		loose.sort((x: any, y: any) => Number(y.type === roomPuzzle(room).kind) - Number(x.type === roomPuzzle(room).kind));
		for (const it of loose.slice(0, space)) it.owner = 'tray:' + b;
		return s;
	}
	if (a.type === 'stash') {
		for (const it of inv().filter((i: any) => compatible(room, i)))
			it.owner = 'tray:' + b;
		return s;
	}
	if (a.type === 'carry') {
		if (!item || item.owner !== 'tray:' + b || item.cell !== null)
			throw Error('Select an item from the tray.');
		if (inv().length >= 5)
			throw Error('Inventory full. Carry at most five items.');
		item.owner = p.id;
		return s;
	}
	if (a.type === 'drop' || a.type === 'dropAll') {
		const dropping = a.type === 'dropAll' ? inv() : [item];
		if (a.type === 'drop' && (!item || item.owner !== p.id || item.cell !== null))
			throw Error('Select an inventory item.');
		dropping.forEach((it: any, index: number) => {
			it.owner = null;
			it.floorRoom = Number(a.floorRoom ?? a.board ?? -1);
			// Spread pocket contents so every dropped piece remains clickable.
			it.x = Math.max(5, Math.min(95, (p.x ?? 50) + (index - (dropping.length - 1) / 2) * 6));
			it.y = Math.max(30, Math.min(85, (p.y ?? 55) + (index % 2) * 7));
		});
	}
	p.assistAt ??= {};
	if (a.type === 'reset' || a.type === 'load') {
		if (a.type === 'reset') {
			for (const it of s.items.filter((i: any) => i.cell?.startsWith(b + ':'))) {
				it.cell = null;
				it.owner = 'tray:' + b;
			}
			room.grid = Array(roomPuzzle(room).size).fill(null);
			room.locked = [];
			room.solved = false;
			if (room.kind >= 4)
				room.settings.fill(0);
			if (room.kind === 0)
				room.rot = Array(9).fill(0);
			if (room.kind === 1) { room.assembled = false; room.sliderMoves = 0; }
			if (room.kind === 2)
				{ room.lights.fill(false); room.lightMoves = 0; }
			for (const player of s.players)
				if (player.assistAt)
					delete player.assistAt[b];
			s.log.unshift(p.name + ' reset ' + roomName(s, b) + '. Pieces returned to the shared tray.');
			s.log = s.log.slice(0, 5);
			return s;
		}
		// One server action loads the shared tray and this player's compatible pockets.
		// Validate capacity before transferring anything so failed loads preserve inventory.
		const pieces = s.items.filter((i: any) => i.cell === null &&
			(i.owner === 'tray:' + b || (i.owner === p.id && compatible(room, i))));
		if (!pieces.length)
			return s;
		if (room.solved)
			throw Error('Reset this puzzle before loading more pieces.');
		let cells = Array.from({ length: roomPuzzle(room).size }, (_, i) => i).filter(c => !room.grid[c] && !room.locked.includes(c) && !(room.kind === 3 && trees.includes(c)) && !(room.kind === 1 && c === 8));
		for (let i = cells.length - 1; i > 0; i--) {
			let j = Math.floor(Math.random() * (i + 1));
			[cells[i], cells[j]] = [cells[j], cells[i]];
		}
		if (pieces.length > cells.length)
			throw Error('Not enough free sockets. Carry spare tray pieces first.');
		for (const it of pieces) {
			const c = cells.pop();
			if (c === undefined)
				throw Error('No free frame for this piece.');
			room.grid[c] = it.id;
			it.cell = b + ':' + c;
			it.owner = null;
			if (room.kind === 0)
				room.rot[c] = Math.floor(Math.random() * 4);
			if (room.kind >= 4)
				room.settings[c] = Math.floor(Math.random() * roomPuzzle(room).cycles!);
		}
		if (room.kind === 1 && room.grid.filter(Boolean).length === 8) {
			room.assembled = true;
			room.grid = [...Array.from({ length: 8 }, (_, i) => 'tile' + i), null];
			let blank = 8, previous = -1;
			for (let step = 0; step < 100; step++) {
				const possible = [blank - 3, blank + 3, blank % 3 ? blank - 1 : -1, blank % 3 < 2 ? blank + 1 : -1].filter(c => c >= 0 && c < 9 && !room.locked.includes(c) && c !== previous);
				if (!possible.length)
					break;
				const next = possible[Math.floor(Math.random() * possible.length)];
				[room.grid[blank], room.grid[next]] = [room.grid[next], room.grid[blank]];
				previous = blank;
				blank = next;
			}
			s.items.filter((i: any) => i.type === 'tile' && i.cell !== null).forEach((i: any) => i.cell = b + ':' + room.grid.indexOf(i.id));
		}
		if (room.kind === 2 && readyToSolve(room)) { room.lights = newLights(); room.lightMoves = 0; }
		check(s);
		s.log.unshift(p.name + ' loaded ' + pieces.length + ' tray pieces into ' + roomName(s, b) + '.');
		s.log = s.log.slice(0, 5);
		return s;
	}
	if (a.type === 'assist' && room.kind === 2) throw Error('Use the Lights Out hint button to see which lights to press.');
	if (a.type === 'assist' && room.kind >= 4)
		throw Error('Solve this room using its puzzle controls.');
	if (a.type === 'assist') {
		if (room.solved)
			throw Error('This station is complete.');
		const now = Date.now();
		if (now - (p.assistAt[b] || 0) < 5000)
			throw Error('Place & lock is cooling down. Wait 5 seconds.');
		const candidate = s.items.find((i: any) => i.owner === 'tray:' + b && i.cell === null && compatible(room, i));
		if (!candidate)
			throw Error('Load a matching piece into this room’s tray before using Place & lock.');
		const target = room.kind === 3 ? tentSolution.find(c => !room.locked.includes(c)) : candidate.n - 1;
		if (target === undefined)
			throw Error('All correct positions are locked.');
		if (room.locked.includes(target))
			throw Error('This item already has a locked position.');
		const displaced = s.items.find((i: any) => i.id === room.grid[target]);
		if (displaced) {
			displaced.cell = null;
			displaced.owner = candidate.owner;
			room.grid[target] = null;
		}
		room.locked.push(target);
		if (room.kind === 0)
			room.rot[target] = 0;
		act(s, token, { type: 'place', board: b, cell: target, item: candidate.id });
		p.assistAt[b] = now;
		s.log.unshift(p.name + ' placed & locked ' + candidate.type + ' ' + candidate.n + '.');
		s.log = s.log.slice(0, 5);
		return s;
	}
	let c = Number(a.cell);
	if (['place', 'use', 'remove'].includes(a.type)) {
		if (!Number.isInteger(b) || b < 0 || b >= s.rooms.length || !Number.isInteger(c) || c < 0 || c >= roomPuzzle(room).size)
			throw Error('Invalid frame.');
		if (room.solved && a.type !== 'remove')
			throw Error('This station is complete.');
		if (!s.completed.includes(b) && room.locked.includes(c) && (a.type === 'remove' || (a.type === 'use' && (room.kind === 0 || room.kind === 1))))
			throw Error('This piece is locked in the correct position.');
		if (a.type === 'place') {
			if (!item || (item.owner !== p.id && item.owner !== 'tray:' + b) || item.cell !== null || !compatible(room, item))
				throw Error('Select a matching inventory item.');
			if (room.kind === 3 && !tentSolution.includes(c))
				throw Error('Wrong position — item rejected. Try a different frame.');
			if (room.grid[c] || (room.kind === 3 && trees.includes(c)) || (room.kind === 1 && c === 8))
				throw Error('Choose an empty frame.');
			room.grid[c] = item.id;
			item.owner = null;
			item.cell = b + ':' + c;
			if (room.kind === 2) {
				room.lights[c] = true;
				if (readyToSolve(room)) { room.lights = newLights(); room.lightMoves = 0; }
			}
			if (room.kind === 1 && room.grid.filter(Boolean).length === 8 && !room.assembled) {
				room.assembled = true;
				room.grid = [...Array.from({ length: 8 }, (_, i) => "tile" + i), null];
				let blank = 8;
				for (let next of [7, 4, 3, 6, 7, 8, 5, 4, 1, 0, 3, 4, 7, 6, 3, 0, 1, 2, 5, 8]) {
					if (!room.locked.includes(next) && Math.abs(Math.floor(blank / 3) - Math.floor(next / 3)) + Math.abs(blank % 3 - next % 3) === 1) {
						[room.grid[blank], room.grid[next]] = [room.grid[next], room.grid[blank]];
						blank = next;
					}
				}
				s.items.filter((i: any) => i.type === 'tile' && i.cell?.startsWith(b + ':')).forEach((i: any) => i.cell = b + ':' + room.grid.indexOf(i.id));
			}
		}
		if (a.type === 'remove') {
			let id = room.grid[c], it = s.items.find((i: any) => i.id === id);
			if (!it)
				throw Error('That frame is empty.');
			if (!a.tray && inv().length >= 5)
				throw Error('Inventory full.');
			if (room.kind === 1 && room.assembled && !s.completed.includes(b))
				throw Error('Slide the tiles after assembly.');
			if (room.kind === 1)
				room.assembled = false;
			room.grid[c] = null;
			it.cell = null;
			it.owner = a.tray ? 'tray:' + b : p.id;
		}
		if (a.type === 'use') {
			if (room.kind >= 4 && room.grid[c])
				room.settings[c] = (room.settings[c] + 1) % (room.kind === 7 && c % 3 === 2 ? 2 : roomPuzzle(room).cycles!);
			if (room.kind === 0 && room.grid[c])
				room.rot[c] = (room.rot[c] + 1) % 4;
			if (room.kind === 1 && room.assembled) {
				let blank = room.grid.indexOf(null);
				if (Math.abs(Math.floor(blank / 3) - Math.floor(c / 3)) + Math.abs(blank % 3 - c % 3) === 1) {
					[room.grid[blank], room.grid[c]] = [room.grid[c], room.grid[blank]];
					room.sliderMoves = (room.sliderMoves ?? 0) + 1;
					s.items.filter((i: any) => i.type === 'tile' && i.cell?.startsWith(b + ':')).forEach((i: any) => i.cell = b + ':' + room.grid.indexOf(i.id));
				}
			}
			if (room.kind === 2 && room.grid[c]) {
				toggleLights(room.lights, c);
				room.lightMoves = (room.lightMoves ?? 0) + 1;
			}
		}
	}
	const before = s.rooms.map(r => r.solved);
	check(s);
	s.rooms.forEach((r: any, i: number) => { if (r.solved && !before[i])
		s.log.unshift(p.name + ' completed ' + roomPuzzle(r).name + '!'); });
	s.log = s.log.slice(0, 5);
	return s;
}
