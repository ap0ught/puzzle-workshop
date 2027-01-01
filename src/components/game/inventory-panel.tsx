import { puzzles } from '../../lib/game';
import { pieceSymbol } from '../../lib/piece-symbol';

export function InventoryPanel({ mode, board, inv, selected, busy, carried, activeRoom, onSelect, onTransfer, onDropAll }: {
    mode: string;
    board: number;
    inv: any[];
    selected: string;
    busy: boolean;
    carried: any[];
    activeRoom: number;
    onSelect: (id: string) => void;
    onTransfer: () => void;
    onDropAll: () => void;
}) {
    const names = puzzles.map(p => p.name);
    return <div className="inventory"><div className="sectionbar"><span>{mode === 'puzzle' ? names[board].toUpperCase() + ' / SHARED PIECE TRAY' : 'CARRIED ITEMS / FIVE POCKETS'}</span><span>{inv.length}{mode === 'explore' ? '/5' : ''} ITEMS</span></div><div className={'slots ' + (mode === 'puzzle' ? 'traySlots' : '')}>{Array.from({ length: mode === 'puzzle' ? Math.max(inv.length, 1) : 5 }, (_, i) => { let it = inv[i]; return <button key={i} className={it ? 'filled ' + it.type + (selected === it.id ? ' chosen' : '') : ''} onClick={() => { if (it) onSelect(it.id); }}><small>{i + 1}</small><strong>{it ? pieceSymbol(it) : '+'}</strong><span>{it ? it.type : 'Empty'}</span></button>; })}</div><div className="inventoryFoot"><span>{selected ? 'Selected: ' + selected + (mode === 'puzzle' ? ' · tap any highlighted empty socket' : ' · click its puzzle to deliver') : (mode === 'puzzle' ? 'Select a tray piece, then place it in the puzzle.' : 'Select a carried piece, then click its puzzle to deliver it.')}</span><button disabled={!selected || busy} onClick={onTransfer}>{mode === 'puzzle' ? 'Carry item ↑' : 'Drop ↓'}</button>{mode === 'explore' && <button disabled={busy || carried.length === 0} onClick={onDropAll}>Drop all ↓</button>}</div></div>;
}