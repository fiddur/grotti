const act=(p,re)=>p.locator('.selected-things').locator('button,a').filter({hasText:re}).first();
const L=await mk(elin,'Båda',12);await elin.evaluate(l=>fetch(`/api/lists/${l}/shopping`,{method:'DELETE'}),L);
for(const p of [elin,olle]){await p.goto('/lists/'+L);await p.locator('.thing').nth(9).waitFor()};await sleep(1300);
const its=async()=>Object.fromEntries((await elin.evaluate(l=>fetch('/api/lists/'+l).then(r=>r.json()),L)).items.map(i=>[i.name,i]));
const lab=(await elin.evaluate(l=>fetch('/api/lists/'+l).then(r=>r.json()),L)).labels;log('labels in the list answer',JSON.stringify(lab?.map(l=>l.name)));
const nm=o=>(o.label_ids||[]).map(i=>lab.find(l=>l.id===i)?.emoji).join('');
const emo=async p=>p.locator('.thing').evaluateAll(r=>r.filter(x=>x.querySelector('.label-emojis>span')).map(x=>x.querySelector('strong').textContent+[...x.querySelectorAll('.label-emojis>span')].map(e=>e.textContent).join('')).join(' '));
// both choose on the same things at the same time, different labels
for(const n of ['sak 01','sak 02'])for(const p of [elin,olle])await boxOf(p,n);await sleep(600);
await Promise.all([act(elin,/Label/).click(),act(olle,/Märk/).click()]);await sleep(800);
await Promise.all([elin.locator('dialog [role=checkbox]').nth(0).click(),olle.locator('dialog [role=checkbox]').nth(1).click()]);await sleep(1200);
log('both at once:',await emo(elin),'|',await emo(olle));
// without connection both ways, then back
await olle.context().setOffline(true);for(const n of ['sak 01','sak 03'])await boxOf(olle,n);await sleep(600);await act(olle,/Märk/).click();await sleep(800);log('olle offline dialog',(await olle.locator('dialog [role=checkbox]').allInnerTexts()).join(' / ').replace(/\n/g,' '));await olle.locator('dialog [role=checkbox]').nth(0).click();await sleep(700);
await boxOf(olle,'sak 04');await sleep(600);await act(olle,/Ta bort/).click();await sleep(500);log('olle offline',await emo(olle),'message',(await olle.locator('.sent-now').innerText()).replace(/\n/g,'|'),'pantry in bar',await olle.locator('.selected-things').count());
await boxOf(elin,'sak 02');await sleep(600);await act(elin,/Label/).click();await sleep(700);await elin.locator('dialog [role=checkbox]').nth(0).click();await boxOf(elin,'sak 04');await sleep(600);await act(elin,/Label/).click();await sleep(700);await elin.locator('dialog [role=checkbox]').nth(1).click();await sleep(700);
await olle.context().setOffline(false);await sleep(9000);log('after:',await emo(elin),'|',await emo(olle));log('sak 04 olle removed, elin labelled:',await elin.locator('.thing',{hasText:'sak 04'}).count(),(await elin.locator('main h2').allInnerTexts()).join(),(await elin.locator('.thing',{hasText:'sak 04'}).allInnerTexts()).join().replace(/\n/g,'|'));await shot(elin,'j3-kept');
// somebody removes what is selected
await boxOf(olle,'sak 06');await boxOf(olle,'sak 07');await boxOf(elin,'sak 06');await sleep(600);await act(elin,/Remove/).click();await sleep(1200);log('olle bar',(await olle.locator('.selected-things').innerText()).replace(/\n/g,'|'),await olle.locator('.thing.selected strong').allInnerTexts());
await elin.locator('.sent-now .show-added').click();await sleep(900);log('after undo',(await olle.locator('.selected-things').innerText()).replace(/\n/g,'|'));
// dialog open while a label goes away and comes a new one
await act(olle,/Märk/).click();await sleep(600);
const hh=await elin.evaluate(H=>fetch('/api/households/'+H).then(r=>r.json()),H);
const put=ls=>elin.evaluate(([H,ls])=>fetch(`/api/households/${H}/labels`,{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({labels:ls})}).then(r=>r.status),[H,ls]);
log('put',await put([hh.labels[0],{id:crypto.randomUUID(),name:'Extrapris på nästan allting i hela butiken',emoji:null}]));await sleep(1200);log('dialog now',(await olle.locator('dialog [role=checkbox]').allInnerTexts()).join(' / ').replace(/\n/g,' '));await shot(olle,'j3-dlg');await olle.locator('dialog [role=checkbox]').nth(1).click();await sleep(900);log((await olle.locator('.thing:has(.label-tag)').allInnerTexts()).join(' ; ').replace(/\n/g,'|'));await shot(olle,'j3-tag');await shot(elin,'j3-tag-w');
log('back',await put(hh.labels),await sleep(1000),'all emojis:',await emo(elin));
