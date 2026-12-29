exec(open('/tmp/try/t/y9.py').read().split("shot('sh0')")[0])
shopb().click();time.sleep(1.2)
js("for(const b of document.querySelectorAll('.shopping-hint button'))b.click()");time.sleep(.6)
js("scrollTo(0,500)");time.sleep(.8)
S=lambda:js("return Object.fromEntries([...document.querySelectorAll('.thing')].map(r=>[r.querySelector('strong').textContent,Math.round(r.getBoundingClientRect().top)]))")
a=S();o(P+'/items',data={'items':[{'name':'inlagd','section_id':secs[0]}]})
ok(wait(lambda:css('.sent-now'),6),'the message comes');b=S();vis=[k for k,v in a.items() if 60<v<800];ok(all(a[k]==b.get(k) for k in vis),f'{len(vis)} rows in view stay')
print(which,css('.sent-now')[0].text.replace('\n',' | '));shot('nw1')
heads=js("return [...document.querySelectorAll('.part-of-store')].map(h=>[h.innerText.replace('\\n',' '),Math.round(h.getBoundingClientRect().top)])");ok(any(-1<=h[1]<=1 for h in heads),f'a heading stays at the top {heads}')
time.sleep(.6);r=js("const r=document.querySelector('.show-added').getBoundingClientRect();return [r.left,r.top,r.width,r.height]");press(r[0]+r[2]/2,r[1]+r[3]/2);
seen=[]
for i in range(8): time.sleep(.15);seen.append(js("const e=T('inlagd');return [Math.round(e.getBoundingClientRect().top),getComputedStyle(e).backgroundColor,scrollY|0]"))
print(which,'after Show',seen);ok(0<seen[-1][0]<800 and not css('.sent-now'),'Show brings it into view and the message goes')
time.sleep(2);x=next(k for k,v in S().items() if 120<v<600);r=rect(x);press(r[0]+r[2]*.45,r[1]+r[3]/2);time.sleep(.3)
line=[]
for i in range(9): line.append(js("const e=document.querySelector('.thing.leaving');if(!e)return null;const s=getComputedStyle(e,'::after');return [Number(new DOMMatrix(s.transform).a.toFixed(2)),s.backgroundColor,s.height]"));time.sleep(.5)
print(which,'line',line)
