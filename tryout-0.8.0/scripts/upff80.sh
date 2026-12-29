cd /tmp/try; tag(){ (cd old; sed -i '/GROTTI_TAG/d' .env; echo GROTTI_TAG=$1 >> .env; docker compose -f docker-compose.yml -f ica.yml up -d 2>&1 | tail -1); }
docker stop old >/dev/null; docker run --rm --entrypoint sh -u 0 -v old_data:/a -v old072:/b ghcr.io/fiddur/grotti:v060 -c 'rm -rf /a/* && cp -a /b/. /a/'; tag pr-70; sleep 4
python3 - <<'E'
import json,subprocess
B='https://old.example.org';ck=json.load(open('/tmp/try/ck-old.json'))
def c(p,m='GET',data=None,w='elin'):
    a=['curl','-s','--noproxy','old.example.org','--cacert','/tmp/try/ca/ca.pem','-X',m,B+p,'-H','origin: '+B,'-H','cookie: grotti_session='+ck[w]]
    if data is not None:a+=['-H','content-type: application/json','-d',json.dumps(data)]
    return json.loads(subprocess.check_output(a) or '{}')
H=[h['id'] for h in c('/api/households')['households'] if h['name']=='Ekbacken'][0]
L=c('/api/lists','POST',{'name':'Flikar 80','household_id':H})['list']['id'];c(f'/api/lists/{L}/items','POST',{'items':[{'name':f'sak {i}','amount':i+1,'unit':'kg'} for i in range(24)]})
it={i['name']:i['id'] for i in c('/api/lists/'+L)['items']};open('/tmp/try/ulist-old','w').write(L);json.dump({'ff':it['sak 10'],'wk':it['sak 11']},open('/tmp/try/uitems-old','w'))
for w in ('elin','olle'):
    for n in c('/api/notices',w=w).get('notices',[]): c('/api/notices/'+n['id'],'DELETE',w=w)
E
export HN=old; . t/env.sh; export DISPLAY=:9; rm -f st-* ready-* done-*
(cd t; python3 u80.py ff x >../uff-old 2>&1)& (cd t; GALLIUM_DRIVER=softpipe python3 u80.py wk x >../uwk-old 2>&1)&
for i in $(seq 200); do [ -f ready-wk ] && [ -f ready-ff ] && break; sleep .4; done; docker stop old >/dev/null; touch st-1; for i in $(seq 150); do [ -f done-wk ] && [ -f done-ff ] && break; sleep .4; done; ls ready-* done-*; tag pr-75; touch st-2; wait
for w in ff wk; do cut -c1-330 u$w-old | grep -v "^  "; done; python3 g.py
