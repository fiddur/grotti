S.mk=async(p,name,n,secs=true)=>p.evaluate(async([name,n,H,secs])=>{const j=(m,u,b)=>fetch(u,{method:m,headers:{'content-type':'application/json'},body:JSON.stringify(b)}).then(r=>r.json());const h=await(await fetch('/api/households/'+H)).json();const l=(await j('POST','/api/lists',{name,household_id:H})).list.id;await j('POST',`/api/lists/${l}/items`,{items:Array.from({length:n},(_,i)=>({name:'sak '+String(i).padStart(2,'0'),amount:i+1,unit:'kg',section_id:h.sections[i%4].id}))});return l},[name,n,H,secs]);
const L=await mk(elin,'Hopp',40);S.LJ=L;
S.boxOf=async(p,n)=>{const r=p.locator('.thing',{has:p.locator('strong',{hasText:new RegExp('^'+n+'$')})});await r.evaluate(e=>e.scrollIntoView({block:'center'}));await sleep(900);await r.locator('[role=checkbox]').first().click();await sleep(900)};
const act=(p,re)=>p.locator('.selected-things').locator('button,a').filter({hasText:re}).first();
for(const [n,p] of [['wide',elin],['phone dark',olle]]){await p.goto('/lists/'+L);await p.locator('.thing').nth(30).waitFor();await sleep(1500);
 const y=()=>p.evaluate(()=>Math.round(scrollY));const foc=()=>p.evaluate(()=>document.activeElement.tagName);
 const go=async(what,f)=>{const a=await y();await f();await sleep(900);log(n,what,'scroll',a,'→',await y(),'focus',await foc())};
 await boxOf(p,'sak 25');await go('cross',()=>p.locator('.selected-things button').first().click());
 await boxOf(p,'sak 26');await go('box again',()=>p.locator('.thing.selected [role=checkbox]').click());
 await boxOf(p,'sak 27');await go('Escape',()=>p.keyboard.press('Escape'));
 await boxOf(p,'sak 28');await go('Label dialog, chosen',async()=>{await act(p,/Label|Märk/).click();await sleep(700);await p.locator('dialog [role=checkbox]').first().click()});
 await boxOf(p,'sak 29');await go('Label dialog, closed by its cross',async()=>{await act(p,/Label|Märk/).click();await sleep(700);await p.locator('dialog button.round, dialog header button').first().click()});await p.keyboard.press('Escape');await sleep(500);
 await boxOf(p,'sak 30');await go('Remove',()=>act(p,/Remove|Ta bort/).click());await boxOf(p,'sak 32');await p.keyboard.press('Escape');await sleep(400);await go('Undo',()=>p.locator('.sent-now .show-added').click());
}
