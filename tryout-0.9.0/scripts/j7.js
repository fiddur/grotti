const p=olle;const y=()=>p.evaluate(()=>Math.round(scrollY));
await p.setViewportSize({width:390,height:420});
const L=await mk(elin,'Bort',40);
const hd=async w=>log(w,'scroll',await y(),'h1',await p.locator('main h1').first().innerText(),'path',await p.evaluate(()=>location.pathname.replace(/[0-9a-f-]{36}/g,'…')),'focus',await p.evaluate(()=>document.activeElement.tagName));
// a thing in the pantry, removed from its own scrolled page
const t=(await api(elin,'POST',`/api/households/${H}/things`,{things:[{name:'Tmp vara i skafferiet'}]})).b;const id=(t.things||t)[0]?.id??t.things?.[0]?.thing?.id;
await p.goto('/pantry/things/'+id);await sleep(1800);await p.evaluate(()=>scrollTo(0,9999));await sleep(500);await hd('thing');
const b=p.locator('main button').filter({hasText:/Ta bort/}).last();log('buttons',(await p.locator('main button').allInnerTexts()).map(x=>x.trim()).filter(Boolean).slice(-6));
if(await b.count()){await b.click();await sleep(800);await hd('pressed');const d=p.locator('dialog[open]');if(await d.count()){await d.getByRole('button',{name:/^Ta bort/}).first().click();await sleep(1500);await hd('removed')}}
// a thing on the list, removed from its own page
await p.goto('/lists/'+L);await p.locator('.thing').nth(30).waitFor();await sleep(1300);const r=p.locator('.thing',{hasText:'sak 25'});await r.evaluate(e=>e.scrollIntoView({block:'center'}));await sleep(900);await hd('list');await r.locator('a.open-it').click();await sleep(1300);await p.evaluate(()=>scrollTo(0,9999));await sleep(300);await hd('item');
await p.getByRole('button',{name:/Ta bort/}).first().evaluate(e=>e.scrollIntoView());await sleep(700);await p.getByRole('button',{name:/Ta bort/}).first().click();await sleep(1400);const d=p.locator('dialog[open]');if(await d.count()){log('dialog',(await d.innerText()).slice(0,80));await d.getByRole('button',{name:/^Ta bort/}).first().click();await sleep(1400)}await hd('back on the list');
await p.setViewportSize({width:390,height:844});
