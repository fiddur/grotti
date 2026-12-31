const ts=process.getBuiltinModule('fs').readFileSync('/mnt/project-files/tryout-0.8.0/scripts/contrast.ts','utf8');
const js=process.getBuiltinModule('module').stripTypeScriptTypes(ts).replace(/import[^\n]*\n/,'').replace('export const weak','return ');
const src=ts.split("\n");
const body=process.getBuiltinModule('module').stripTypeScriptTypes(ts);
const inner=body.slice(body.indexOf('page.evaluate(')+14,body.lastIndexOf(')'));
S.weak=p=>p.evaluate('('+inner+')()');
const act=(p,re)=>p.locator('.selected-things').locator('button,a').filter({hasText:re}).first();
const L=await mk(elin,'Kontrast',10);
const h=(await api(elin,'GET','/api/households/'+H)).b;
await api(elin,'PUT',`/api/households/${H}/labels`,{labels:[...h.labels,{name:'Rea',emoji:null}]});
const labs=(await api(elin,'GET','/api/households/'+H)).b.labels;
const its=(await api(elin,'GET','/api/lists/'+L)).b.items;
for(const i of its.slice(0,4))await api(elin,'PATCH',`/api/lists/${L}/items/${i.id}`,{add_labels:labs.map(l=>l.id)});
await api(elin,'POST',`/api/lists/${L}/items/${its[1].id}/comments`,{text:'En lång kommentar om vad det egentligen gäller'});
await api(elin,'POST',`/api/lists/${L}/items/${its[2].id}/tick`,{});
for(const [n,p] of [['light wide',elin],['dark phone',olle]]) for(const flip of [false,true]){
 await p.emulateMedia({colorScheme:flip===(n==='light wide')?'dark':'light'});const w=n.split(' ')[1]+(flip?' other':'')+' '+(flip===(n==='light wide')?'dark':'light');
 const see=async what=>{await sleep(500);const r=await weak(p);log(w,what,r.length?'\n   '+r.join('\n   '):'ok');await shot(p,'cw-'+w.replace(/ /g,'')+'-'+what)};
 await p.goto('/lists/'+L);await p.locator('.thing').nth(8).waitFor();await sleep(1500);await see('home');
 await boxOf(p,its[0].name);await boxOf(p,its[1].name);await boxOf(p,its[2].name);await see('selected');
 await act(p,/Label|Märk/).click();await sleep(600);await see('dialog');await p.keyboard.press('Escape');await sleep(400);await p.keyboard.press('Escape');
 await boxOf(p,its[7].name);await sleep(700);await act(p,/Remove|Ta bort/).click();await see('removed');await p.locator('.sent-now .show-added').click();await sleep(700);
 await p.goto(`/lists/${L}/${its[0].id}`);await sleep(1500);await see('item');
 await p.goto('/household');await sleep(1500);await see('household');
 await p.getByRole('button',{name:/Add a label|Lägg till etikett/}).click();await see('add');await p.keyboard.press('Escape');
}
