import test from 'node:test'; import a from 'node:assert/strict'; import { createRequire } from 'node:module';
const E=createRequire(import.meta.url)('../extras.js'), now=Date.parse('2026-12-25T09:00:00');
test('goal and rhythm maths', () => {
const g=E.goalProgress([['2026-11-25',100],['2026-12-25',160]],{target:300,by:'2027-01-22'},now);
a.ok(Math.abs(g.pace-14)<.6,String(g.pace)); a.ok(g.need>33&&g.need<37); a.equal(E.goalProgress([],{target:3,by:'2027-01-01'},now),null);
const r=E.rhythm([{date:'2026-12-25',reach:10},{date:'2026-12-24',reach:20},{date:'2026-12-23',reach:999,url:'https://x/stories/1'},{date:'2026-12-10',reach:7}],now,12);
a.deepEqual(r.buckets.map(b=>[b.label,b.weeks,Math.round(b.avgReach)]),[['No posts',10,0],['1 post',1,7],['2 to 3 posts',1,30]]); });
test('words nobody used', () => {
const w=(id,p,x={})=>({id,platformPostId:p,isActive:true,createdAt:'2026-12-01T00:00:00Z',stats:{triggered:0},...x});
const posts=[{id:'old',createdTime:'2026-12-10T00:00:00Z'},{id:'new',createdTime:'2026-12-24T00:00:00Z'}];
a.deepEqual(E.unusedWords([w('1','old'),w('2','new'),w('3','gone'),w('4','old',{isActive:false}),w('5','old',{stats:{triggered:2}}),w('6',''),w('7','gone',{createdAt:undefined})],posts,now).map(x=>x.id),['1','3']); });
