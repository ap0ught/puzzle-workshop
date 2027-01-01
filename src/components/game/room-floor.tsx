import { puzzles, compatible } from '../../lib/game';
import { pieceSymbol } from '../../lib/piece-symbol';

export function RoomFloor({ state, activeRoom, board, me, done, floorRef, onFloorMove, onStation, onPickup }: {
    state: any;
    activeRoom: number;
    board: number;
    me: number;
    done: number;
    floorRef: any;
    onFloorMove: (x: number, y: number) => void;
    onStation: (board: number) => void;
    onPickup: (id: string) => void;
}) {
    const s = state;
    const names = puzzles.map(p => p.name), icons = puzzles.map(p => p.icon);
    return <div className="room" ref={floorRef} onClick={e => { if (e.target !== e.currentTarget)
        return; let r = e.currentTarget.getBoundingClientRect(); onFloorMove((e.clientX - r.left) / r.width * 100, (e.clientY - r.top) / r.height * 100); }}><div className="roomLabel">{activeRoom===-2?'PICTURE RECRUITMENT ROOM':activeRoom===-1?'MAIN ROOM / SHARED ITEMS':names[activeRoom].toUpperCase()+' / ROOM '+(activeRoom+1)}</div><div className={'exit ' + (done === 8 ? 'open' : '')}>{s.completed.includes(activeRoom) ? 'ROOM COMPLETE ✓' : 'COMPLETE PUZZLE TO UNLOCK A ROOM'}</div>{names.map((n, i) => (i === activeRoom || (activeRoom === -1 && s.unlocked.includes(i) && !s.completed.includes(i))) && <button key={n} className={'station s'+(activeRoom===-1?s.unlocked.filter((b:number)=>!s.completed.includes(b)).indexOf(i):0) + (board === i ? ' active' : '') + (s.solved[i] ? ' complete' : '')} onClick={() => onStation(i)}><span className="stationIcon">{s.solved[i] ? '✓' : icons[i]}</span><b>{n}</b><small>{s.completed.includes(i) ? 'RESTORED' : 'STATION 0' + (i + 1)}</small></button>)}{s.items.filter((i: any) => i.owner === null && i.cell === null && (activeRoom!==-2 && (activeRoom===-1 || i.floorRoom === activeRoom || compatible(activeRoom, i)))).map((it: any) => <button key={it.id} title={'Pick up ' + it.type + ' ' + it.n} className={'pickup ' + it.type} style={{ left: it.x + '%', top: it.y + '%' }} onClick={() => onPickup(it.id)}>{pieceSymbol(it)}</button>)}{s.players.map((p: any) => <div className={'player player' + p.id} key={p.id} style={{ left: p.x + '%', top: p.y + '%' }}><span>{p.id === me ? 'YOU' : 'P' + p.id}</span><b>{p.name}</b></div>)}<div className="roomHint">Tap pieces to collect · Tap the floor to move</div></div>;
}