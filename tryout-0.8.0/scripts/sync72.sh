. /dev/null; T=/tmp/atry/apps/android/app/src/test/kotlin/io/github/fiddur/grotti; mkdir -p $T
bash /tmp/look/sync.sh; rm -f $T/SwipeTry.kt; cp /tmp/look/Walk72.kt $T/; ls /tmp/look/More72.kt >/dev/null 2>&1 && cp /tmp/look/More72.kt $T/
M=/tmp/atry/apps/android/app/src/main/kotlin/io/github/fiddur/grotti/ui
echo 'package io.github.fiddur.grotti.ui
object Held { var navigation: androidx.navigation.NavHostController? = null }' > $M/Held.kt
python3 - <<'P'
p='/tmp/atry/apps/android/app/src/main/kotlin/io/github/fiddur/grotti/ui/Sliding.kt';s=open(p).read();a="    val slides = remember(navigation) {";assert a in s
if 'Held.navigation' not in s: s=s.replace(a,"    Held.navigation = navigation\n"+a,1)
open(p,'w').write(s)
P
rm -f $T/More72.kt; cp /tmp/look/Look80.kt /tmp/look/Mark80.kt /tmp/look/Mark81.kt $T/
