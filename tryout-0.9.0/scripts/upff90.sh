cd /tmp/try; tag(){ (cd old; sed -i '/GROTTI_TAG/d' .env; echo GROTTI_TAG=$1 >> .env; docker compose -f docker-compose.yml -f ica.yml up -d 2>&1 | tail -1); }
docker stop old >/dev/null; docker run --rm --entrypoint sh -u 0 -v old_data:/a -v old090:/b ghcr.io/fiddur/grotti:v060 -c 'rm -rf /a/* && cp -a /b/. /a/'; tag pr-75; sleep 4
python3 - <<'P'
exec(open('/tmp/try/upff80.sh').read().split("<<'E'\n",1)[1].split("\nE\n",1)[0].replace('Flikar 80','Flikar 90'))
P
export HN=old; . t/env.sh; export DISPLAY=:9; rm -f st-* ready-* done-*
(cd t; python3 u90.py ff x >../uff-old 2>&1)& (cd t; sleep 6; GALLIUM_DRIVER=softpipe python3 u90.py wk x >../uwk-old 2>&1)&
for i in $(seq 200); do [ -f ready-wk ] && [ -f ready-ff ] && break; sleep .4; done; docker stop old >/dev/null; touch st-1; for i in $(seq 150); do [ -f done-wk ] && [ -f done-ff ] && break; sleep .4; done; ls ready-* done-*; tag pr-78; touch st-2; wait
for w in ff wk; do cut -c1-330 u$w-old | grep -v "^  "; done; python3 g.py
