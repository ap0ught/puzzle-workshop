export const puzzles = [
	{ name: 'Waterworks', icon: '╋', kind: 'pipe', size: 9, accepts: ['pipe'], rules: 'Fill all nine sockets, then tap pipes to rotate. Press Done to turn on the water. Connect the inlet to the outlet without leaks.' },
	{ name: 'The Slider', icon: '▦', kind: 'tile', size: 9, accepts: ['tile'], rules: 'Collect eight tiles, then slide into order 1–8, with the gap last.' },
	{ name: 'Lights Out', icon: '☀', kind: 'switch', size: 9, accepts: ['switch', 'battery'], rules: 'Install nine switches or batteries. Tap to toggle a light and its neighbors. Turn all lights off.' },
	{ name: 'Forest Camp', icon: '♧', kind: 'tent', size: 25, accepts: ['tent'], rules: 'Place five tents beside trees. Tents cannot touch, even diagonally. Match the edge counts.' },
	{ name: 'Balance Scales', icon: '⚖', kind: 'weight', size: 6, cycles: 1, target: (_cell: number) => 0, accepts: ['weight', 'gear', 'tile'], rules: 'Fill all six pans. Balance the total weight of the top row against the bottom row. Each piece weighs its printed number.' },
	{ name: 'Beam Routing', icon: '◇', kind: 'mirror', size: 9, cycles: 3, target: (_cell: number) => 0, accepts: ['mirror', 'pipe'], rules: 'Fill nine sockets with mirrors or pipe sleeves. Tap to cycle through clear, / and backslash angles. Route light from the left emitter to the receiver at bottom right, then test the beam.' },
	{ name: 'Gear Machine', icon: '⚙', kind: 'gear', size: 9, cycles: 4, target: (cell: number) => cell % 3 + 1, accepts: ['gear', 'weight', 'pipe'], rules: 'This machine needs three speeds: slow (1), medium (2), and fast (3). Match each gear’s current speed to its required speed. All nine must match to restart the machine.' },
	{ name: 'Electrical Circuit', icon: 'ϟ', kind: 'battery', size: 9, cycles: 4, target: (_cell: number) => 1, accepts: ['battery', 'switch', 'wire'], rules: 'Power three defense circuits. Fill the sockets, then adjust voltage, resistance and switches. Match each target current using I = V ÷ R.' }
];
export const kinds = puzzles.map(p => p.kind);
/**
 * A room instance is one slot of a run's lineup. Its `kind` is the index into
 * `puzzles`, so the same puzzle type may appear in several slots and every
 * question about a room is answered from that slot's instance.
 */
export const roomPuzzle = (room: any) => puzzles[room.kind];
export const compatible = (room: any, item: any) => !!item && !!roomPuzzle(room).accepts.includes(item.type);
export const requiredPieces = (room: any) => { const kind = roomPuzzle(room).kind; return kind === 'tile' ? 8 : kind === 'tent' ? 5 : roomPuzzle(room).size; };
export const filledSockets = (room: any) => room.grid.filter(Boolean).length;
export const readyToSolve = (room: any) => filledSockets(room) === requiredPieces(room);
