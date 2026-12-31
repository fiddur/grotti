const act=(p,re)=>p.locator('.selected-things').locator('button,a').filter({hasText:re}).first();
const L=await mk(elin,'Hopp igen',40);await api(elin,'POST',`/api/lists/${L}/items/${(await api(elin,'GET','/api/lists/'+L)).b.items.find(i=>i.name==='sak 38').id}/tick`,{});
for(const [n,p] of [['wide',elin],['phone',olle]]){
 const y=()=>p.evaluate(()=>Math.round(scrollY));const foc=()=>p.evaluate(()=>document.activeElement.tagName);
 const ref=t=>p.evaluate(t=>{const e=[...document.querySelectorAll('.thing,main li')].find(r=>r.textContent.includes(t));return e?Math.round(e.getBoundingClientRect().top):null},t);
 const go=async(what,t,f)=>{const a=await y(),b=await ref(t);await f();await sleep(1000);const c=await y();log(c===0&&a>50?'JUMP':'ok',n,what,'scroll',a,'→',c,`${t} at`,b,'→',await ref(t),'focus',await foc())};
 await p.goto('/lists/'+L);await p.locator('.thing').nth(30).waitFor();await sleep(1500);
 const o=n==='wide'?0:5;const s=i=>'sak '+(i+o);
 await boxOf(p,s(20));await go('cross',s(22),()=>p.locator('.selected-things button').first().click());
 await boxOf(p,s(20));await go('label',s(22),async()=>{await act(p,/Label|Märk/).click();await sleep(700);await p.locator('dialog [role=checkbox]').first().click()});
 await boxOf(p,s(21));await go('Remove',s(22),()=>act(p,/Remove|Ta bort/).click());
 await go('Undo',s(22),()=>p.locator('.sent-now .show-added').click());
 await boxOf(p,'sak 38');await go('Put back','sak 39',()=>act(p,/Put back|Lägg tillbaka/).click());
 await api(elin,'POST',`/api/lists/${L}/items/${(await api(elin,'GET','/api/lists/'+L)).b.items.find(i=>i.name==='sak 38').id}/tick`,{});await sleep(5500);
 // the household's page
 const h=(await api(elin,'GET','/api/households/'+H)).b;
 await api(elin,'PUT',`/api/households/${H}/labels`,{labels:[...h.labels.filter(l=>!/^Tmp/.test(l.name)),{name:'Tmp märke',emoji:null}]});
 await api(elin,'PUT',`/api/households/${H}/sections`,{sections:[...h.sections.filter(l=>!/^Tmp/.test(l.name)).map(({id,name})=>({id,name})),{name:'Tmp avdelning'}]});
 await api(elin,'POST',`/api/households/${H}/places`,{name:'Tmp plats'});
 await p.goto('/household');await sleep(2500);
 for(const t of ['Tmp märke','Tmp avdelning','Tmp plats']){
  const b=p.locator('button.row',{hasText:t}).first();const c=await b.count()?b:p.getByRole('button',{name:t}).last();await c.evaluate(e=>e.scrollIntoView({block:'center'}));await sleep(900);
  await go(t+', closed',t,async()=>{await c.click();await sleep(700);await p.locator('dialog header button').click()});
  await go(t+', removed','zz',async()=>{await c.click();await sleep(800);await p.locator('dialog').getByRole('button',{name:/^(Remove|Ta bort)/}).first().click();await sleep(900);const d=p.locator('dialog[open]');if(await d.count())await d.getByRole('button',{name:/^(Remove|Ta bort)/}).first().click();await sleep(700)});
  log('  gone',await p.locator('main').getByText(t).count()===0);
 }
}
// a dialog that leads to another page still starts at its top
await elin.goto('/lists/'+L);await elin.locator('.thing').nth(30).waitFor();await sleep(1200);
await elin.locator('main').getByRole('button',{name:/Clear/}).last().evaluate(e=>e.scrollIntoView({block:'center'}));await sleep(900);
const y=()=>elin.evaluate(()=>Math.round(scrollY));let a=await y();await elin.locator('main').getByRole('button',{name:/Clear/}).last().click();await sleep(800);log('clear dialog',(await elin.locator('dialog').innerText()).replace(/\n+/g,'|').slice(0,160));await elin.locator('dialog').getByRole('button',{name:/Clear|Remove|Take/}).first().click();await sleep(1200);log('Clear: scroll',a,'→',await y(),'path',await elin.evaluate(()=>location.pathname.length));
