import { useEffect, useRef } from "react";
import { INCREMANCER_PATH, defenseGame, defenseHost } from "../../lib/incremancer";

/**
 * Hosts the embedded Incremancer idle game as the workshop's defense.
 * The iframe's bridge.js (public/incremancer/bridge.js) posts its state
 * here; this component forwards it to the shared room as actions and
 * applies the shared save back into non-host iframes. The room backend is
 * the only transport — the iframe never talks to it directly.
 */
export function IncremancerDefense({ state, send, meId }: {
	state: any;
	send: (a: any) => void;
	meId: number;
}) {
	const ref = useRef<HTMLIFrameElement>(null);
	const game = defenseGame(state);
	const host = defenseHost(state);
	const isHost = !!host && host.id === meId;
	const hostRef = useRef(isHost);
	hostRef.current = isHost;
	const modeRef = useRef(isHost);
	const meRef = useRef(meId);
	meRef.current = meId;
	const sendRef = useRef(send);
	sendRef.current = send;
	const gameRef = useRef(game);
	gameRef.current = game;

	// Tell the iframe who it is when hostship changes, and hand a non-host
	// the shared save when it appears. Re-sending setMode on every save
	// update would reset the bridge's hash baseline and cause a duplicate
	// sync per change, so setMode goes out only on an actual mode change.
	useEffect(() => {
		const win = ref.current?.contentWindow;
		if (!win) return;
		if (isHost !== modeRef.current) {
			modeRef.current = isHost;
			win.postMessage({ src: "incremancer-host", type: "setMode", mode: isHost ? "host" : "mirror" }, window.location.origin);
		}
		if (!isHost && game) {
			win.postMessage({ src: "incremancer-host", type: "apply", save: game.save, level: game.level }, window.location.origin);
		}
	}, [isHost, game]);

	useEffect(() => {
		function onMessage(e: MessageEvent) {
			const d = e.data;
			if (!d || d.src !== "incremancer") return;
			if (e.origin !== window.location.origin) return; // same-origin iframe only
			if (d.type === "hello") {
				const win = ref.current?.contentWindow;
				if (!win) return;
				win.postMessage({ src: "incremancer-host", type: "setMode", mode: hostRef.current ? "host" : "mirror" }, window.location.origin);
				if (!hostRef.current && gameRef.current) {
					win.postMessage({ src: "incremancer-host", type: "apply", save: gameRef.current.save, level: gameRef.current.level }, window.location.origin);
				}
			} else if (d.type === "sync" && hostRef.current) {
				sendRef.current({ type: "incremancerSync", player: meRef.current, save: d.save, level: d.level, state: d.state });
			} else if (d.type === "townDefeated" && hostRef.current) {
				sendRef.current({ type: "townDefeated", player: meRef.current, level: d.level });
			}
		}
		window.addEventListener("message", onMessage);
		return () => window.removeEventListener("message", onMessage);
	}, []);

	return (
		<section className="incremancerBox" aria-label="Incremancer defense">
			<div className="incremancerBar">
				<span>
					TOWN {game ? game.level : "?"} · {isHost ? "you are defending" : (host?.name ?? "a partner") + " is defending — you are mirroring"}
				</span>
				{game && <small>saved {new Date(game.updatedAt).toLocaleTimeString()}</small>}
			</div>
			<iframe
				ref={ref}
				className="incremancerFrame"
				src={INCREMANCER_PATH}
				title="Incremancer — defend the town"
				allow="autoplay"
			/>
		</section>
	);
}
