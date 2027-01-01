export function PartnerBar({ state, me, room, sessions, onSwitch, onAddPlayer }: {
    state: any;
    me: number;
    room: string;
    sessions: any[];
    onSwitch: () => void;
    onAddPlayer: () => void;
}) {
    const partner = state.players.find((p: any) => p.id !== me);
    return <div className="partnerbar"><span className="dot"/><span>{state.players.find((p: any) => p.id === me)?.name} <small>PLAYER {me}</small></span>{sessions.length === 2 ? <button onClick={onSwitch}>Switch player ⇄</button> : state.players.length === 1 ? <button onClick={onAddPlayer}>Add local player</button> : <span>{partner?.name} · {state.items.filter((i: any) => i.owner === partner?.id).length}/5 items</span>}</div>;
}