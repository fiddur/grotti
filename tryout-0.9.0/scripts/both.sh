. /tmp/try/t/env.sh; export DISPLAY=:9 HN=${HN:-old}; cd /tmp/try/t
python3 $1 ff ${2:-x} > /tmp/try/o-ff 2>&1; GALLIUM_DRIVER=softpipe python3 $1 wk ${2:-x} > /tmp/try/o-wk 2>&1; cut -c1-420 /tmp/try/o-ff /tmp/try/o-wk
