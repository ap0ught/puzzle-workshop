import assert from 'node:assert/strict';
import {initial,act,check} from '../src/lib/game.ts';
import {rewardRoom} from '../src/lib/defense.ts';
import {traceBeam} from '../src/lib/beam-routing.ts';
import {traceWater} from '../src/lib/waterworks.ts';
import {circuitReadings} from '../src/lib/circuit.ts';
import {solveLights} from '../src/lib/lights-out.ts';
const fresh=()=>{const s=initial();s.players=[{id:1,token:'a',name:'A'}];return s;};

// Beam: the exact user-facing reason and blocked cell for a miss and an empty socket.
{
	const grid=Array(9).fill('mirror0');
	const miss=traceBeam({grid,settings:Array(9).fill(0)});
	assert.equal(miss.passed,false);assert.equal(miss.blocked,2);assert.deepEqual(miss.path,[0,1,2]);
	assert.equal(miss.reason,'The beam misses the receiver. Rotate the highlighted piece.');
	const empty=traceBeam({grid:grid.map((v,i)=>i===1?null:v),settings:Array(9).fill(0)});
	assert.equal(empty.passed,false);assert.equal(empty.blocked,1);assert.deepEqual(empty.path,[0,1]);
	assert.equal(empty.reason,'The beam reached an empty socket.');
}
console.log('PASS: beam miss and empty-socket report the exact cell and reason');

// Water: a pipe whose ports do not include the entry direction leaks at that cell.
{
	const room={grid:Array(9).fill('pipe0'),rot:Array(9).fill(0)};
	room.grid[0]='pipe3'; // ports [down, right] at rotation 0 — no left entry
	const leak=traceWater(room);
	assert.equal(leak.passed,false);assert.equal(leak.leak,0);
	assert.equal(leak.reason,'These pipe ends do not connect.');
}
console.log('PASS: water pipe-end mismatch leaks at the disconnected socket');

// Circuit: correct wiring with the wrong voltage gives a readable but mismatched current;
// an incomplete row carries no current at all.
{
	const full=Array(9).fill('battery0');
	const wrong=circuitReadings({grid:full,settings:[1,1,1,0,2,1,2,2,1]});
	assert.equal(wrong[0].current,30);assert.equal(wrong[0].matched,false);
	assert.equal(wrong[0].voltage,6);assert.equal(wrong[0].resistance,200);
	const partial=full.slice();partial[0]=null;
	const open=circuitReadings({grid:partial,settings:[0,2,1,1,2,1,2,2,1]});
	assert.equal(open[0].current,0);assert.equal(open[0].matched,false);
}
console.log('PASS: circuit reports wrong current without matching, open circuit carries zero');

// Circuit controls: the switch column cycles 0/1 only, the battery column full 0–3.
{
	const s=fresh();s.unlocked=[0,1,2,3,4,5,6,7];
	const room=s.rooms[7];
	for(let c=0;c<9;c++){room.grid[c]='battery'+c;const item=s.items.find(i=>i.id==='battery'+c);item.cell='7:'+c;item.owner=null;}
	for(let k=0;k<4;k++)act(s,'a',{type:'use',board:7,cell:2});
	assert.equal(room.settings[2],0,'switch wrapped 0,1,0,1');
	for(let k=0;k<4;k++)act(s,'a',{type:'use',board:7,cell:0});
	assert.equal(room.settings[0],0,'battery wrapped 0..3');
	act(s,'a',{type:'use',board:7,cell:2});
	assert.equal(room.settings[2],1);
}
console.log('PASS: circuit switch cycles mod 2 while batteries cycle mod 4');

// Gear machine: cycling speeds through 'use' until each matches its target solves the room.
{
	const s=fresh();s.unlocked=[0,1,2,3,4,5,6];
	const room=s.rooms[6];
	for(let c=0;c<9;c++){room.grid[c]='gear'+c;const item=s.items.find(i=>i.id==='gear'+c);item.cell='6:'+c;item.owner=null;}
	for(let c=0;c<9;c++){const target=(c%3)+1;for(let k=0;k<target;k++)act(s,'a',{type:'use',board:6,cell:c});}
	check(s);
	assert.equal(room.solved,true);assert.ok(s.completed.includes(6));assert.ok(s.closed.includes(6));
}
console.log('PASS: gear speeds cycled to target solve the room');

// Balance scales: a full but unequal arrangement is not solved; the equal one is.
{
	const fill=(s,ids)=>{for(let c=0;c<6;c++){s.rooms[4].grid[c]=ids[c];const item=s.items.find(i=>i.id===ids[c]);item.cell='4:'+c;item.owner=null;}};
	const s=fresh();s.unlocked=[0,1,2,3,4];
	fill(s,['weight0','weight1','weight2','gear0','gear1','weight3']); // 1+2+3 vs 1+2+1
	check(s);
	assert.equal(s.rooms[4].solved,false);assert.ok(!s.completed.includes(4));
	fill(s,['weight0','weight1','weight2','gear0','gear1','tile2']); // 1+2+3 vs 1+2+3
	check(s);
	assert.equal(s.rooms[4].solved,true);assert.ok(s.completed.includes(4));
}
console.log('PASS: unbalanced scales rejected, balanced scales solve');

// Tents: only the five solution slots accept a tent, and a wrong row count is not solved.
{
	const s=fresh();s.unlocked=[0,1,2,3];
	act(s,'a',{type:'pickup',item:'tent0'});
	assert.throws(()=>act(s,'a',{type:'place',board:3,cell:5,item:'tent0'}),/Wrong position/);
	assert.throws(()=>act(s,'a',{type:'place',board:3,cell:1,item:'tent0'}),/Wrong position/); // tree cell
	for(let k=0;k<5;k++){const slot=[0,9,12,15,24][k];const item=s.items.find(i=>i.id==='tent'+k);item.cell='3:'+slot;item.owner=null;s.rooms[3].grid[slot]='tent'+k;}
	check(s);assert.equal(s.rooms[3].solved,true);
	const bad=fresh();const g=bad.rooms[3].grid;
	for(const [slot,id] of [[0,'tent0'],[4,'tent1'],[9,'tent2'],[12,'tent3'],[15,'tent4']])g[slot]=id; // two tents in row 3
	check(bad);assert.equal(bad.rooms[3].solved,false);
}
console.log('PASS: tent slots restricted, tree cell rejected, solution solves, wrong row count rejected');

// Wave combat: a partial kill damages the wall without advancing the wave; a fallen wall ends the run.
{
	const s=fresh();rewardRoom(s,0);
	const pack=s.packages[0];pack.tiles=Array.from({length:pack.size*pack.size},(_,i)=>i+1);pack.recruited=true;
	act(s,'a',{type:'fightWave'}); // power 3+2=5 vs 6 zombies
	assert.equal(s.defense.zombies,1);assert.equal(s.defense.wall,98);assert.equal(s.defense.wave,1);
	assert.match(s.defense.log,/5 zombies stopped\. 1 remain; wall integrity 98%/);
	s.defense.wall=0;
	assert.throws(()=>act(s,'a',{type:'fightWave'}),/The perimeter has fallen/);
}
console.log('PASS: partial kill damages wall, fallen wall refuses to fight');

// Lights Out: every one of the 512 patterns has a hint — solveLights returns a move
// list that clears the board (the all-off board needs no moves).
{
	for(let mask=0;mask<512;mask++){
		const lights=Array.from({length:9},(_,c)=>!!(mask>>c&1));
		const moves=solveLights(lights);
		if(!lights.some(Boolean)){assert.deepEqual(moves,[]);continue;}
		assert.ok(moves.length>0,'every lit 3x3 pattern is solvable');
		for(const cell of moves)for(const n of [cell,cell-3,cell+3,cell%3?cell-1:-1,cell%3<2?cell+1:-1].filter(x=>x>=0&&x<9))lights[n]=!lights[n];
		assert.ok(lights.every(v=>!v),'applying the hint clears the board');
	}
}
console.log('PASS: all 512 lights-out patterns solvable, all-off needs no moves');
