import { puzzles, readyToSolve, filledSockets, requiredPieces } from '../../lib/game';
import { PuzzleGrid } from './puzzle-grid';

export function PuzzleFrame({ state, board, mode, selected, busy, rejected, remove, clock, waterFlowing, beamPreview, lightHints, hoverLight, onHoverLight, showLightHints, onToggleHints, inventory, onCell, onOpenPuzzle, onNewRoom, onReset, onToggleRemove, onTestWater, send }: {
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
    showLightHints: boolean;
    onToggleHints: (show: boolean) => void;
    inventory: any;
    onCell: (cell: number) => void;
    onOpenPuzzle: (board: number) => void;
    onNewRoom: () => void;
    onReset: () => void;
    onToggleRemove: () => void;
    onTestWater: () => void;
    send: (action: any) => void;
}) {
    const s = state;
    const names = puzzles.map(p => p.name), icons = puzzles.map(p => p.icon), types = puzzles.map(p => p.kind), descriptions = puzzles.map(p => p.rules);
    return <>
    <div className="sectionbar"><span>02 / PUZZLE FRAME</span><span className="pill">{s.solved[board] ? 'COMPLETE' : 'IN PROGRESS'}</span></div><div className="puzzleHead"><span className={'bigicon ' + types[board]}>{icons[board]}</span><div><p className="eyebrow">STATION 0{board + 1}</p><h2>{names[board]}</h2></div></div><p className="rules">{descriptions[board]}</p>
    {board===6&&<div className="machineGuide"><h3>Get every gear to the right speed</h3><ol><li>Fill the nine sockets with gears, weights, or pipes.</li><li>Tap a gear to cycle: <b>Stopped → Slow → Medium → Fast → Stopped</b>.</li><li>Match <b>Now</b> to <b>Need</b>. Green gears are correct.</li></ol><p>Example: <b>Now: Stopped (0)</b>, <b>Need: Medium (2)</b> — tap twice.</p><div className="machineMeter"><strong>{s.gears.filter((id:any,i:number)=>id&&s.settings[6][i]===i%3+1).length}/9 gears matched</strong><progress max="9" value={s.gears.filter((id:any,i:number)=>id&&s.settings[6][i]===i%3+1).length}/></div></div>}{board===1&&<p className="progressHint">{s.assembled?'Tap a highlighted tile to slide it into the gap. Moves: '+(s.sliderMoves||0):'Place any numbered tile in an empty socket. The GAP stays empty.'}</p>}<p className="progressHint">{s.completed.includes(board)?'Room closed':filledSockets(s,board)+'/'+requiredPieces(board)+' sockets filled · '+(readyToSolve(s,board)?'Ready to solve':'Fill all sockets to begin solving')}</p>{mode === 'puzzle' && inventory}{mode === 'explore' && <button className="primary openPuzzle" disabled={busy || s.completed.includes(board)} onClick={() => onOpenPuzzle(board)}>Solve puzzle →</button>}{board === 3 && <div className="colCounts"><span />{[2, 0, 1, 0, 2].map((v, i) => <b key={i}>{v}</b>)}</div>}
    <PuzzleGrid state={s} board={board} mode={mode} selected={selected} busy={busy} rejected={rejected} remove={remove} clock={clock} waterFlowing={waterFlowing} beamPreview={beamPreview} lightHints={lightHints} hoverLight={hoverLight} onHoverLight={onHoverLight} onCell={onCell} send={send} onNewRoom={onNewRoom} />
    {board===2&&<div className="lightControls"><p>{readyToSolve(s,2)?s.lights.filter(Boolean).length+' lights on · '+(s.lightMoves||0)+' moves':'Install all nine switches or batteries to begin.'}</p><button disabled={!readyToSolve(s,2)||s.completed.includes(2)} onClick={()=>onToggleHints(!showLightHints)}>{showLightHints?'Hide hints':'Show solution hints'}</button><small>{showLightHints?'Press each marked light once, in any order. Hints update after every move.':'Each press toggles this light plus its up, down, left and right neighbors.'}</small></div>}{board===5&&<div className="waterControls"><button className="primary" disabled={busy||mode!=='puzzle'||!readyToSolve(s,5)||s.completed.includes(5)} onClick={()=>send({type:'testBeam',board:5})}>Test beam · light the receiver →</button><p role="status">{beamPreview?beamPreview.reason:'Fill all nine sockets to switch on the beam preview.'}</p></div>}{board===0&&<div className="waterControls"><button className="primary" disabled={busy||mode!=='puzzle'||!readyToSolve(s,0)||waterFlowing||s.completed.includes(0)} onClick={onTestWater}>Done · turn on water →</button><p role="status">{waterFlowing?'Water is flowing…':s.waterTest?(s.waterTest.passed?'Outlet reached! Room complete.':'Leak at socket '+(s.waterTest.leak+1)+': '+s.waterTest.reason):'Fill all sockets, rotate the pipes, then test the flow.'}</p></div>}
    {board!==7&&<div className="resetRow"><button disabled={busy || s.completed.includes(board)} onClick={onReset}>Reset puzzle ↺</button><small>Returns placed pieces to this tray and clears locks.</small></div>}
    <div className="frameActions"><button className={remove ? 'toggled' : ''} onClick={onToggleRemove}>{remove ? 'Retrieval mode ✓' : 'Retrieve a piece'}</button><small>{board === 1 && s.assembled ? 'Tap a tile beside the gap.' : remove ? 'Tap a placed piece to return it to the shared tray.' : selected ? 'Tap an empty frame to place your piece.' : 'Tap a placed piece to interact.'}</small></div>
    <div className="checklist">{names.map((n, i) => <button key={n} disabled={!s.unlocked.includes(i) || s.completed.includes(i)} onClick={() => onOpenPuzzle(i)}><span className={s.solved[i] ? 'checkDone' : 'check'}>{s.solved[i] ? '✓' : ('0' + (i + 1))}</span><span>{n}</span><small>{s.completed.includes(i) ? 'Closed' : s.unlocked.includes(i) ? 'Open' : 'Locked'}</small></button>)}</div></>;
}