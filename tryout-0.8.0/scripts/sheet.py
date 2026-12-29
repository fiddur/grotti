import sys
from PIL import Image
out,look,*names=sys.argv[1:]
ims=[Image.open(f'/tmp/w8/shots/{look}/{n}.{t}.png').convert('RGB') for n in names for t in ('light','dark')]
if look=='wide':
    w=ims[0].width; s=Image.new('RGB',(w*2+8,sum(max(ims[i].height,ims[i+1].height)+8 for i in range(0,len(ims),2))),(255,0,255)); y=0
    for i in range(0,len(ims),2):
        s.paste(ims[i],(0,y)); s.paste(ims[i+1],(w+8,y)); y+=max(ims[i].height,ims[i+1].height)+8
    s=s.resize((int(s.width*.72),int(s.height*.72)))
else:
    s=Image.new('RGB',(sum(i.width+8 for i in ims),max(i.height for i in ims)),(255,0,255)); x=0
    for i in ims: s.paste(i,(x,0)); x+=i.width+8
s.save(out)
