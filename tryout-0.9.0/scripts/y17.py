exec(open('/tmp/try/t/y16.py').read().split('for w in (500,1280):')[0])
api(P+'/items','POST',{'items':[{'name':f'vara {i:02}','amount':i+1,'unit':'kg','section_id':secs[i%4]} for i in range(20,40)]})
y=lambda:round(js('return scrollY'));foc=lambda:js('return document.activeElement.tagName')
top=lambda n:js("const e=[...document.querySelectorAll('.thing,main li')].find(r=>r.textContent.includes(arguments[0]));return e?Math.round(e.getBoundingClientRect().top):null",n)
def go(what,ref,f):
    a,b=y(),top(ref);f();time.sleep(1);c=y();ok(a>50 and (c>50) and abs(a-c)<140,f'{w} {what}: scroll {a} to {c}, {ref} at {b} to {top(ref)}, focus {foc()}')
def vis(css_): return [e for e in css(css_) if e.is_displayed()]
def tick(n): api(f'{P}/items/{items()[n]["id"]}/tick','POST',{})
def label(): act('Märk','Label');time.sleep(.5);pe(css('dialog [role=checkbox]')[0])
def confirm():
    for _ in range(2):
        time.sleep(.9);b=[e for e in vis('dialog[open] button') if e.text.strip().startswith(('Ta bort','Remove'))]
        if b: pe(b[0])
tick('vara 38')
for w in (500,1280):
    k=0 if w==500 else 5
    d.set_window_size(w,900);d.get(B+'/lists/'+L);assert wait(lambda:len(css('.thing'))>=36,20);time.sleep(1.5);n=lambda i:f'vara {i+k}'
    box(n(20));time.sleep(.6);go('cross',n(22),lambda:pe(vis('.selected-things button')[0]))
    box(n(20));time.sleep(.6);go('label',n(22),label)
    box(n(21));time.sleep(.6);go('Remove',n(22),lambda:act('Ta bort','Remove'));go('Undo',n(22),lambda:pe(vis('.sent-now button')[0]))
    box('vara 38');time.sleep(.6);go('Put back','vara 39',lambda:act('Lägg tillbaka','Put back'));tick('vara 38')
    h=api('/api/households/'+H)
    api(f'/api/households/{H}/labels','PUT',{'labels':[*[l for l in h['labels'] if not l['name'].startswith('Tmp')],{'name':'Tmp märke '+which,'emoji':None}]})
    api(f'/api/households/{H}/sections','PUT',{'sections':[*[{'id':s['id'],'name':s['name']} for s in h['sections'] if not s['name'].startswith('Tmp')],{'name':'Tmp avdelning '+which}]})
    api(f'/api/households/{H}/places','POST',{'name':'Tmp plats '+which})
    d.get(B+'/household');time.sleep(3)
    for t in ('Tmp märke','Tmp avdelning','Tmp plats'):
        t+=' '+which
        find=lambda:[e for e in vis('main button') if e.text.strip().startswith(t)][0]
        e=find();js("arguments[0].scrollIntoView({block:'center'})",e);time.sleep(.9)
        go(t+' closed',t,lambda:(pe(find()),time.sleep(.5),pe(vis('dialog[open] header button')[0])))
        a=y();pe(find());confirm();time.sleep(1);c=y();ok(a>50 and abs(a-c)<140 and top(t) is None,f'{w} {t} removed: scroll {a} to {c}, focus {foc()}')
# deleting a list leads to another page, which starts at its top
d.set_window_size(500,900);d.get(B+'/lists/'+L);wait(lambda:len(css('.thing'))>=36,20);time.sleep(1);js('scrollTo(0,900)');time.sleep(.6)
m=[e for e in vis('button') if (e.get_attribute('aria-label') or '')  in ('Mer om listan','Meny','Mer','More','Menu') or 'meny' in (e.get_attribute('aria-label') or '').lower() or 'menu' in (e.get_attribute('aria-label') or '').lower() or 'more' in (e.get_attribute('aria-label') or '').lower()]
print(which,'menu',[e.get_attribute('aria-label') for e in vis('.list-head button')])
pe(vis('.list-head button')[-1]);time.sleep(.6)
b=[e for e in vis('button') if e.text.strip() in('Ta bort listan','Delete the list','Delete list')];print(which,'delete',[e.text for e in b])
if b:
    pe(b[0]);time.sleep(.8);b=[e for e in vis('dialog[open] button') if e.text.strip().startswith(('Ta bort','Delete'))];pe(b[0]);time.sleep(1.5);ok(y()==0 and L not in d.current_url,f'after deleting the list: {d.current_url} scroll {y()} focus {foc()}')
