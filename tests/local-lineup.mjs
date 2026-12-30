import assert from 'node:assert/strict';
const store=new Map();globalThis.localStorage={getItem:key=>store.get(key)??null,setItem:(key,value)=>store.set(key,value)};Object.defineProperty(globalThis,'navigator',{value:{locks:{request:async(_name,fn)=>fn()}},configurable:true});
const {requestRoom}=await import('../src/local-room.ts');
const post=async(a,body)=>{const r=await requestRoom('/api/room',{method:'POST',body:body??JSON.stringify(a)});return {status:r.status,...await r.json()};};

// A custom lineup builds the requested rooms and only the piece types those rooms use.
const custom=await post({type:'create',name:'A',lineup:[0,0,2]});
assert.equal(custom.status,200);
assert.deepEqual(custom.state.lineup,[0,0,2]);
assert.equal(custom.state.rooms.length,3);
assert.deepEqual(custom.state.rooms.map(r=>r.kind),[0,0,2]);
assert.deepEqual([...new Set(custom.state.items.map(i=>i.type))].sort(),['battery','pipe','switch']);

// Out-of-range kinds are dropped; a lineup that drops to empty falls back to the default eight.
const bad=await post({type:'create',name:'B',lineup:[99,-1,1.5]});
assert.deepEqual(bad.state.lineup,[0,1,2,3,4,5,6,7]);
const tooLong=await post({type:'create',name:'C',lineup:Array.from({length:17},(_,i)=>i%8)});
assert.deepEqual(tooLong.state.lineup,[0,1,2,3,4,5,6,7]);
assert.equal(tooLong.state.rooms.length,8);

// Names are truncated to twenty characters.
const longName=await post({type:'create',name:'x'.repeat(40)});
assert.equal(longName.state.players[0].name,'x'.repeat(20));

// Unknown room code: a specific 404 that says the room is not in this browser.
const missing=await requestRoom('/api/room?code=NOPE1234');
assert.equal(missing.status,404);
const missingBody=await missing.json();assert.match(missingBody.error,/Room not found in this browser/);

// A malformed body is a 400, not a crash.
const malformed=await post(null,'not json');
assert.equal(malformed.status,400);
console.log('PASS: local lineup validation, default fallback, oversize rejection, name truncation, unknown room 404, malformed body 400');
