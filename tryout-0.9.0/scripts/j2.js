const act=(p,re)=>p.locator('.selected-things').locator('button,a').filter({hasText:re}).first();
const p=olle,n='phone dark';const y=()=>p.evaluate(()=>Math.round(scrollY));
const go=async(what,f)=>{const a=await y();await f();await sleep(900);log(n,what,'scroll',a,'→',await y())};
await p.goto('/lists/'+LJ);await p.locator('.thing').nth(30).waitFor();await sleep(1200);
await boxOf(p,'sak 31');await go('Remove',()=>act(p,/Ta bort/).click());await p.locator('.thing',{hasText:'sak 33'}).evaluate(e=>e.scrollIntoView({block:'center'}));await sleep(600);await go('Undo',()=>p.locator('.sent-now .show-added').click());
// two people, elin shops while olle selects and labels
await elin.goto('/lists/'+LJ);await elin.locator('.thing').nth(30).waitFor();await sleep(1000);
for(const b of await elin.locator('.shopping-hint button').all())await b.click();
await elin.getByRole('button',{name:'Shop',exact:true}).filter({visible:true}).first().click();await sleep(1500);
const tick=async(q,name)=>{const r=q.locator('.thing',{has:q.locator('strong',{hasText:new RegExp('^'+name+'$')})}).first();await r.evaluate(e=>e.scrollIntoView({block:'center'}));await sleep(900);const b=await r.locator('strong').boundingBox();await q.mouse.click(b.x+10,b.y+10)};
S.tickIt=tick;
await boxOf(p,'sak 20');await boxOf(p,'sak 21');await tick(elin,'sak 20');await sleep(1200);
const rowOf=(q,name)=>q.locator('.thing',{has:q.locator('strong',{hasText:new RegExp('^'+name+'$')})}).first();
log('olle sees sak 20:',await rowOf(p,'sak 20').getAttribute('class'),'selected',await p.locator('.thing.selected strong').allInnerTexts(),'bar',(await p.locator('.selected-things').innerText()).replace(/\n/g,'|'));
await shot(p,'j-ticked-soon');await sleep(4500);log('after 4 s:',await p.locator('main h2').allInnerTexts(),await rowOf(p,'sak 20').getAttribute('class'));await rowOf(p,'sak 20').evaluate(e=>e.scrollIntoView({block:'center'}));await sleep(500);await shot(p,'j-ticked-later');
await act(p,/Märk/).click();await sleep(700);await p.locator('dialog [role=checkbox]').first().click();await sleep(1000);
log('elin sees emojis on',await elin.locator('.thing:has(.label-emojis) strong').allInnerTexts());await shot(elin,'j-elin');
await boxOf(p,'sak 20');await sleep(700);await go('Put back',()=>act(p,/Lägg tillbaka|Put back/).click());log('elin: sak 20',await rowOf(elin,'sak 20').getAttribute('class'));
// olle removes what elin just is about to tick; undo
await boxOf(p,'sak 22');await sleep(700);await act(p,/Ta bort/).click();await sleep(700);log('elin: removed row',await rowOf(elin,'sak 22').count());await p.locator('.sent-now .show-added').click();await sleep(900);log('elin: back',await rowOf(elin,'sak 22').getAttribute('class'));
