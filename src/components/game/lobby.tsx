import { puzzles } from '../../lib/game';
import { remoteRooms } from '../../room-service';

export function Lobby({ name, setName, code, setCode, busy, onCreate, onJoin }: {
    name: string;
    setName: (value: string) => void;
    code: string;
    setCode: (value: string) => void;
    busy: boolean;
    onCreate: () => void;
    onJoin: () => void;
}) {
    const names = puzzles.map(p => p.name), icons = puzzles.map(p => p.icon);
    return <section className="lobby"><div><p className="eyebrow">TWO MINDS. ONE WAY OUT.</p><h1>Some things are<br />better solved <em>together.</em></h1><p className="intro">A room full of curious machines. Solve rooms to activate defenses against zombies outside. Earn fighter packages, complete their picture puzzles, and recruit your team. Five pockets each — share the pieces and hold the perimeter.</p><div className="miniStations">{names.map((n, i) => <div key={n}><span>{icons[i]}</span>{n}</div>)}</div></div><div className="joinbox"><span className="eyebrow">ENTER THE WORKSHOP</span><h2>Let’s make a little progress.</h2><label>Your name<input value={name} onChange={e => setName(e.target.value)} placeholder="Player name" maxLength={20}/></label><button className="primary" disabled={busy} onClick={onCreate}>Create a room <span>↗</span></button><div className="divider">or join your partner</div><label>Room code<input value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="8-character code" maxLength={8}/></label><button disabled={busy || code.length !== 8} onClick={onJoin}>Join room →</button><small>{remoteRooms ? 'Up to two players share one room. Enter the code on any device to join.' : 'Offline edition: local play, or tabs in this same browser. Room codes do not connect different devices.'}</small></div></section>;
}