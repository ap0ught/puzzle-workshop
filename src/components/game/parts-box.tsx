import { pieceSymbol } from '../../lib/piece-symbol';

export function PartsBox({ state, busy, carried, onTake }: {
    state: any;
    busy: boolean;
    carried: any[];
    onTake: (id: string) => void;
}) {
    const s = state;
    return <section className="partsBox" aria-label="Shared box of solved puzzle pieces"><div className="sectionbar"><span>MAIN ROOM / USED PIECES BOX</span><span>{s.items.filter((it:any)=>it.owner==='box').length} PIECES</span></div><p>Pieces used in completed puzzles are stored here. Tap one to carry it for another puzzle.</p><div className="boxPieces">{s.items.filter((it:any)=>it.owner==='box').map((it:any)=><button key={it.id} disabled={busy||carried.length>=5} aria-label={'Take '+it.type+' '+it.n+' from the box'} onClick={()=>onTake(it.id)}><strong>{pieceSymbol(it)}</strong><span>{it.type} {it.n}</span></button>)}</div>{!s.items.some((it:any)=>it.owner==='box')&&<small>The box fills when you solve a puzzle.</small>}{carried.length>=5&&<small>Your pockets are full. Deliver or drop an item to make space.</small>}</section>;
}