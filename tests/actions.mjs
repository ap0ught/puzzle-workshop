import assert from 'node:assert/strict';
import {initial,act} from '../src/lib/game.ts';
const fresh=()=>{const s=initial();s.players=[{id:1,token:'a',name:'A'}];return s;};

// remove: returns the piece to the pocket, or to the tray with tray:true.
const s=fresh();
act(s,'a',{type:'pickup',item:'pipe0'});
act(s,'a',{type:'place',board:0,cell:0,item:'pipe0'});
act(s,'a',{type:'remove',board:0,cell:0});
let it=s.items.find(i=>i.id==='pipe0');
assert.equal(it.owner,1);assert.equal(it.cell,null);assert.equal(s.rooms[0].grid[0],null);
act(s,'a',{type:'place',board:0,cell:1,item:'pipe0'});
act(s,'a',{type:'remove',board:0,cell:1,tray:true});
assert.equal(it.owner,'tray:0');
assert.throws(()=>act(s,'a',{type:'remove',board:0,cell:2}),/That frame is empty/);
// A tray-origin board piece can be removed to the tray even with a full pocket.
for(const id of ['tile0','tile1','tile2','tile3','tile4'])s.items.find(i=>i.id===id).owner='tray:1';
act(s,'a',{type:'load',board:1});
for(const id of ['tile5','tile6','tile7','pipe1','pipe2'])act(s,'a',{type:'pickup',item:id});
assert.throws(()=>act(s,'a',{type:'remove',board:1,cell:s.rooms[1].grid.indexOf('tile0')}),/Inventory full/);
const c0=s.rooms[1].grid.indexOf('tile0');
act(s,'a',{type:'remove',board:1,cell:c0,tray:true});
assert.equal(s.items.find(i=>i.id==='tile0').owner,'tray:1');
console.log('PASS: remove to pocket, remove to tray, empty frame rejected, pocket cap blocks pocket removal but not tray removal');

// carry: tray -> pocket, cap of five, only tray items.
const t=fresh();
act(t,'a',{type:'pickup',item:'tile0'});act(t,'a',{type:'deliver',board:1,item:'tile0'});
act(t,'a',{type:'carry',board:1,item:'tile0'});
assert.equal(t.items.find(i=>i.id==='tile0').owner,1);
assert.throws(()=>act(t,'a',{type:'carry',board:1,item:'tile1'}),/Select an item from the tray/);
for(const id of ['tile1','tile2','tile3','tile4','tile5']){act(t,'a',{type:'pickup',item:id});act(t,'a',{type:'deliver',board:1,item:id});}
for(const id of ['tile1','tile2','tile3','tile4'])act(t,'a',{type:'carry',board:1,item:id});
assert.throws(()=>act(t,'a',{type:'carry',board:1,item:'tile5'}),/Inventory full/);
console.log('PASS: carry from tray, non-tray item rejected, five-item pocket cap');

// stash: compatible pocket pieces go to the tray, incompatible stay carried.
const g=fresh();
act(g,'a',{type:'pickup',item:'pipe0'});act(g,'a',{type:'pickup',item:'tile0'});
act(g,'a',{type:'stash',board:0});
assert.equal(g.items.find(i=>i.id==='pipe0').owner,'tray:0');
assert.equal(g.items.find(i=>i.id==='tile0').owner,1);
console.log('PASS: stash moves only compatible pocket pieces to the tray');

// slider: 'use' slides only the tile adjacent to the gap, counts the move,
// and keeps the item cells in sync with the grid.
const m=fresh();
const r=m.rooms[1];r.assembled=true;r.grid=['tile1','tile0','tile2','tile3','tile4','tile5','tile6','tile7',null];
for(let k=0;k<8;k++){const item=m.items.find(x=>x.id==='tile'+k);item.cell='1:'+r.grid.indexOf('tile'+k);item.owner=null;}
act(m,'a',{type:'use',board:1,cell:7});
assert.equal(r.grid[8],'tile7');assert.equal(r.grid[7],null);assert.equal(r.sliderMoves,1);
assert.equal(m.items.find(x=>x.id==='tile7').cell,'1:8');
act(m,'a',{type:'use',board:1,cell:0});
assert.equal(r.sliderMoves,1,'non-adjacent tap is a no-op');assert.equal(r.grid[0],'tile1');
console.log('PASS: slider adjacent slide, move counter, item cell resync, non-adjacent no-op');

// assist: the 5-second cooldown applies per player and per board.
const cd=fresh();
act(cd,'a',{type:'pickup',item:'tile0'});act(cd,'a',{type:'deliver',board:1,item:'tile0'});
cd.players[0].assistAt={1:Date.now()-1000};
assert.throws(()=>act(cd,'a',{type:'assist',board:1}),/cooling down/);
console.log('PASS: place & lock cooldown');

// move: positions are clamped to the playfield.
const mv=fresh();
act(mv,'a',{type:'move',x:500,y:-100});
assert.equal(mv.players[0].x,95);assert.equal(mv.players[0].y,25);
console.log('PASS: move clamped to the playfield');
