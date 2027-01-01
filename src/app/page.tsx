import {requestRoom,subscribeRoom,remoteRooms} from '../room-service';
import { DefensePanel, PictureRoom } from '../components/game/defense';
import { Lobby } from '../components/game/lobby';
import { InventoryPanel } from '../components/game/inventory-panel';
import { RoomFloor } from '../components/game/room-floor';
import { RoomTray } from '../components/game/room-tray';
import { PartsBox } from '../components/game/parts-box';
import { PartnerBar } from '../components/game/partner-bar';
import { PuzzleFrame } from '../components/game/puzzle-frame';
'use client';
import { useState, useEffect, useRef } from 'react';
import { Analytics } from '@vercel/analytics/react';
import { act, puzzles, upgrade, readyToSolve, solveLights, traceBeam, circuitReadings } from '../lib/game';
export default function Page() {
    const [s, S] = useState<any>(null), [room, R] = useState(''), [token, T] = useState(''), [me, M] = useState(1), [name, N] = useState(''), [code, C] = useState(''), [activeRoom, ActiveRoom] = useState(-1), [mode, Mode] = useState('explore'), [board, B] = useState(0), [selected, Sel] = useState(''), [msg, Msg] = useState(''), [rejected, Rejected] = useState(''), [clock, Clock] = useState(Date.now()), [busy, Busy] = useState(false), [remove, Remove] = useState(false), [sessions, Sessions] = useState<any[]>([]);
    const [packageId,SetPackage]=useState('');
    const [showLightHints,ShowLightHints]=useState(false),[hoverLight,HoverLight]=useState(-1);
    const names = puzzles.map(p => p.name);
    const lightHints=s&&board===2&&showLightHints&&readyToSolve(s,2)?solveLights(s.lights):[];
    const ref = useRef<any>(null);
    const pending = useRef(0), latest = useRef<any>(null);
    useEffect(() => { const t = setInterval(() => Clock(Date.now()), 250); return () => clearInterval(t); }, []);
    useEffect(() => { try {
        let saved = JSON.parse(sessionStorage.getItem('workshop') || 'null');
        if (saved) {
            R(saved.room);
            T(saved.token);
            M(saved.me);
            Sessions(saved.sessions || []);
        }
    }
    catch { } }, []);
    useEffect(() => { if (!room)
        return; let stopped = false; const apply = (d: any) => { if (!stopped && pending.current === 0)
                S((old: any) => !old || d.version >= old.version ? upgrade(d) : old); };
    const poll = async () => { try {
        let r = await requestRoom('/api/room?code=' + room), d: any = await r.json();
        if (r.ok)
            apply(d);
    }
    catch {
        Msg('Connection interrupted. Retrying…');
    } }; poll();
    // A hosted room pushes state down a socket, so the poll only has to be
    // slow enough not to waste requests and fast enough to heal a missed push.
    let i = setInterval(poll, remoteRooms ? 15000 : 900);
    const unsubscribe = subscribeRoom(room, token, apply);
    return () => { stopped = true; clearInterval(i); unsubscribe(); }; }, [room, token]);
    async function send(a: any) { const placing = a.type === 'place' || a.type === 'assist'; if (busy && !placing)
        return; if (!placing)
        Busy(true); pending.current++; if (placing) {
        S((old: any) => { try {
            let next = structuredClone(old);
            next.players = next.players.map((p: any) => ({ ...p, token: p.id === me ? token : '' }));
            return act(next, token, a);
        }
        catch {
            return old;
        } });
    } try {
        let r = await requestRoom('/api/room', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...a, code: a.code || room, token }) }), d: any = await r.json();
        if (!r.ok)
            throw Error(d.error);
        if (d.state && (!latest.current || d.state.version >= latest.current.version))
            latest.current = d.state;
        if (a.type === 'create' || a.type === 'join') {
            let rr = d.code || a.code || room;
            R(rr);
            T(d.token);
            M(d.player);
            let list = a.type === 'create' ? [{ token: d.token, me: d.player }] : [...sessions, { token: d.token, me: d.player }];
            Sessions(list);
            sessionStorage.setItem('workshop', JSON.stringify({ room: rr, token: d.token, me: d.player, sessions: list }));
        }
        Msg('');
        if (a.type === 'stash' || a.type === 'dropAll') Sel('');
        if (a.type === 'drop' || a.type === 'carry' || a.type === 'deliver' || a.type === 'place')
            Sel(current => current === a.item ? '' : current);
    }
    catch (e: any) {
        Msg(e.message);
        if (a.type === 'place') {
            const key = a.board + ':' + a.cell;
            Rejected(key);
            setTimeout(() => Rejected(current => current === key ? '' : current), 1200);
        }
    }
    finally {
        pending.current--;
        if (pending.current === 0 && latest.current) {
            S(upgrade(latest.current));
            latest.current = null;
        }
        if (!placing)
            Busy(false);
    } }
    const carried = s?.items.filter((i: any) => i.owner === me && i.cell === null) || [], tray = s?.items.filter((i: any) => i.owner === 'tray:' + board && i.cell === null) || [], inv = mode === 'puzzle' ? tray : carried, partner = s?.players.find((p: any) => p.id !== me), done = s?.completed?.length || 0;
    useEffect(() => { const selectSlot = (e: KeyboardEvent) => { const target = e.target as HTMLElement | null; if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || target?.isContentEditable || target?.closest('input, textarea, select'))
        return; if (!s || !['1', '2', '3', '4', '5'].includes(e.key))
        return; const item = inv[Number(e.key) - 1]; if (!item)
        return; e.preventDefault(); Sel(item.id); Remove(false); }; window.addEventListener('keydown', selectSlot); return () => window.removeEventListener('keydown', selectSlot); }, [s, me, mode, board]);
    const cooldown = Math.max(0, Math.ceil((5000 - (clock - (s?.players.find((p: any) => p.id === me)?.assistAt?.[board] || 0))) / 1000));
    const beamPreview = s && board===5 && readyToSolve(s,5) ? traceBeam(s) : null;
    const waterFlowing = !!s?.waterTest && clock < s.waterTest.startedAt + s.waterTest.duration;
    const circuitWin = !!s && board === 7 && circuitReadings(s).every((r: any) => r.matched);
    useEffect(() => {
        if (activeRoom === 0 && waterFlowing) return;
        if (activeRoom === 7 && circuitWin) {
            const hold = setTimeout(() => {
                ActiveRoom(-1); Mode('explore'); Sel(''); Remove(false);
                const next = s?.unlocked.find((i: number) => !s.completed.includes(i));
                if (next !== undefined) B(next);
            }, 3200);
            return () => clearTimeout(hold);
        }
        if (s && activeRoom >= 0 && s.completed.includes(activeRoom)) {
            ActiveRoom(-1); Mode('explore'); Sel(''); Remove(false);
            const next = s.unlocked.find((i: number) => !s.completed.includes(i));
            if (next !== undefined) B(next);
        }
    }, [s, activeRoom, waterFlowing, circuitWin]);
    function openPuzzle(i: number) { if (!s.unlocked.includes(i) || s.completed.includes(i)) {
        Msg('Complete an open room to unlock this one.');
        return;
    } ActiveRoom(i); B(i); Mode('puzzle'); Sel(''); Remove(false); send({ type: 'load', board: i }); }
    function stationClick(i: number) { if (!s.unlocked.includes(i) || s.completed.includes(i))
        return; if (mode === 'explore' && selected) {
        B(i);
        send({ type: 'deliver', board: i, item: selected });
    }
    else
        openPuzzle(i); }
    function newRoom() { ActiveRoom(-1); Mode('explore'); Sel(''); Remove(false); send({ type: 'create', name: s?.players.find((p: any) => p.id === me)?.name || 'Player 1' }); }
    function cell(c: number) { if (mode !== 'puzzle' || (board === 0 && waterFlowing))
        return; if (remove)
        send({ type: 'remove', board, cell: c, tray: true });
    else if (selected)
        send({ type: 'place', board, cell: c, item: selected });
    else if (readyToSolve(s, board))
        send({ type: 'use', board, cell: c });
    else Msg('Fill every required socket before solving this puzzle.'); }
    function chooseSlot(id: string) { Sel(selected === id ? '' : id); Remove(false); }
    function switchPlayer() { let other = sessions.find(p => p.me !== me); T(other.token); M(other.me); Sel(''); sessionStorage.setItem('workshop', JSON.stringify({ room, token: other.token, me: other.me, sessions })); }
    const inventoryPanel = <InventoryPanel mode={mode} board={board} inv={inv} selected={selected} busy={busy} carried={carried} activeRoom={activeRoom} onSelect={chooseSlot} onTransfer={() => send({ type: mode === 'puzzle' ? 'carry' : 'drop', ...(mode === 'puzzle' ? {board} : {floorRoom: activeRoom}), item: selected })} onDropAll={() => send({ type: 'dropAll', floorRoom: activeRoom })} />;
    return <main><header><a className="brand" href="./">◈ <span>THE PUZZLE<br /><b>WORKSHOP</b></span></a><div className="topnote">COOPERATIVE ZOMBIE DEFENSE <span className="pill">DEMO 01</span></div><div className="connection"><i /> {room ? (remoteRooms ? 'ROOM ' : 'LOCAL ROOM ') + room : '2 PLAYERS · 8 ROOMS'}</div></header>
    {!s ? <Lobby name={name} setName={N} code={code} setCode={C} busy={busy} onCreate={() => send({ type: 'create', name })} onJoin={() => send({ type: 'join', code, name })} /> : <><div className="gameHeading"><div><p className="eyebrow">WORKSHOP / ROOM {room}</p><h1>{done === 8 ? 'You found your way out.' : 'A little teamwork goes a long way.'}</h1></div><div className="progress"><strong>{done}<span>/8</span></strong><small>ROOMS COMPLETED</small></div></div><nav className="roomNav" aria-label="Workshop rooms"><button className={activeRoom===-2?'chosen':''} onClick={()=>{ActiveRoom(-2);Mode('explore');Sel('');}}><span>Earn fighters</span><b>Picture Recruitment Room</b></button><button className={activeRoom===-1?'chosen':''} onClick={()=>{ActiveRoom(-1);Mode('explore');Sel('');Remove(false);}}><span>Shared items</span><b>Main room</b></button>{names.map((n, i) => <button key={n} disabled={!s.unlocked.includes(i) || s.completed.includes(i)} className={activeRoom === i ? 'chosen' : ''} onClick={() => { ActiveRoom(i); B(i); Mode('explore'); Sel(''); Remove(false); }}><span>{s.completed.includes(i) ? '🔒' : s.unlocked.includes(i) ? '○' : '🔒'} Room {i + 1}</span><b>{n}</b></button>)}</nav><p className="progressHint">Three rooms start open. Complete a room to unlock the next. Solved rooms close. Used pieces go into the main room box; spare pieces return to the floor.</p><div className="playlayout"><section className="roomSection"><div className="sectionbar"><span>01 / THE ROOM</span><span>{partner ? partner.name + ' is your partner' : 'Waiting for your partner'}</span></div>
    <RoomFloor state={s} activeRoom={activeRoom} board={board} me={me} done={done} floorRef={ref} onFloorMove={(x, y) => send({ type: 'move', x, y })} onStation={stationClick} onPickup={id => { Mode('explore'); Sel(''); send({ type: 'pickup', item: id }); }} />
    {activeRoom===-1&&<DefensePanel state={s} busy={busy} send={send} onPackage={(id)=>{SetPackage(id);ActiveRoom(-2);Mode('explore');Sel('');}}/>}{activeRoom===-1&&<PartsBox state={s} busy={busy} carried={carried} onTake={id => { Mode('explore'); Sel(''); send({ type: 'pickup', item: id }); }}/>}
    <div className="announcements" role="status" aria-live="polite"><p className="eyebrow">WORKSHOP ANNOUNCEMENTS</p>{s.announcements.length?s.announcements.map((text:string,i:number)=><p key={i}>{text}</p>):<p>Three rooms are open. Solve one to open the next.</p>}</div>
    {mode === 'explore' && activeRoom!==-2 && <><RoomTray state={s} board={board} tray={tray} carried={carried} busy={busy} cooldown={cooldown} onAssist={() => { Sel(''); send({ type: 'assist', board }); }} onStash={() => send({ type: 'stash', board })} onStashRoom={() => send({ type: 'stashRoom', board })} onOpenPuzzle={() => openPuzzle(board)} />{inventoryPanel}</>}
    {mode === 'puzzle' && <div className="trayNavigation"><button onClick={() => { Mode('explore'); Sel(''); Remove(false); }}>← Back to exploring</button><small>Shared tray · your backpack holds {carried.length}/5</small></div>}
    <PartnerBar state={s} me={me} room={room} sessions={sessions} onSwitch={switchPlayer} onAddPlayer={() => send({ type: 'join', name: 'Player 2', code: room })} /></section>
    <aside>{activeRoom===-2?<PictureRoom state={s} packageId={packageId} setPackage={SetPackage} send={send} busy={busy}/>:<PuzzleFrame state={s} board={board} mode={mode} selected={selected} busy={busy} rejected={rejected} remove={remove} clock={clock} waterFlowing={waterFlowing} beamPreview={beamPreview} lightHints={lightHints} hoverLight={hoverLight} onHoverLight={HoverLight} showLightHints={showLightHints} onToggleHints={ShowLightHints} inventory={inventoryPanel} onCell={cell} onOpenPuzzle={openPuzzle} onNewRoom={newRoom} onReset={() => { Sel(''); Remove(false); send({ type: 'reset', board }); }} onToggleRemove={() => { Remove(!remove); Sel(''); }} onTestWater={() => { Sel(''); send({ type: 'testWater', board: 0 }); }} send={send} />}</aside></div><div className="share"><span>Bring your partner: <b>{room}</b> · Local players can use different stations. {remoteRooms ? 'Enter this code on any device to join.' : 'Room codes work in tabs sharing this browser’s storage.'}</span><button onClick={async () => { try {
        await navigator.clipboard.writeText(room);
        Msg('Room code copied.');
    }
    catch {
        Msg('Room code: ' + room);
    } }}>Copy room code ↗</button></div>{done === 8 && <div className="victory"><h2>All defense systems online. Keep recruiting fighters.</h2><p>The workshop is restored. Complete your fighter packages and defend the perimeter.</p><button onClick={() => { S(null); R(''); T(''); Sessions([]); sessionStorage.removeItem('workshop'); }}>Start a new adventure →</button></div>}</>}{msg && <div role="status" className="toast" onClick={() => Msg('')}>{msg} <span>×</span></div>}<footer><span>THE PUZZLE WORKSHOP</span><span>Find a piece. Share an idea. Make it work.</span><span>CO-OP / 01</span></footer>{(import.meta as any).env?.VITE_VERCEL_ANALYTICS && <Analytics />}</main>;
}