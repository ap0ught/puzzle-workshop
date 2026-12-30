export const voltages = [3, 6, 9, 12], resistances = [100, 200, 300, 400], targets = [10, 20, 30];
export function circuitReadings(room: any) {
	return targets.map((target, row) => {
		const b = row * 3, voltage = voltages[room.settings[b] % 4], resistance = resistances[room.settings[b + 1] % 4], closed = room.settings[b + 2] % 2 === 1;
		const complete = room.grid.slice(b, b + 3).every(Boolean), current = complete && closed ? voltage / resistance * 1000 : 0;
		return { voltage, resistance, closed, current, target, matched: complete && Math.abs(current - target) < 0.01 };
	});
}
