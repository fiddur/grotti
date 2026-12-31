exec(open('/tmp/try/t/x.py').read())
import random
from selenium.webdriver.common.actions.pointer_input import PointerInput
from selenium.webdriver.common.actions.action_builder import ActionBuilder
hh=api('/api/households/'+H);labs=hh['labels'];secs=[s['id'] for s in hh['sections']]
L=api('/api/lists','POST',{'name':'Välj '+which,'household_id':H})['list']['id'];P=f'/api/lists/{L}'
api(P+'/items','POST',{'items':[{'name':f'vara {i:02}','amount':i+1,'unit':'kg','section_id':secs[i%4]} for i in range(20)]})
items=lambda:{i['name']:i for i in api(P)['items'] if not i.get('removed')}
kind=what if what in('touch','mouse') else 'mouse'
def press(x,y,hold=0):
    a=ActionBuilder(d,mouse=PointerInput(kind,'p'+str(random.random())));p=a.pointer_action;p.move_to_location(int(x),int(y));p.pointer_down()
    if hold:p.pause(hold)
    p.pointer_up();a.perform()
def pe(e,f=.5,scroll=False): 
    if scroll: js("arguments[0].scrollIntoView({block:'center'})",e);time.sleep(.9)
    r=js("const r=arguments[0].getBoundingClientRect();return [r.left,r.top,r.width,r.height]",e);press(r[0]+r[2]*f,r[1]+r[3]/2);time.sleep(.6)
T=lambda n:js("return [...document.querySelectorAll('.thing')].find(r=>r.querySelector('strong')?.textContent===arguments[0])",n)
def box(n): 
    e=T(n);js("arguments[0].scrollIntoView({block:'center'})",e);time.sleep(.9);pe(e.find_element(By.CSS_SELECTOR,'[role=checkbox]'))
sel=lambda:[e.text for e in css('.thing.selected strong')]
def act(*names):
    for b in css('.selected-things button,.selected-things a'):
        t=(b.text or '')+'|'+(b.get_attribute('aria-label') or '')
        if b.is_displayed() and any(n in t for n in names): pe(b);return True
    return False
for w in (500,1280):
    d.set_window_size(w,900);d.get(B+'/lists/'+L);assert wait(lambda:len(css('.thing'))>=18,20);time.sleep(1.2)
    box('vara 02');box('vara 05');ok(sel()==['vara 02','vara 05'],f'{w}: two boxes select {sel()}')
    b=js("const r=document.querySelector('.selected-things').getBoundingClientRect();return [r.left,r.top,r.right,r.bottom,innerWidth,innerHeight]");print(which,'bar',[round(x) for x in b],repr(css('.selected-things')[0].text));shot(f'v-sel-{w}')
    ok(not any(i['ticks'] for i in items().values()),'nothing is ticked')
    ok(act('Märk','Label'),'Label is there');time.sleep(.4);shot(f'v-dlg-{w}')
    c=[e for e in css('dialog [role=checkbox]')];ok([e.get_attribute('aria-checked') for e in c]==['false','false'],'none has it: '+str([e.text for e in c]))
    pe(c[0]);time.sleep(.8);ok(labs[0]['id'] in (items()['vara 02'].get('label_ids') or []) and labs[0]['id'] in (items()['vara 05'].get('label_ids') or []) and not css('dialog[open]') and sel()==[],'both got it, the dialog closed and nothing is selected')
    box('vara 02');box('vara 03');act('Märk','Label');time.sleep(.4);c=css('dialog [role=checkbox]');ok(c[0].get_attribute('aria-checked')=='mixed','one of two is mixed: '+c[0].text.replace('\n',' | '));shot(f'v-mix-{w}')
    ActionBuilder(d).key_action.send_keys(Keys.ESCAPE) if False else d.switch_to.active_element.send_keys(Keys.ESCAPE);time.sleep(.5);ok(not css('dialog[open]') and len(sel())==2,'Escape closes only the labels');
    f=js("return document.activeElement.tagName+' '+(document.activeElement.innerText||'')");print(which,'focus after the dialog:',f)
    d.switch_to.active_element.send_keys(Keys.ESCAPE);time.sleep(.5);ok(sel()==[] and not css('.selected-things'),'Escape again selects none')
    # to the pantry and back
    box('vara 06');y0=js('return scrollY');act('Skafferi','Pantry');ok(wait(lambda:'put-away' in d.current_url,5),'Pantry opens');time.sleep(.8);print(which,'to put',len(css('.to-put')));shot(f'v-put-{w}');d.back();time.sleep(1.3);ok(sel()==['vara 06'] and 'selected' not in d.current_url,f'still selected after back {sel()}');print(which,'scroll before/after back',y0,js('return scrollY'))
    # remove and undo
    box('vara 07');n=len(items());box('vara 15') if 0 else None;y0=js('return scrollY');ok(act('Ta bort','Remove'),'Remove');time.sleep(.6);print(which,'message',[e.text.replace('\n',' | ') for e in css('.sent-now')]);shot(f'v-rem-{w}');ok(len(items())==n-2,'two are removed at once')
    print(which,'scroll before/after remove',y0,js('return scrollY'));u=[b for b in css('.sent-now button') if b.is_displayed()][0];pe(u);time.sleep(.8);j=items();ok(len(j)==n and j['vara 07']['total'][0]['amount']==8,'Undo brings both back with the amount')
    # keyboard
    e=T('vara 09').find_element(By.CSS_SELECTOR,'[role=checkbox]');js('arguments[0].focus()',e);e.send_keys(Keys.SPACE);time.sleep(.5);ok(sel()==['vara 09'],'Space selects');y0=js('return scrollY');js("document.querySelector('.selected-things button').focus()");d.switch_to.active_element.send_keys(Keys.RETURN);time.sleep(.6);ok(sel()==[],'the cross by keyboard selects none');print(which,'scroll before/after the cross',y0,js('return scrollY'),'focus then:',js("return document.activeElement.tagName+' '+document.activeElement.className"))
    # row opens the thing
    e=T('vara 10');pe(e,.35,True);ok(wait(lambda:items()['vara 10']['id'] in d.current_url,4) is True,'the rest of the row opens it');shot(f'v-item-{w}');
    g=[b for b in css('.item-labels button') if b.is_displayed()];pe(g[1]);time.sleep(.6);ok((items()['vara 10'].get('label_ids') or [])==[labs[1]['id']],'a label on its own page');print(which,[(b.text,b.get_attribute('aria-pressed')) for b in g])
    pe([b for b in css('.item-labels button') if b.is_displayed()][1]);time.sleep(.6);ok(not items()['vara 10'].get('label_ids'),'and off again')
    # select, load again
    d.get(B+'/lists/'+L);wait(lambda:len(css('.thing'))>=18);time.sleep(1);box('vara 11');d.refresh();time.sleep(2);print(which,'after loading again selected',sel())
    for i in items().values():
        if i.get('label_ids'): api(f'{P}/items/{i["id"]}','PATCH',{'remove_labels':i['label_ids']})
