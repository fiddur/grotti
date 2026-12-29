bash /tmp/look/sync72.sh; cd /tmp/atry/apps/android; export ANDROID_HOME=/opt/android
timeout ${2:-590} ./gradlew :app:testDevelopUnitTest --tests "$1" --console=plain > /tmp/try80a.log 2>&1; grep -a "^e: \|FAILED\|BUILD\|TRIED\|Exception" /tmp/try80a.log | cut -c1-330 | head -${3:-70}
