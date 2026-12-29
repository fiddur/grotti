#!/bin/bash
export PATH=/opt/node24/bin:$PATH
unset HTTPS_PROXY HTTP_PROXY https_proxy http_proxy ALL_PROXY all_proxy
cd /home/user/try/r08
node tryouts/tour.ts $1 $2 > /tmp/w8/log-$1-$2.txt 2>&1
