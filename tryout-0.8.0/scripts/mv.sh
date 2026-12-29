export PATH=/opt/node24/bin:$PATH
unset HTTPS_PROXY HTTP_PROXY https_proxy http_proxy ALL_PROXY all_proxy
cd /home/user/try/r08
node tryouts/move8.ts $1 $2 > /tmp/w8/log-mv-$1-$LANGUAGE_.txt 2>&1
