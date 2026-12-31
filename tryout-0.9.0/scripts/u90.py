# an open 0.2.0 tab through an update. files /tmp/try/st-<n> say when to go on
exec(open('/tmp/try/t/x.py').read())
import os
def stage(n): 
    e=time.time()+150
    while not os.path.exists(f'/tmp/try/st-{n}') and time.time()<e: time.sleep(.2)
L=open('/tmp/try/ulist-'+HN+'').read().strip()
d.get(f'{B}/lists/{L}');wait(lambda:len(css('.thing'))>=20);time.sleep(1)
me=which
open(f'/tmp/try/ready-{me}','w').write('x'); stage(1)
ok(wait(lambda:'connection' in body().lower() or 'anslutning' in body().lower() or 'svarar inte' in body().lower() or 'not answer' in body().lower(),25),'says there is no connection')
def tick(n):
    b=next(x for x in css('[role=checkbox]') if (x.get_attribute('aria-label') or '').endswith(n)); js("arguments[0].scrollIntoView({block:'center'})",b); time.sleep(1.2); b.click(); time.sleep(.3)
tick('sak '+('3' if me=='ff' else '4'))
f=css('#app main input[type=text], #app main form input')[0]; f.click(); f.send_keys('2 kg '+me+' ny'); time.sleep(.3); f.send_keys(Keys.RETURN); time.sleep(.5)
it=json.load(open('/tmp/try/uitems-'+HN+''))[me]
js("history.pushState(null,'',arguments[0]);dispatchEvent(new PopStateEvent('popstate'))",f'/lists/{L}/{it}');time.sleep(.6)
if False:
    btn('Name and section','Namn och avdelning');time.sleep(.4)
    i=css('dialog input')[0]; i.click(); i.send_keys(Keys.CONTROL,'a'); i.send_keys(me+' omdöpt'); time.sleep(.2); btn('Save','Spara',inside='dialog'); time.sleep(.6)
else:
    i=css('form[data-saves] input')[0]; i.click(); i.send_keys(Keys.CONTROL,'a'); i.send_keys(me+' omdöpt'); time.sleep(.2); i.send_keys(Keys.RETURN); time.sleep(.6)
print(which,'waiting:',[l for l in body().split('\n') if 'waiting' in l or 'väntar' in l][:2]); shot(HN+'-u-off')
open(f'/tmp/try/done-{me}','w').write('x'); stage(2)
t=time.time(); r=wait(lambda:[x for x in api('/api/lists/'+L)['items'] if x['name']==me+' ny'],60); ok(bool(r),'sent after the update in %.1f s'%(time.time()-t))
time.sleep(5); print(which,'in the field:',js("return document.querySelector('footer')?.innerText||''")[:12]); js('document.activeElement.blur()'); time.sleep(12); foot=js("return document.querySelector('footer')?.innerText||''"); print(which,'page now:',foot.replace('\n',' | '), d.current_url.replace(B,''));shot(HN+'-u-on')
ok('0.9.0' in foot,'the page became 0.9.0 by itself')
print(which,js("return [...document.querySelectorAll('.notice,[role=status],[role=alert]')].map(e=>e.innerText.slice(0,120))"))
hh=api('/api/households/'+H);labs=hh.get('labels') or hh['household'].get('labels');print(which,'labels',[(l['name'],l.get('emoji')) for l in labs])
ok(len(labs)==2,'the household from 0.8.0 has two labels')
d.get(f'{B}/lists/{L}') if False else js("history.pushState(null,'',arguments[0]);dispatchEvent(new PopStateEvent('popstate'))",f'/lists/{L}');time.sleep(1.5)
print(which,'groups',[h.text for h in css('main h2,main h3') if h.is_displayed()][:8])
i=next(x for x in api('/api/lists/'+L)['items'] if x['name']==('sak 7' if me=='ff' else 'sak 8'))
api(f'/api/lists/{L}/items/{i["id"]}','PATCH',{'add_labels':[l['id'] for l in labs]})
r=wait(lambda:js("const r=[...document.querySelectorAll('.thing')].find(r=>r.querySelector('strong')?.textContent===arguments[0]);return r&&[...r.querySelectorAll('.label-emojis [role=img]')].map(e=>e.textContent+' '+e.getAttribute('aria-label')).join()",i['name']),8)
ok(bool(r),f'labels show in the page that was open during the update {r}')
b=next(x for x in css('[role=checkbox]') if (x.get_attribute('aria-label') or '').endswith('sak 9'));js("arguments[0].scrollIntoView({block:'center'})",b);time.sleep(1);b.click();time.sleep(.6)
ok(bool(css('.selected-things')) and not next(x for x in api('/api/lists/'+L)['items'] if x['name']=='sak 9')['ticks'],'the box now selects and does not tick');shot(HN+'-u-sel')
