import assert from 'node:assert/strict';
import {initial,act,check,upgrade,puzzles} from '../src/lib/game.ts';
import {rewardRoom} from '../src/lib/defense.ts';

// A custom lineup builds exactly the requested rooms, in order.
const custom=initial([0,0,2]);
assert.deepEqual(custom.lineup,[0,0,2]);assert.equal(custom.rooms.length,3);
assert.equal(custom.rooms[0].kind,0);assert.equal(custom.rooms[1].kind,0);assert.equal(custom.rooms[2].kind,2);
assert.deepEqual(custom.unlocked,[0,1,2]);
// The default lineup is the standard eight.
assert.deepEqual(initial().lineup,[0,1,2,3,4,5,6,7]);assert.equal(initial().rooms.length,8);
// Duplicate instances are independent: editing one room never touches the other.
custom.rooms[0].grid[0]='pipe0';custom.rooms[0].rot[0]=3;
assert.equal(custom.rooms[1].grid[0],null);assert.equal(custom.rooms[1].rot[0],1);
// The piece pool is shared across the run, not duplicated per room.
assert.equal(custom.items.filter(i=>i.type==='pipe').length,9);
// The main room only holds pieces the lineup uses: two Waterworks + Lights Out
// need pipes and switches/batteries, nothing else.
const customTypes=new Set(custom.items.map(i=>i.type));
assert.deepEqual([...customTypes].sort(),['battery','pipe','switch']);
for(const absent of ['tile','tent','weight','mirror','gear','wire'])assert.ok(!customTypes.has(absent),'no '+absent+' in a run that has no room for it');
// The standard eight needs every piece type.
assert.deepEqual(new Set(initial().items.map(i=>i.type)).size,9);

// Duplicate rooms each award a package; the fighter name cycles past the eight
// types and the activated systems wrap around their eight slots.
const long=initial(Array.from({length:16},()=>0));long.players=[{id:1,token:'a',name:'A'}];
for(let board=0;board<16;board++)rewardRoom(long,board);
assert.equal(long.packages.length,16);
assert.equal(long.packages[8].name,long.packages[0].name);assert.equal(long.packages[15].name,long.packages[7].name);
assert.equal(long.systems.length,8);assert.deepEqual([...long.systems].sort((a,b)=>a-b),[0,1,2,3,4,5,6,7]);
assert.deepEqual(long.packages.map(p=>p.size),[3,4,5,6,7,8,8,8,8,8,8,8,8,8,8,8]);

// Completing a duplicated room closes just that slot and unlocks the next one.
const twins=initial([0,0]);twins.players=[{id:1,token:'a',name:'A'}];
for(let c=0;c<9;c++){twins.rooms[0].grid[c]='pipe'+c;twins.rooms[0].rot[c]=0;twins.items.find(i=>i.id==='pipe'+c).cell='0:'+c;}
act(twins,'a',{type:'testWater',board:0});
assert.ok(twins.completed.includes(0));assert.ok(twins.closed.includes(0));assert.equal(twins.rooms[0].solved,true);
assert.equal(twins.rooms[1].solved,false);assert.ok(!twins.closed.includes(1));
assert.equal(twins.packages.length,1);assert.deepEqual(twins.unlocked,[0,1]);

// A legacy flat save migrates to the default lineup and eight room instances.
const flat={players:[{id:1,token:'a',name:'A'}],items:initial().items,completed:[],pipes:Array(9).fill(null),rot:Array(9).fill(0),log:[],version:1};
upgrade(flat);assert.deepEqual(flat.lineup,[0,1,2,3,4,5,6,7]);assert.equal(flat.rooms.length,8);
assert.equal(flat.rooms[0].kind,0);assert.equal(flat.rooms[7].kind,7);assert.equal(flat.pipes,undefined);
console.log('PASS: custom and default lineups, independent duplicate instances, shared piece pool, reward and system cycling past eight, per-slot closure, flat save migration');
