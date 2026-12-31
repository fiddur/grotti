import sys,re,random
src=open('/tmp/try/t/x.py').read()
exec(src)
from selenium.webdriver.common.actions.pointer_input import PointerInput
from selenium.webdriver.common.actions.action_builder import ActionBuilder
hh=api('/api/households/'+H);labs=hh['labels'];secs=[s['id'] for s in hh['sections']]
L=api('/api/lists','POST',{'name':'Lång '+which,'household_id':H})['list']['id'];P=f'/api/lists/{L}'
N=['tvål','toalettpapper','2 paket röda linser i storpack','500 g ekologisk kycklingfilé','1 burk rostade röda paprikor i olja','12 paket glutenfritt knäckebröd med havssalt','3 flaskor kolsyrat vatten med citron och lime','Hushållspappersrullehållare','Superlångtsammansattordutanmellanslagsomintefårplats']+['Bönor i tomatsås, två sorter till middag'[:9+k*3].strip() for k in range(10)]
def split(n):
    m=re.match(r'(\d+) (paket|g|burk|flaskor)? ?(.*)',n)
    return n
api(P+'/items','POST',{'items':[{'name':n.split(' ',2)[2] if n[0].isdigit() else n,'section_id':secs[k%4],**({'amount':[2,500,1,12,3][k%5]*(k%3+1),'unit':['kg','g','l','pkt','st'][k%5] if False else ['kg','g','l'][k%3]} if k%3!=2 else {})} for k,n in enumerate(N)]})
items=lambda:api(P)['items']
it=lambda n:next(i for i in items() if i['name']==n)
def lab(add=None,rem=None,only=None):
    for i in items():
        if only is None or i['name'] in only: api(f'{P}/items/{i["id"]}','PATCH',{**({'add_labels':add} if add else {}),**({'remove_labels':rem} if rem else {})})
def go(w):
    d.set_window_size(w,900);time.sleep(.6)
def zoom(z):
    pass
CHECK="""const out=[];const hit=(a,b)=>a.left<b.right-.5&&b.left<a.right-.5&&a.top<b.bottom-.5&&b.top<a.bottom-.5;
for(const r of document.querySelectorAll('.thing')){const n=r.querySelector('strong')?.textContent.slice(0,20);const R=r.getBoundingClientRect();
 const range=e=>{const g=document.createRange();g.selectNodeContents(e);return [...g.getClientRects()].filter(q=>q.width>0&&q.height>0)};
 const vis=e=>e&&getComputedStyle(e).display!=='none'&&e.getClientRects().length>0;
 const em=[...r.querySelectorAll('.label-emojis > span')].filter(vis).map(e=>e.getBoundingClientRect());
 const others={name:range(r.querySelector('strong')),amount:[...r.querySelectorAll('.how-much,.in-section,.figure,.open-it,.next-time,.chip')].filter(vis).flatMap(range),sub:[...r.querySelectorAll('.words,.one-line,.sub .icon,.label-tag')].filter(vis).flatMap(e=>e.matches('.icon')?[e.getBoundingClientRect()]:[e.getBoundingClientRect()])};
 for(const e of em){if(e.width<8||e.height<8)out.push(n+' emoji '+e.width+'x'+e.height);if(e.bottom>R.bottom+.5||e.top<R.top-.5||e.right>R.right)out.push(n+' emoji outside');
  for(const [k,v] of Object.entries(others))for(const q of v)if(hit(e,q))out.push(n+' emoji over '+k)}
 for(const q of others.name)for(const a of others.amount)if(hit(q,a))out.push(n+' name over amount')}
return {bad:[...new Set(out)],over:document.documentElement.scrollWidth-innerWidth,w:innerWidth,h:[...document.querySelectorAll('.thing')].map(r=>Math.round(r.getBoundingClientRect().height)).join(),below:document.querySelectorAll('.emojis-below').length,emo:document.querySelectorAll('.label-emojis > span').length}"""
W=[340,360,390,430,500,620,700,1000,1100,1280]
if which=='ff': W=[450,500,620,700,1000,1100,1280]
def measure():
    r=[]
    for w in W: go(w);r.append(js(CHECK))
    return r
def shopb(): return next((b for b in css('button') if b.is_displayed() and b.text.strip() in('Handla','Shop','Klar','Done')),None)
d.get(B+'/lists/'+L);assert wait(lambda:len(css('.thing'))>=19,20);time.sleep(1)
js("for(const b of document.querySelectorAll('.shopping-hint button'))b.click()")
def rounds(where):
    a=measure()
    lab(add=[labs[0]['id']]);wait(lambda:js("return document.querySelectorAll('.label-emojis > span').length")>=19);one=measure()
    lab(add=[labs[1]['id']]);wait(lambda:js("return document.querySelectorAll('.label-emojis > span').length")>=38);two=measure()
    for k,x,y,z in zip(W,a,one,two):
        bad=[*y['bad'],*z['bad']]
        ok(x['h']==y['h']==z['h'] and not bad and z['over']<=0,f'{where} {k} (inner {z["w"]}): same heights, nothing over, below {y["below"]}/{z["below"]} {bad[:5]} over {z["over"]}'+('' if x['h']==z['h'] else f'\n   {x["h"]}\n   {y["h"]}\n   {z["h"]}'))
    for w in (W[0],700,1280): go(w);shot(f'l-{where}-{w}')
rounds('home');lab(rem=[l['id'] for l in labs]);time.sleep(1)
go(500);shopb().click();time.sleep(1.2);js("for(const b of document.querySelectorAll('.shopping-hint button'))b.click()")
rounds('store')
# tap over the emoji in the store
go(500)
kind='touch' if what=='touch' else 'mouse'
def press(x,y):
    a=ActionBuilder(d,mouse=PointerInput(kind,'p'+str(random.random())));p=a.pointer_action;p.move_to_location(int(x),int(y));p.pointer_down();p.pointer_up();a.perform()
for sel,t in(('.thing:not(.ticked) .emojis-below .label-emojis > span','an emoji below'),('.thing:not(.ticked) .emojis-below strong','the name with emojis below'),('.thing:not(.ticked) .grow:not(.emojis-below) .label-emojis > span','an emoji beside')):
    r=js("const e=document.querySelector(arguments[0]);if(!e)return null;e.scrollIntoView({block:'center'});const n=e.closest('.thing').querySelector('strong').textContent;const q=e.getBoundingClientRect();return [n,q.left+q.width/2,q.top+q.height/2]",sel)
    if not r: print(which,'no',t);continue
    time.sleep(.9);r=js("const e=document.querySelector(arguments[0]);const n=e.closest('.thing').querySelector('strong').textContent;const q=e.getClientRects()[0];return [n,q.left+q.width/2,q.top+q.height/2]",sel)
    press(r[1],r[2]);time.sleep(.8);ok(bool(it(r[0])['ticks']),f'a {kind} press on {t} ticks "{r[0]}"')
time.sleep(5);shopb().click();time.sleep(1);
for b in css('.cart-card button, dialog button'): 
    if b.is_displayed(): print(which,'card:',b.text)
shot('l-after')
