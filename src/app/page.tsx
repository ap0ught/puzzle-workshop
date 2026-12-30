import { requestRoom, subscribeRoom, remoteRooms } from "../room-service";
import { DefensePanel, PictureRoom } from "../components/game/defense";
import { CircuitSymbol } from "../components/game/circuit-readout";
("use client");
import { GearSocket } from "../components/game/gear-socket";
import { useState, useEffect, useRef } from "react";
import {
  act,
  connections,
  trees,
  puzzles,
  compatible,
  upgrade,
  readyToSolve,
  filledSockets,
  requiredPieces,
  traceBeam,
  solveLights,
  lightNeighbors,
  circuitReadings,
} from "../lib/game";
const names = puzzles.map((p) => p.name),
  icons = puzzles.map((p) => p.icon),
  types = puzzles.map((p) => p.kind),
  descriptions = puzzles.map((p) => p.rules);
// Kinds whose settings are cycled by tap (no Place & lock shortcut).
const ASSIST_BLOCKED = new Set(["weight", "mirror", "gear", "battery"]);
function symbol(it: any) {
  return it.type === "pipe"
    ? it.n === 3 || it.n === 4 || it.n === 6 || it.n === 7
      ? "┗"
      : "━"
    : it.type === "tile"
      ? it.n
      : it.type === "switch"
        ? "☀"
        : it.type === "tent"
          ? "⛺"
          : it.type === "mirror"
            ? "◇"
            : it.type === "gear"
              ? "⚙"
              : it.type === "battery"
                ? "ϟ"
                : it.type === "wire"
                  ? "∿"
                  : it.n;
}
export default function Page() {
  const [s, S] = useState<any>(null),
    [room, R] = useState(""),
    [token, T] = useState(""),
    [me, M] = useState(1),
    [name, N] = useState(""),
    [code, C] = useState(""),
    [activeRoom, ActiveRoom] = useState(-1),
    [mode, Mode] = useState("explore"),
    [board, B] = useState(0),
    [selected, Sel] = useState(""),
    [msg, Msg] = useState(""),
    [rejected, Rejected] = useState(""),
    [clock, Clock] = useState(Date.now()),
    [busy, Busy] = useState(false),
    [remove, Remove] = useState(false),
    [sessions, Sessions] = useState<any[]>([]),
    [lineupSel, LineupSel] = useState<number[]>(puzzles.map((_, i) => i));
  const [packageId, SetPackage] = useState("");
  const [showLightHints, ShowLightHints] = useState(false),
    [hoverLight, HoverLight] = useState(-1);

  // A run is a lineup of room slots. `board` is a slot index; each slot's puzzle
  // kind comes from the lineup, so the same puzzle can occupy several slots.
  const lineup = s?.lineup,
    rooms = s?.rooms,
    kind = s?.rooms?.[board]?.kind,
    total = lineup?.length || 0,
    slotName = (i: number) => (lineup ? puzzles[lineup[i]].name : ""),
    slotIcon = (i: number) => (lineup ? puzzles[lineup[i]].icon : ""),
    slotRules = (i: number) => (lineup ? puzzles[lineup[i]].rules : ""),
    waterRoom = s && kind === "pipe" ? rooms[board] : null,
    waterFlowing =
      !!waterRoom?.waterTest &&
      clock < waterRoom.waterTest.startedAt + waterRoom.waterTest.duration,
    waterTest = waterRoom?.waterTest,
    lightHints =
      s &&
      kind === "switch" &&
      showLightHints &&
      readyToSolve(rooms[board])
        ? solveLights(rooms[board].lights)
        : [],
    beamPreview =
      s && kind === "mirror" && readyToSolve(rooms[board])
        ? traceBeam(rooms[board])
        : null;

  const ref = useRef<any>(null);
  const pending = useRef(0),
    latest = useRef<any>(null);
  useEffect(() => {
    const t = setInterval(() => Clock(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    try {
      let saved = JSON.parse(sessionStorage.getItem("workshop") || "null");
      if (saved) {
        R(saved.room);
        T(saved.token);
        M(saved.me);
        Sessions(saved.sessions || []);
      }
    } catch {}
  }, []);
  useEffect(() => {
    if (!room) return;
    let stopped = false;
    const apply = (d: any) => {
      if (!stopped && pending.current === 0)
        S((old: any) => (!old || d.version >= old.version ? upgrade(d) : old));
    };
    const poll = async () => {
      try {
        let r = await requestRoom("/api/room?code=" + room),
          d: any = await r.json();
        if (r.ok) apply(d);
      } catch {
        Msg("Connection interrupted. Retrying…");
      }
    };
    poll();
    // A hosted room pushes state down a socket, so the poll only has to be
    // slow enough not to waste requests and fast enough to heal a missed push.
    let i = setInterval(poll, remoteRooms ? 15000 : 900);
    const unsubscribe = subscribeRoom(room, token, apply);
    return () => {
      stopped = true;
      clearInterval(i);
      unsubscribe();
    };
  }, [room, token]);
  async function send(a: any) {
    const placing = a.type === "place" || a.type === "assist";
    if (busy && !placing) return;
    if (!placing) Busy(true);
    pending.current++;
    if (placing) {
      S((old: any) => {
        try {
          let next = structuredClone(old);
          next.players = next.players.map((p: any) => ({
            ...p,
            token: p.id === me ? token : "",
          }));
          return act(next, token, a);
        } catch {
          return old;
        }
      });
    }
    try {
      let r = await requestRoom("/api/room", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...a, code: a.code || room, token }),
        }),
        d: any = await r.json();
      if (!r.ok) throw Error(d.error);
      if (
        d.state &&
        (!latest.current || d.state.version >= latest.current.version)
      )
        latest.current = d.state;
      if (a.type === "create" || a.type === "join") {
        let rr = d.code || a.code || room;
        R(rr);
        T(d.token);
        M(d.player);
        let list =
          a.type === "create"
            ? [{ token: d.token, me: d.player }]
            : [...sessions, { token: d.token, me: d.player }];
        Sessions(list);
        sessionStorage.setItem(
          "workshop",
          JSON.stringify({
            room: rr,
            token: d.token,
            me: d.player,
            sessions: list,
          }),
        );
      }
      Msg("");
      if (a.type === "stash" || a.type === "dropAll") Sel("");
      if (
        a.type === "drop" ||
        a.type === "carry" ||
        a.type === "deliver" ||
        a.type === "place"
      )
        Sel((current) => (current === a.item ? "" : current));
    } catch (e: any) {
      Msg(e.message);
      if (a.type === "place") {
        const key = a.board + ":" + a.cell;
        Rejected(key);
        setTimeout(
          () => Rejected((current) => (current === key ? "" : current)),
          1200,
        );
      }
    } finally {
      pending.current--;
      if (pending.current === 0 && latest.current) {
        S(upgrade(latest.current));
        latest.current = null;
      }
      if (!placing) Busy(false);
    }
  }
  const carried =
      s?.items.filter((i: any) => i.owner === me && i.cell === null) || [],
    tray =
      s?.items.filter(
        (i: any) => i.owner === "tray:" + board && i.cell === null,
      ) || [],
    inv = mode === "puzzle" ? tray : carried,
    partner = s?.players.find((p: any) => p.id !== me),
    done = s?.completed?.length || 0;
  function addRoom(k: number) {
    if (lineupSel.length >= 16) {
      Msg("A run can hold at most 16 rooms.");
      return;
    }
    LineupSel([...lineupSel, k]);
  }
  function removeRoom(idx: number) {
    LineupSel(lineupSel.filter((_, i) => i !== idx));
  }
  useEffect(() => {
    const selectSlot = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.repeat ||
        target?.isContentEditable ||
        target?.closest("input, textarea, select")
      )
        return;
      if (!s || !["1", "2", "3", "4", "5"].includes(e.key)) return;
      const item = inv[Number(e.key) - 1];
      if (!item) return;
      e.preventDefault();
      Sel(item.id);
      Remove(false);
    };
    window.addEventListener("keydown", selectSlot);
    return () => window.removeEventListener("keydown", selectSlot);
  }, [s, me, mode, board]);
  const cooldown = Math.max(
    0,
    Math.ceil(
      (5000 -
        (clock -
          (s?.players.find((p: any) => p.id === me)?.assistAt?.[board] || 0))) /
        1000,
    ),
  );
  useEffect(() => {
    if (activeRoom === board && waterFlowing) return;
    if (s && activeRoom >= 0 && s.completed.includes(activeRoom)) {
      ActiveRoom(-1);
      Mode("explore");
      Sel("");
      Remove(false);
      const next = s.unlocked.find((i: number) => !s.completed.includes(i));
      if (next !== undefined) B(next);
    }
  }, [s, activeRoom, waterFlowing]);
  function openPuzzle(i: number) {
    if (!s.unlocked.includes(i) || s.completed.includes(i)) {
      Msg("Complete an open room to unlock this one.");
      return;
    }
    ActiveRoom(i);
    B(i);
    Mode("puzzle");
    Sel("");
    Remove(false);
    send({ type: "load", board: i });
  }
  function stationClick(i: number) {
    if (!s.unlocked.includes(i) || s.completed.includes(i)) return;
    if (mode === "explore" && selected) {
      B(i);
      send({ type: "deliver", board: i, item: selected });
    } else openPuzzle(i);
  }
  function cell(c: number) {
    if (mode !== "puzzle" || (kind === "pipe" && waterFlowing)) return;
    if (remove) send({ type: "remove", board, cell: c, tray: true });
    else if (selected) send({ type: "place", board, cell: c, item: selected });
    else if (readyToSolve(rooms[board]))
      send({ type: "use", board, cell: c });
    else Msg("Fill every required socket before solving this puzzle.");
  }
  const inventoryPanel = (
    <div className="inventory">
      <div className="sectionbar">
        <span>
          {mode === "puzzle"
            ? slotName(board).toUpperCase() + " / SHARED PIECE TRAY"
            : "CARRIED ITEMS / FIVE POCKETS"}
        </span>
        <span>
          {inv.length}
          {mode === "explore" ? "/5" : ""} ITEMS
        </span>
      </div>
      <div className={"slots " + (mode === "puzzle" ? "traySlots" : "")}>
        {Array.from(
          { length: mode === "puzzle" ? Math.max(inv.length, 1) : 5 },
          (_, i) => {
            let it = inv[i];
            return (
              <button
                key={i}
                className={
                  it
                    ? "filled " +
                      it.type +
                      (selected === it.id ? " chosen" : "")
                    : ""
                }
                onClick={() => {
                  if (it) {
                    Sel(selected === it.id ? "" : it.id);
                    Remove(false);
                  }
                }}
              >
                <small>{i + 1}</small>
                <strong>{it ? symbol(it) : "+"}</strong>
                <span>{it ? it.type : "Empty"}</span>
              </button>
            );
          },
        )}
      </div>
      <div className="inventoryFoot">
        <span>
          {selected
            ? "Selected: " +
              selected +
              (mode === "puzzle"
                ? " · tap any highlighted empty socket"
                : " · click its puzzle to deliver")
            : mode === "puzzle"
              ? "Select a tray piece, then place it in the puzzle."
              : "Select a carried piece, then click its puzzle to deliver it."}
        </span>
        <button
          disabled={!selected || busy}
          onClick={() =>
            send({
              type: mode === "puzzle" ? "carry" : "drop",
              ...(mode === "puzzle" ? { board } : { floorRoom: activeRoom }),
              item: selected,
            })
          }
        >
          {mode === "puzzle" ? "Carry item ↑" : "Drop ↓"}
        </button>
        {mode === "explore" && (
          <button
            disabled={busy || carried.length === 0}
            onClick={() => send({ type: "dropAll", floorRoom: activeRoom })}
          >
            Drop all ↓
          </button>
        )}
      </div>
    </div>
  );
  return (
    <main>
      <header>
        <a className="brand" href="./">
          ◈{" "}
          <span>
            THE PUZZLE
            <br />
            <b>WORKSHOP</b>
          </span>
        </a>
        <div className="topnote">
          COOPERATIVE ZOMBIE DEFENSE <span className="pill">DEMO 01</span>
        </div>
        <div className="connection">
          <i />{" "}
          {room
            ? (remoteRooms ? "ROOM " : "LOCAL ROOM ") + room
            : "2 PLAYERS · PICK YOUR ROOMS"}
        </div>
      </header>
      {!s ? (
        <section className="lobby">
          <div>
            <p className="eyebrow">TWO MINDS. ONE WAY OUT.</p>
            <h1>
              Some things are
              <br />
              better solved <em>together.</em>
            </h1>
            <p className="intro">
              A room full of curious machines. Pick the rooms for your run, then
              solve them to activate defenses against zombies outside. Earn
              fighter packages, complete their picture puzzles, and recruit your
              team.
            </p>
            <div className="miniStations">
              {names.map((n, i) => (
                <div key={n}>
                  <span>{icons[i]}</span>
                  {n}
                </div>
              ))}
            </div>
          </div>
          <div className="joinbox">
            <span className="eyebrow">ENTER THE WORKSHOP</span>
            <h2>Let’s make a little progress.</h2>
            <label>
              Your name
              <input
                value={name}
                onChange={(e) => N(e.target.value)}
                placeholder="Player name"
                maxLength={20}
              />
            </label>
            <div className="lineupPicker">
              <div className="sectionbar">
                <span>CHOOSE YOUR ROOMS</span>
                <span>
                  {lineupSel.length}/16
                </span>
              </div>
              <div className="lineupChips">
                {lineupSel.length ? (
                  lineupSel.map((k, i) => (
                    <span key={i} className="lineupChip">
                      <span>{icons[k]}</span>
                      {names[k]}
                      <button
                        onClick={() => removeRoom(i)}
                        aria-label={"Remove " + names[k]}
                      >
                        ×
                      </button>
                    </span>
                  ))
                ) : (
                  <small>Add at least one room.</small>
                )}
              </div>
              <div className="lineupAdd">
                {names.map((n, k) => (
                  <button key={k} onClick={() => addRoom(k)} title={"Add " + n}>
                    <span>{icons[k]}</span>
                    {n}
                  </button>
                ))}
              </div>
              <div className="lineupActions">
                <button onClick={() => LineupSel(puzzles.map((_, i) => i))}>
                  Standard 8
                </button>
                <button onClick={() => LineupSel([])}>Clear</button>
              </div>
            </div>
            <button
              className="primary"
              disabled={busy || lineupSel.length === 0}
              onClick={() => send({ type: "create", name, lineup: lineupSel })}
            >
              Create a room <span>↗</span>
            </button>
            <div className="divider">or join your partner</div>
            <label>
              Room code
              <input
                value={code}
                onChange={(e) => C(e.target.value.toUpperCase())}
                placeholder="8-character code"
                maxLength={8}
              />
            </label>
            <button
              disabled={busy || code.length !== 8}
              onClick={() => send({ type: "join", code, name })}
            >
              Join room →
            </button>
            <small>
              {remoteRooms
                ? "Up to two players share one room. Enter the code on any device to join."
                : "Offline edition: local play, or tabs in this same browser. Room codes do not connect different devices."}
            </small>
          </div>
        </section>
      ) : (
        <>
          <div className="gameHeading">
            <div>
              <p className="eyebrow">WORKSHOP / ROOM {room}</p>
              <h1>
                {done === total
                  ? "You found your way out."
                  : "A little teamwork goes a long way."}
              </h1>
            </div>
            <div className="progress">
              <strong>
                {done}
                <span>/{" " + total}</span>
              </strong>
              <small>ROOMS COMPLETED</small>
            </div>
          </div>
          <nav className="roomNav" aria-label="Workshop rooms">
            <button
              className={activeRoom === -2 ? "chosen" : ""}
              onClick={() => {
                ActiveRoom(-2);
                Mode("explore");
                Sel("");
              }}
            >
              <span>Earn fighters</span>
              <b>Picture Recruitment Room</b>
            </button>
            <button
              className={activeRoom === -1 ? "chosen" : ""}
              onClick={() => {
                ActiveRoom(-1);
                Mode("explore");
                Sel("");
                Remove(false);
              }}
            >
              <span>Shared items</span>
              <b>Main room</b>
            </button>
            {lineup.map((k, i) => (
              <button
                key={i}
                disabled={!s.unlocked.includes(i) || s.completed.includes(i)}
                className={activeRoom === i ? "chosen" : ""}
                onClick={() => {
                  ActiveRoom(i);
                  B(i);
                  Mode("explore");
                  Sel("");
                  Remove(false);
                }}
              >
                <span>
                  {s.completed.includes(i)
                    ? "🔒"
                    : s.unlocked.includes(i)
                      ? "○"
                      : "🔒"}{" "}
                  Room {i + 1}
                </span>
                <b>{slotName(i)}</b>
              </button>
            ))}
          </nav>
          <p className="progressHint">
            The first three rooms start open. Complete a room to unlock the
            next. Solved rooms close. Used pieces go into the main room box;
            spare pieces return to the floor.
          </p>
          <div className="playlayout">
            <section className="roomSection">
              <div className="sectionbar">
                <span>01 / THE ROOM</span>
                <span>
                  {partner
                    ? partner.name + " is your partner"
                    : "Waiting for your partner"}
                </span>
              </div>
              <div
                className="room"
                ref={ref}
                onClick={(e) => {
                  if (e.target !== e.currentTarget) return;
                  let r = e.currentTarget.getBoundingClientRect();
                  send({
                    type: "move",
                    x: ((e.clientX - r.left) / r.width) * 100,
                    y: ((e.clientY - r.top) / r.height) * 100,
                  });
                }}
              >
                <div className="roomLabel">
                  {activeRoom === -2
                    ? "PICTURE RECRUITMENT ROOM"
                    : activeRoom === -1
                      ? "MAIN ROOM / SHARED ITEMS"
                      : slotName(activeRoom).toUpperCase() +
                        " / ROOM " +
                        (activeRoom + 1)}
                </div>
                <div className={"exit " + (done === total ? "open" : "")}>
                  {s.completed.includes(activeRoom)
                    ? "ROOM COMPLETE ✓"
                    : "COMPLETE PUZZLE TO UNLOCK A ROOM"}
                </div>
                {lineup.map(
                  (k, i) =>
                    (i === activeRoom ||
                      (activeRoom === -1 &&
                        s.unlocked.includes(i) &&
                        !s.completed.includes(i))) && (
                      <button
                        key={i}
                        className={
                          "station s" +
                          (activeRoom === -1
                            ? s.unlocked
                                .filter(
                                  (b: number) => !s.completed.includes(b),
                                )
                                .indexOf(i)
                            : 0) +
                          (board === i ? " active" : "") +
                          (rooms[i].solved ? " complete" : "")
                        }
                        onClick={() => stationClick(i)}
                      >
                        <span className="stationIcon">
                          {rooms[i].solved ? "✓" : slotIcon(i)}
                        </span>
                        <b>{slotName(i)}</b>
                        <small>
                          {s.completed.includes(i)
                            ? "RESTORED"
                            : "STATION 0" + (i + 1)}
                        </small>
                      </button>
                    ),
                )}
                {s.items
                  .filter(
                    (i: any) =>
                      i.owner === null &&
                      i.cell === null &&
                      activeRoom !== -2 &&
                      (activeRoom === -1 ||
                        i.floorRoom === activeRoom ||
                        compatible(rooms[activeRoom], i)),
                  )
                  .map((it: any) => (
                    <button
                      key={it.id}
                      title={"Pick up " + it.type + " " + it.n}
                      className={"pickup " + it.type}
                      style={{ left: it.x + "%", top: it.y + "%" }}
                      onClick={() =>
                        (() => {
                          Mode("explore");
                          Sel("");
                          send({ type: "pickup", item: it.id });
                        })()
                      }
                    >
                      {symbol(it)}
                    </button>
                  ))}
                {s.players.map((p: any) => (
                  <div
                    className={"player player" + p.id}
                    key={p.id}
                    style={{ left: p.x + "%", top: p.y + "%" }}
                  >
                    <span>{p.id === me ? "YOU" : "P" + p.id}</span>
                    <b>{p.name}</b>
                  </div>
                ))}
                <div className="roomHint">
                  Tap pieces to collect · Tap the floor to move
                </div>
              </div>
              {activeRoom === -1 && (
                <DefensePanel
                  state={s}
                  busy={busy}
                  send={send}
                  meId={me}
                  onPackage={(id) => {
                    SetPackage(id);
                    ActiveRoom(-2);
                    Mode("explore");
                    Sel("");
                  }}
                />
              )}
              {activeRoom === -1 && (
                <section
                  className="partsBox"
                  aria-label="Shared box of solved puzzle pieces"
                >
                  <div className="sectionbar">
                    <span>MAIN ROOM / USED PIECES BOX</span>
                    <span>
                      {s.items.filter((it: any) => it.owner === "box").length}{" "}
                      PIECES
                    </span>
                  </div>
                  <p>
                    Pieces used in completed puzzles are stored here. Tap one to
                    carry it for another puzzle.
                  </p>
                  <div className="boxPieces">
                    {s.items
                      .filter((it: any) => it.owner === "box")
                      .map((it: any) => (
                        <button
                          key={it.id}
                          disabled={busy || carried.length >= 5}
                          aria-label={"Take " + it.type + " " + it.n + " from the box"}
                          onClick={() => {
                            Mode("explore");
                            Sel("");
                            send({ type: "pickup", item: it.id });
                          }}
                        >
                          <strong>{symbol(it)}</strong>
                          <span>
                            {it.type} {it.n}
                          </span>
                        </button>
                      ))}
                  </div>
                  {!s.items.some((it: any) => it.owner === "box") && (
                    <small>The box fills when you solve a puzzle.</small>
                  )}
                  {carried.length >= 5 && (
                    <small>
                      Your pockets are full. Deliver or drop an item to make
                      space.
                    </small>
                  )}
                </section>
              )}
              {
                <div className="announcements" role="status" aria-live="polite">
                  <p className="eyebrow">WORKSHOP ANNOUNCEMENTS</p>
                  {s.announcements.length ? (
                    s.announcements.map((text: string, i: number) => (
                      <p key={i}>{text}</p>
                    ))
                  ) : (
                    <p>The first three rooms are open. Solve one to open the next.</p>
                  )}
                </div>
              }
              {mode === "explore" && activeRoom !== -2 && (
                <>
                  <div className="roomTray">
                    <div className="sectionbar">
                      <span>{slotName(board).toUpperCase()} / SHARED TRAY</span>
                      <span>{tray.length} PIECES</span>
                    </div>
                    <div className="roomTrayPieces">
                      {tray.length ? (
                        tray.map((it: any) => (
                          <span
                            className={it.type}
                            key={it.id}
                            title={it.type + " " + it.n}
                          >
                            {symbol(it)}
                          </span>
                        ))
                      ) : (
                        <small>
                          Select a carried item and click its puzzle to deliver
                          it here.
                        </small>
                      )}
                    </div>
                    {(kind === "tile" || kind === "tent") && (
                      <div className="assistRow">
                        <button
                          className="primary"
                          disabled={
                            ASSIST_BLOCKED.has(kind) ||
                            cooldown > 0 ||
                            rooms[board].solved ||
                            tray.length === 0
                          }
                          onClick={() => {
                            Sel("");
                            send({ type: "assist", board });
                          }}
                        >
                          {cooldown > 0
                            ? "Ready in " + cooldown + "s"
                            : "Place & lock 🔒"}
                        </button>
                        <small>
                          Uses one tray piece · 5-second test cooldown
                        </small>
                      </div>
                    )}
                    <button
                      className="solveTray"
                      disabled={
                        busy ||
                        s.completed.includes(board) ||
                        !carried.some((it: any) => compatible(rooms[board], it))
                      }
                      onClick={() => send({ type: "stash", board })}
                    >
                      Load tray from pockets ↓
                    </button>
                    <button
                      className="solveTray testRoomLoad"
                      title="Testing shortcut: collect matching loose room pieces into this tray"
                      disabled={
                        busy ||
                        s.completed.includes(board) ||
                        filledSockets(rooms[board]) +
                          tray.length +
                          carried.filter((it: any) => compatible(rooms[board], it))
                            .length >=
                          requiredPieces(rooms[board]) ||
                        !s.items.some(
                          (it: any) =>
                            it.owner === null &&
                            it.cell === null &&
                            compatible(rooms[board], it),
                        )
                      }
                      onClick={() => send({ type: "stashRoom", board })}
                    >
                      Load tray from room ↓ <small>TEST</small>
                    </button>
                    <button
                      className="solveTray"
                      disabled={busy || s.completed.includes(board)}
                      onClick={() => openPuzzle(board)}
                    >
                      Solve puzzle · load matching pieces →
                    </button>
                  </div>
                  {inventoryPanel}
                </>
              )}
              {mode === "puzzle" && (
                <div className="trayNavigation">
                  <button
                    onClick={() => {
                      Mode("explore");
                      Sel("");
                      Remove(false);
                    }}
                  >
                    ← Back to exploring
                  </button>
                  <small>
                    Shared tray · your backpack holds {carried.length}/5
                  </small>
                </div>
              )}
              <div className="partnerbar">
                <span className="dot" />
                <span>
                  {s.players.find((p: any) => p.id === me)?.name}{" "}
                  <small>PLAYER {me}</small>
                </span>
                {sessions.length === 2 ? (
                  <button
                    onClick={() => {
                      let other = sessions.find((p) => p.me !== me);
                      T(other.token);
                      M(other.me);
                      Sel("");
                      sessionStorage.setItem(
                        "workshop",
                        JSON.stringify({
                          room,
                          token: other.token,
                          me: other.me,
                          sessions,
                        }),
                      );
                    }}
                  >
                    Switch player ⇄
                  </button>
                ) : s.players.length === 1 ? (
                  <button
                    onClick={() =>
                      send({ type: "join", name: "Player 2", code: room })
                    }
                  >
                    Add local player
                  </button>
                ) : (
                  <span>
                    {partner?.name} ·{" "}
                    {s.items.filter((i: any) => i.owner === partner?.id).length}
                    /5 items
                  </span>
                )}
              </div>
            </section>
            <aside>
              {activeRoom === -2 ? (
                <PictureRoom
                  state={s}
                  packageId={packageId}
                  setPackage={SetPackage}
                  send={send}
                  busy={busy}
                />
              ) : (
                <>
                  <div className="sectionbar">
                    <span>02 / PUZZLE FRAME</span>
                    <span className="pill">
                      {rooms[board].solved ? "COMPLETE" : "IN PROGRESS"}
                    </span>
                  </div>
                  <div className="puzzleHead">
                    <span className={"bigicon " + (kind || "")}>
                      {slotIcon(board)}
                    </span>
                    <div>
                      <p className="eyebrow">STATION 0{board + 1}</p>
                      <h2>{slotName(board)}</h2>
                    </div>
                  </div>
                  <p className="rules">{slotRules(board)}</p>
                  {kind === "battery" && (
                    <div className="circuitReadings">
                      <h3>Defense power supply</h3>
                      <p>
                        Each row is one series circuit: voltage source →
                        resistor / switch. Tap to adjust. Close the switch, then
                        match the target current.
                      </p>
                      {circuitReadings(rooms[board]).map((r: any, i: number) => (
                        <p
                          key={i}
                          className={r.matched ? "circuitMatched" : ""}
                        >
                          <b>
                            {
                              [
                                "Floodlights",
                                "Turret control",
                                "Electric fence",
                              ][i]
                            }
                          </b>
                          <br />
                          {r.voltage} V ÷ {r.resistance} Ω ={" "}
                          {r.current.toFixed(1)} mA · Target {r.target} mA{" "}
                          {r.matched ? "✓" : ""}
                        </p>
                      ))}
                    </div>
                  )}
                  {kind === "gear" && (
                    <div className="machineGuide">
                      <h3>Get every gear to the right speed</h3>
                      <ol>
                        <li>
                          Fill the nine sockets with gears, weights, or pipes.
                        </li>
                        <li>
                          Tap a gear to cycle:{" "}
                          <b>Stopped → Slow → Medium → Fast → Stopped</b>.
                        </li>
                        <li>
                          Match <b>Now</b> to <b>Need</b>. Green gears are
                          correct.
                        </li>
                      </ol>
                      <p>
                        Example: <b>Now: Stopped (0)</b>,{" "}
                        <b>Need: Medium (2)</b> — tap twice.
                      </p>
                      <div className="machineMeter">
                        <strong>
                          {
                            rooms[board].grid.filter(
                              (id: any, i: number) =>
                                id && rooms[board].settings[i] === (i % 3) + 1,
                            ).length
                          }
                          /9 gears matched
                        </strong>
                        <progress
                          max="9"
                          value={
                            rooms[board].grid.filter(
                              (id: any, i: number) =>
                                id && rooms[board].settings[i] === (i % 3) + 1,
                            ).length
                          }
                        />
                      </div>
                    </div>
                  )}
                  {kind === "tile" && (
                    <p className="progressHint">
                      {rooms[board].assembled
                        ? "Tap a highlighted tile to slide it into the gap. Moves: " +
                          (rooms[board].sliderMoves || 0)
                        : "Place any numbered tile in an empty socket. The GAP stays empty."}
                    </p>
                  )}
                  <p className="progressHint">
                    {s.completed.includes(board)
                      ? "Room closed"
                      : filledSockets(rooms[board]) +
                        "/" +
                        requiredPieces(rooms[board]) +
                        " sockets filled · " +
                        (readyToSolve(rooms[board])
                          ? "Ready to solve"
                          : "Fill all sockets to begin solving")}
                  </p>
                  {mode === "puzzle" && inventoryPanel}
                  {mode === "explore" && (
                    <button
                      className="primary openPuzzle"
                      disabled={busy || s.completed.includes(board)}
                      onClick={() => openPuzzle(board)}
                    >
                      Solve puzzle →
                    </button>
                  )}
                  {kind === "tent" && (
                    <div className="colCounts">
                      <span />
                      {[2, 0, 1, 0, 2].map((v, i) => (
                        <b key={i}>{v}</b>
                      ))}
                    </div>
                  )}
                  <div
                    className={
                      "puzzleGrid " +
                      (kind === "tent" ? "forest" : "") +
                      (kind === "pipe" ? " waterGrid" : "") +
                      (kind === "mirror" ? " beamGrid" : "") +
                      (kind === "gear" ? " machineGrid" : "") +
                      (kind === "battery" ? " circuitGrid" : "")
                    }
                  >
                    {kind === "mirror" && (
                      <>
                        <div className="beamEmitter">EMITTER →</div>
                        <div className="beamReceiver">→ RECEIVER</div>
                        {beamPreview && (
                          <svg
                            className="beamOverlay"
                            viewBox="0 0 300 300"
                            aria-label="Light beam route"
                          >
                            {beamPreview.segments.map(
                              (v: number[], i: number) => (
                                <line
                                  key={i}
                                  x1={50 + v[0] * 100}
                                  y1={50 + v[1] * 100}
                                  x2={50 + v[2] * 100}
                                  y2={50 + v[3] * 100}
                                />
                              ),
                            )}
                          </svg>
                        )}
                      </>
                    )}
                    {kind === "pipe" && (
                      <>
                        <div
                          className="waterPort inlet"
                          aria-label="Water inlet aligned with the first tile"
                        >
                          <span>IN</span>
                          <svg viewBox="0 0 100 100">
                            <path d="M0 50 H100" />
                            <path className="arrow" d="M55 32 L75 50 L55 68" />
                          </svg>
                        </div>
                        <div
                          className="waterPort outlet"
                          aria-label="Water outlet aligned with the last tile"
                        >
                          <svg viewBox="0 0 100 100">
                            <path d="M0 50 H100" />
                            <path className="arrow" d="M55 32 L75 50 L55 68" />
                          </svg>
                          <span>OUT</span>
                        </div>
                      </>
                    )}
                    {Array.from({ length: rooms[board].grid.length }, (_, i) => {
                      let id =
                        kind === "pipe" && waterTest
                          ? waterTest.pipes[i]
                          : rooms[board].grid[i];
                      let tree = kind === "tent" && trees.includes(i);
                      return (
                        <button
                          key={i}
                          aria-label={
                            kind === "gear" && id
                              ? "Gear " +
                                (i + 1) +
                                ", current speed " +
                                rooms[board].settings[i] +
                                ", required speed " +
                                ((i % 3) + 1) +
                                ". Tap to change speed."
                              : slotName(board) + " cell " + (i + 1)
                          }
                          aria-invalid={rejected === board + ":" + i}
                          className={
                            (kind === "switch" && lightHints.includes(i)
                              ? "lightHint "
                              : "") +
                            (kind === "switch" &&
                            hoverLight >= 0 &&
                            lightNeighbors(hoverLight).includes(i)
                              ? "neighborPreview "
                              : "") +
                            (kind === "mirror" && beamPreview?.blocked === i
                              ? "beamBlocked "
                              : "") +
                            (kind === "tile" &&
                            rooms[board].assembled &&
                            id &&
                            Math.abs(
                              Math.floor(
                                rooms[board].grid.indexOf(null) / 3,
                              ) - Math.floor(i / 3),
                            ) +
                              Math.abs(
                                (rooms[board].grid.indexOf(null) % 3) -
                                  (i % 3),
                              ) ===
                              1
                              ? "movableTile "
                              : "") +
                            (kind === "pipe" && selected && !id
                              ? "placementTarget "
                              : "") +
                            (kind === "pipe" &&
                            waterTest?.path.includes(i) &&
                            clock >=
                              waterTest.startedAt +
                                waterTest.path.indexOf(i) * 300
                              ? "waterWet "
                              : "") +
                            (kind === "pipe" &&
                            waterTest?.leak === i &&
                            !waterFlowing
                              ? "waterLeak "
                              : "") +
                            (kind === "switch" && id && !rooms[board].lights[i]
                              ? "lightOff "
                              : "") +
                            (rejected === board + ":" + i ? "rejected " : "") +
                            (id ? "occupied " : "") +
                            (kind === "switch" && rooms[board].lights[i]
                              ? "lit "
                              : "") +
                            (tree ? "tree " : "") +
                            (kind === "tent" ? "forestcell" : "")
                          }
                          disabled={
                            (kind === "pipe" && waterFlowing) ||
                            mode !== "puzzle" ||
                            (busy && !selected) ||
                            (rooms[board].solved && !remove)
                          }
                          onMouseEnter={() => {
                            if (kind === "switch") HoverLight(i);
                          }}
                          onMouseLeave={() => HoverLight(-1)}
                          onFocus={() => {
                            if (kind === "switch") HoverLight(i);
                          }}
                          onBlur={() => HoverLight(-1)}
                          onClick={() => cell(i)}
                        >
                          {kind === "pipe" && id ? (
                            <svg viewBox="0 0 100 100">
                              <circle cx="50" cy="50" r="13" />
                              {connections(
                                Number(id.slice(4)),
                                (waterTest?.rot || rooms[board].rot)[i],
                              ).map((d) => (
                                <path
                                  key={d}
                                  d={
                                    "M50 50 L" +
                                    [
                                      [50, 0],
                                      [100, 50],
                                      [50, 100],
                                      [0, 50],
                                    ][d].join(" ")
                                  }
                                />
                              ))}
                            </svg>
                          ) : kind === "tile" ? (
                            id ? (
                              Number(id.slice(4)) + 1
                            ) : rooms[board].assembled ? (
                              "GAP"
                            ) : i === 8 ? (
                              "GAP"
                            ) : (
                              "+"
                            )
                          ) : kind === "switch" ? (
                            id ? (
                              <span>
                                {rooms[board].lights[i] ? "☀" : "○"}
                                <small className="socketLabel">
                                  {rooms[board].lights[i] ? "ON" : "OFF"}
                                  {lightHints.includes(i) ? " · PRESS" : ""}
                                </small>
                              </span>
                            ) : (
                              "+"
                            )
                          ) : kind === "tent" ? (
                            tree ? (
                              "♧"
                            ) : id ? (
                              "⛺"
                            ) : (
                              "·"
                            )
                          ) : kind === "gear" && id ? (
                            <GearSocket
                              speed={rooms[board].settings[i]}
                              target={(i % 3) + 1}
                            />
                          ) : kind === "battery" && id ? (
                            <CircuitSymbol
                              column={i % 3}
                              value={rooms[board].settings[i]}
                            />
                          ) : id ? (
                            <span>
                              {kind === "weight"
                                ? s.items.find((it: any) => it.id === id)?.n
                                : kind === "mirror"
                                  ? ["·", "/", "\\"][
                                      rooms[board].settings[i] % 3
                                    ]
                                  : rooms[board].settings[i]
                                    ? "🟢"
                                    : "○"}
                              <small className="socketLabel">
                                {kind === "weight"
                                  ? i < 3
                                    ? "LEFT"
                                    : "RIGHT"
                                  : kind === "gear"
                                    ? "Target " + ((i % 3) + 1)
                                    : s.items.find((it: any) => it.id === id)
                                        ?.type}
                              </small>
                            </span>
                          ) : (
                            <span>
                              +
                              <small className="socketLabel">
                                {kind === "pipe"
                                  ? selected
                                    ? "Place pipe"
                                    : "Empty socket"
                                  : kind === "gear"
                                    ? "Target " + ((i % 3) + 1)
                                    : "Socket " + (i + 1)}
                              </small>
                            </span>
                          )}
                          {rooms[board].locked.includes(i) && (
                            <span className="lockedBadge">🔒</span>
                          )}
                          {kind === "tent" && i % 5 === 4 && (
                            <span className="rowCount">1</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  {kind === "switch" && (
                    <div className="lightControls">
                      <p>
                        {readyToSolve(rooms[board])
                          ? rooms[board].lights.filter(Boolean).length +
                            " lights on · " +
                            (rooms[board].lightMoves || 0) +
                            " moves"
                          : "Install all nine switches or batteries to begin."}
                      </p>
                      <button
                        disabled={
                          !readyToSolve(rooms[board]) ||
                          s.completed.includes(board)
                        }
                        onClick={() => ShowLightHints(!showLightHints)}
                      >
                        {showLightHints ? "Hide hints" : "Show solution hints"}
                      </button>
                      <small>
                        {showLightHints
                          ? "Press each marked light once, in any order. Hints update after every move."
                          : "Each press toggles this light plus its up, down, left and right neighbors."}
                      </small>
                    </div>
                  )}
                  {kind === "mirror" && (
                    <div className="waterControls">
                      <button
                        className="primary"
                        disabled={
                          busy ||
                          mode !== "puzzle" ||
                          !readyToSolve(rooms[board]) ||
                          s.completed.includes(board)
                        }
                        onClick={() => send({ type: "testBeam", board })}
                      >
                        Test beam · light the receiver →
                      </button>
                      <p role="status">
                        {beamPreview
                          ? beamPreview.reason
                          : "Fill all nine sockets to switch on the beam preview."}
                      </p>
                    </div>
                  )}
                  {kind === "pipe" && (
                    <div className="waterControls">
                      <button
                        className="primary"
                        disabled={
                          busy ||
                          mode !== "puzzle" ||
                          !readyToSolve(rooms[board]) ||
                          waterFlowing ||
                          s.completed.includes(board)
                        }
                        onClick={() => {
                          Sel("");
                          send({ type: "testWater", board });
                        }}
                      >
                        Done · turn on water →
                      </button>
                      <p role="status">
                        {waterFlowing
                          ? "Water is flowing…"
                          : waterTest
                            ? waterTest.passed
                              ? "Outlet reached! Room complete."
                              : "Leak at socket " +
                                (waterTest.leak + 1) +
                                ": " +
                                waterTest.reason
                            : "Fill all sockets, rotate the pipes, then test the flow."}
                      </p>
                    </div>
                  )}
                  <div className="resetRow">
                    <button
                      disabled={busy || s.completed.includes(board)}
                      onClick={() => {
                        Sel("");
                        Remove(false);
                        send({ type: "reset", board });
                      }}
                    >
                      Reset puzzle ↺
                    </button>
                    <small>
                      Returns placed pieces to this tray and clears locks.
                    </small>
                  </div>
                  <div className="frameActions">
                    <button
                      className={remove ? "toggled" : ""}
                      onClick={() => {
                        Remove(!remove);
                        Sel("");
                      }}
                    >
                      {remove ? "Retrieval mode ✓" : "Retrieve a piece"}
                    </button>
                    <small>
                      {kind === "tile" && rooms[board].assembled
                        ? "Tap a tile beside the gap."
                        : remove
                          ? "Tap a placed piece to return it to the shared tray."
                          : selected
                            ? "Tap an empty frame to place your piece."
                            : "Tap a placed piece to interact."}
                    </small>
                  </div>
                  <div className="checklist">
                    {lineup.map((k, i) => (
                      <button
                        key={i}
                        disabled={
                          !s.unlocked.includes(i) || s.completed.includes(i)
                        }
                        onClick={() => {
                          openPuzzle(i);
                        }}
                      >
                        <span className={rooms[i].solved ? "checkDone" : "check"}>
                          {rooms[i].solved ? "✓" : "0" + (i + 1)}
                        </span>
                        <span>{slotName(i)}</span>
                        <small>
                          {s.completed.includes(i)
                            ? "Closed"
                            : s.unlocked.includes(i)
                              ? "Open"
                              : "Locked"}
                        </small>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </aside>
          </div>
          <div className="share">
            <span>
              Bring your partner: <b>{room}</b> · Local players can use
              different stations.{" "}
              {remoteRooms
                ? "Enter this code on any device to join."
                : "Room codes work in tabs sharing this browser’s storage."}
            </span>
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(room);
                  Msg("Room code copied.");
                } catch {
                  Msg("Room code: " + room);
                }
              }}
            >
              Copy room code ↗
            </button>
          </div>
          {done === total && (
            <div className="victory">
              <h2>All defense systems online. Keep recruiting fighters.</h2>
              <p>
                The workshop is restored. Complete your fighter packages and
                defend the perimeter.
              </p>
              <button
                onClick={() => {
                  S(null);
                  R("");
                  T("");
                  Sessions([]);
                  sessionStorage.removeItem("workshop");
                }}
              >
                Start a new adventure →
              </button>
            </div>
          )}
        </>
      )}
      {msg && (
        <div role="status" className="toast" onClick={() => Msg("")}>
          {msg} <span>×</span>
        </div>
      )}
      <footer>
        <span>THE PUZZLE WORKSHOP</span>
        <span>Find a piece. Share an idea. Make it work.</span>
        <span>CO-OP / 01</span>
      </footer>
    </main>
  );
}
