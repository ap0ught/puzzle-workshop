import { puzzles, trees, connections, lightNeighbors } from '../../lib/game';
import { CircuitBoard } from './circuit-board';
import { GearSocket } from './gear-socket';

export function PuzzleGrid({ state, board, mode, selected, busy, rejected, remove, clock, waterFlowing, beamPreview, lightHints, hoverLight, onHoverLight, onCell, send, onNewRoom }: {
    state: any;
    board: number;
    mode: string;
    selected: string;
    busy: boolean;
    rejected: string;
    remove: boolean;
    clock: number;
    waterFlowing: boolean;
    beamPreview: any;
    lightHints: number[];
    hoverLight: number;
    onHoverLight: (cell: number) => void;
    onCell: (cell: number) => void;
    send: (action: any) => void;
    onNewRoom: () => void;
}) {
    const s = state;
    const names = puzzles.map(p => p.name);
    return board===7?<CircuitBoard state={s} send={send} busy={busy} selected={selected} mode={mode} rejected={rejected} onCell={onCell} onNewRoom={onNewRoom}/>:<div className={'puzzleGrid ' + (board === 3 ? 'forest' : '') + (board === 0 ? ' waterGrid' : '')+(board===5?' beamGrid':'')+(board===6?' machineGrid':'')}>{board===5&&<><div className="beamEmitter">EMITTER →</div><div className="beamReceiver">→ RECEIVER</div>{beamPreview&&<svg className="beamOverlay" viewBox="0 0 300 300" aria-label="Light beam route">{beamPreview.segments.map((v:number[],i:number)=><line key={i} x1={50+v[0]*100} y1={50+v[1]*100} x2={50+v[2]*100} y2={50+v[3]*100}/>)}</svg>}</>}
    {board === 0 && <><div className="waterPort inlet" aria-label="Water inlet aligned with the first tile"><span>IN</span><svg viewBox="0 0 100 100"><path d="M0 50 H100"/><path className="arrow" d="M55 32 L75 50 L55 68"/></svg></div><div className="waterPort outlet" aria-label="Water outlet aligned with the last tile"><svg viewBox="0 0 100 100"><path d="M0 50 H100"/><path className="arrow" d="M55 32 L75 50 L55 68"/></svg><span>OUT</span></div></>}
    {Array.from({ length: puzzles[board].size }, (_, i) => { let id = board===0&&s.waterTest?s.waterTest.pipes[i]:s[puzzles[board].field][i]; let tree = board === 3 && trees.includes(i); return <button key={i} aria-label={board===6&&id?'Gear '+(i+1)+', current speed '+s.settings[6][i]+', required speed '+(i%3+1)+'. Tap to change speed.':names[board] + ' cell ' + (i + 1)} aria-invalid={rejected === board + ':' + i}
        className={(board===2&&lightHints.includes(i)?'lightHint ':'')+(board===2&&hoverLight>=0&&lightNeighbors(hoverLight).includes(i)?'neighborPreview ':'')+(board===5&&beamPreview?.blocked===i?'beamBlocked ':'')+(board===1&&s.assembled&&id&&Math.abs(Math.floor(s.tiles.indexOf(null)/3)-Math.floor(i/3))+Math.abs(s.tiles.indexOf(null)%3-i%3)===1?'movableTile ':'')+(board===0&&selected&&!id?'placementTarget ':'')+(board===0&&s.waterTest?.path.includes(i)&&clock>=s.waterTest.startedAt+s.waterTest.path.indexOf(i)*300?'waterWet ':'')+(board===0&&s.waterTest?.leak===i&&!waterFlowing?'waterLeak ':'')+(board === 2 && id && !s.lights[i] ? 'lightOff ' : '') + (rejected === board + ':' + i ? 'rejected ' : '') + (id ? 'occupied ' : '') + (board === 2 && s.lights[i] ? 'lit ' : '') + (tree ? 'tree ' : '') + (board === 3 ? 'forestcell' : '')} disabled={(board===0&&waterFlowing) || mode !== 'puzzle' || (busy && !selected) || (s.solved[board] && !remove)} onMouseEnter={()=>{if(board===2)onHoverLight(i);}} onMouseLeave={()=>onHoverLight(-1)} onFocus={()=>{if(board===2)onHoverLight(i);}} onBlur={()=>onHoverLight(-1)} onClick={() => onCell(i)}>
        {board === 0 && id ? <svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="13"/>{connections(Number(id.slice(4)), (s.waterTest?.rot||s.rot)[i]).map(d => <path key={d} d={'M50 50 L' + [[50, 0], [100, 50], [50, 100], [0, 50]][d].join(' ')}/>)}</svg>
        : board === 1 ? (id ? Number(id.slice(4)) + 1 : s.assembled ? 'GAP' : i === 8 ? 'GAP' : '+')
        : board === 2 ? (id ? <span>{s.lights[i]?'☀':'○'}<small className="socketLabel">{s.lights[i]?'ON':'OFF'}{lightHints.includes(i)?' · PRESS':''}</small></span> : '+')
        : board === 3 ? (tree ? '♧' : id ? '⛺' : '·')
        : board===6&&id?<GearSocket speed={s.settings[6][i]} target={i%3+1}/>
        : (id ? <span>{board === 4 ? s.items.find((it: any) => it.id === id)?.n : board === 5 ? ['·','/','\\'][s.settings[board][i]%3] : board === 6 ? s.settings[board][i] : s.settings[board][i] ? '🟢' : '○'}<small className="socketLabel">{board === 4 ? (i < 3 ? 'LEFT' : 'RIGHT') : board === 6 ? 'Target ' + (i % 3 + 1) : s.items.find((it: any) => it.id === id)?.type}</small></span>
        : <span>+<small className="socketLabel">{board === 0 ? (selected?'Place pipe':'Empty socket') : board === 6 ? 'Target ' + (i % 3 + 1) : 'Socket ' + (i + 1)}</small></span>)}{s.locked?.[board]?.includes(i) && <span className="lockedBadge">🔒</span>}{board === 3 && i % 5 === 4 && <span className="rowCount">1</span>}</button>; })}</div>;
}