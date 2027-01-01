import { puzzles, compatible, filledSockets, requiredPieces } from '../../lib/game';
import { pieceSymbol } from '../../lib/piece-symbol';

export function RoomTray({ state, board, tray, carried, busy, cooldown, onAssist, onStash, onStashRoom, onOpenPuzzle }: {
    state: any;
    board: number;
    tray: any[];
    carried: any[];
    busy: boolean;
    cooldown: number;
    onAssist: () => void;
    onStash: () => void;
    onStashRoom: () => void;
    onOpenPuzzle: () => void;
}) {
    const s = state;
    const names = puzzles.map(p => p.name);
    return <div className="roomTray"><div className="sectionbar"><span>{names[board].toUpperCase()} / SHARED TRAY</span><span>{tray.length} PIECES</span></div><div className="roomTrayPieces">{tray.length ? tray.map((it: any) => <span className={it.type} key={it.id} title={it.type + ' ' + it.n}>{pieceSymbol(it)}</span>) : <small>Select a carried item and click its puzzle to deliver it here.</small>}</div>{(board===1||board===3) && <div className="assistRow"><button className="primary" disabled={board >= 4 || cooldown > 0 || s.solved[board] || tray.length === 0} onClick={onAssist}>{cooldown > 0 ? 'Ready in ' + cooldown + 's' : 'Place & lock 🔒'}</button><small>Uses one tray piece · 5-second test cooldown</small></div>}<button className="solveTray" disabled={busy || s.completed.includes(board) || !carried.some((it: any) => compatible(board, it))} onClick={onStash}>Load tray from pockets ↓</button><button className="solveTray testRoomLoad" title="Testing shortcut: collect matching loose room pieces into this tray" disabled={busy||s.completed.includes(board)||filledSockets(s,board)+tray.length+carried.filter((it:any)=>compatible(board,it)).length>=requiredPieces(board)||!s.items.some((it:any)=>it.owner===null&&it.cell===null&&compatible(board,it))} onClick={onStashRoom}>Load tray from room ↓ <small>TEST</small></button><button className="solveTray" disabled={busy || s.completed.includes(board)} onClick={onOpenPuzzle}>Solve puzzle · load matching pieces →</button></div>;
}