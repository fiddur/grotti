import json,subprocess,time,os,glob
B='https://old.example.org';ck=json.load(open('/tmp/try/ck-old.json'))
def c(p,m='GET',data=None,w='elin'):
    a=['curl','-s','--noproxy','old.example.org','--cacert','/tmp/try/ca/ca.pem','-X',m,B+p,'-H','origin: '+B,'-H','cookie: grotti_session='+ck[w]]
    if data is not None:a+=['-H','content-type: application/json','-d',json.dumps(data)]
    return json.loads(subprocess.check_output(a) or '{}')
def tag(t): subprocess.run(f"cd /tmp/try/old; sed -i '/GROTTI_TAG/d' .env; echo GROTTI_TAG={t} >> .env; docker compose -f docker-compose.yml -f ica.yml up -d 2>&1 | tail -1",shell=True)
def sh(x): subprocess.run(x,shell=True)
def up(f,n=300):
    for _ in range(n*3):
        if os.path.exists('/tmp/try/'+f): return True
        time.sleep(.33)
    print('never',f)
for f in glob.glob('/tmp/try/st-*')+[x for v in V for n in('ready','done','updated','again','merged') for x in glob.glob(f'/tmp/try/{n}-{v}')] if 0 else glob.glob('/tmp/try/st-*'): os.remove(f)
V={'0.8.0':'a08','0.7.1':'a071','0.5.0':'a05','0.2.0':'a02'}
for v in V:
    for n in('ready','done','updated','again','merged'):
        try: os.remove(f'/tmp/try/{n}-{v}')
        except FileNotFoundError: pass
sh("docker stop old >/dev/null; docker run --rm --entrypoint sh -u 0 -v old_data:/a -v old090:/b ghcr.io/fiddur/grotti:v060 -c 'rm -rf /a/* && cp -a /b/. /a/'");tag('pr-75');time.sleep(4)
H=[h['id'] for h in c('/api/households')['households'] if h['name']=='Ekbacken'][0]
L=c('/api/lists','POST',{'name':'Telefoner','household_id':H})['list']['id']
c(f'/api/lists/{L}/items','POST',{'items':[{'name':f'{n} {v}','amount':1,'unit':'kg'} for v in V for n in('tick','name','amount','gone','lab a','lab b','lab c','lab d','lab e')]})
place=c('/api/households/'+H)['places'][0]['id']
for v,d in V.items():
    open(f'/tmp/try/pl-{v}','w').write(c('/api/me/phone-link','POST',{},'olle')['url'])
    subprocess.Popen(['sh','/tmp/try/through.sh',v,d],env={**os.environ,'AT':'http://172.17.0.1:3001','LIST':L,'HOME_ID':H,'PLACE':place,'PLACE2':place},start_new_session=True)
    up('ready-'+v,150)
sh('docker stop old >/dev/null');open('/tmp/try/st-1','w');[up('done-'+v) for v in V]
tag('pr-78');open('/tmp/try/st-2','w');[up('updated-'+v) for v in V]
labs=c('/api/households/'+H)['labels'];its={i['name']:i for i in c('/api/lists/'+L)['items']}
for n,i in its.items():
    if n.startswith('lab'): c(f'/api/lists/{L}/items/{i["id"]}','PATCH',{'add_labels':[l['id'] for l in labs]})
open('/tmp/try/st-3','w');[up('again-'+v) for v in V]
def show(): return sorted((i['name'],''.join(l['emoji'] for l in labs if l['id'] in (i.get('label_ids') or [])),i['total'][0]['amount'],bool(i['ticks']),(i['kept'] or {}) and 'kept') for i in c('/api/lists/'+L)['items'] if i['name'].startswith('lab'))
print(*show(),sep='\n')
open('/tmp/try/st-4','w');[up('merged-'+v) for v in V];print('after stage 4');print(*show(),sep='\n')
open('/tmp/try/st-5','w');time.sleep(12)
for v in V: print(open(f'/tmp/try/thr-{v}.out').read())
print(sorted((i['name'],i['total'][0]['amount'],bool(i['ticks'])) for i in c('/api/lists/'+L)['items'] if not i['name'].startswith('lab')))
for f in V: os.remove('/tmp/try/pl-'+f)
