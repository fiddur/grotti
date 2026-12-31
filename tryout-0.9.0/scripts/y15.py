exec(open('/tmp/try/t/y14.py').read().split('def rounds(where):')[0])
# narrow by holding the page to a phone's width
def narrow(w): d.set_window_size(500,900);js("document.body.style.width=arguments[0]+'px'",w);time.sleep(.5)
def ms(): 
    r=[]
    for w in (320,340,360,375,390,412): narrow(w);r.append(js(CHECK))
    return r
for where in ('home','store'):
    if where=='store': js("document.body.style.width=''");lab(rem=[l['id'] for l in labs]);time.sleep(1);shopb().click();time.sleep(1.2);js("for(const b of document.querySelectorAll('.shopping-hint button'))b.click()")
    a=ms();lab(add=[l['id'] for l in labs]);wait(lambda:js("return document.querySelectorAll('.label-emojis > span').length")>=38);time.sleep(.5);b=ms()
    for w,x,z in zip((320,340,360,375,390,412),a,b): ok(x['h']==z['h'] and not z['bad'],f'{where} {w}: same heights, nothing over, {z["below"]} below, {z["bad"][:4]}'+('' if x['h']==z['h'] else f'\n {x["h"]}\n {z["h"]}'))
    narrow(360);shot('n-'+where)
