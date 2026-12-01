"""Generate original Pole artwork, no third-party assets or image dependencies."""
import struct,zlib,os,glob

def png(path,size,background=(197,239,123),ink=(23,36,20),splash=False):
    if isinstance(size,int):w=h=size
    else:w,h=size
    center=(w/2,h/2);symbol=min(w,h)*(.2 if splash else .62)
    raw=bytearray()
    for y in range(h):
        raw.append(0)
        for x in range(w):
            color=background
            for i,height in enumerate([.65,.88,.6,.88,.65]):
                cx=center[0]+(i-2)*symbol*.215;cy=center[1];r=symbol*.045
                half=symbol*height/2-r
                dx=abs(x-cx);dy=max(0,abs(y-cy)-half)
                if dx*dx+dy*dy<=r*r:color=ink;break
            raw.extend(color)
    def chunk(tag,data):return struct.pack('>I',len(data))+tag+data+struct.pack('>I',zlib.crc32(tag+data)&0xffffffff)
    data=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',w,h,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(raw,9))+chunk(b'IEND',b'')
    os.makedirs(os.path.dirname(path),exist_ok=True);open(path,'wb').write(data)
png('public/icon.png',512)
png('ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png',1024)
for folder,size in [('mdpi',48),('hdpi',72),('xhdpi',96),('xxhdpi',144),('xxxhdpi',192)]:
 for name in ['ic_launcher','ic_launcher_round','ic_launcher_foreground']:png(f'android/app/src/main/res/mipmap-{folder}/{name}.png',size)
for path in glob.glob('android/app/src/main/res/drawable*/splash.png'):
 png(path,(480,480),(16,18,16),(197,239,123),True)
for path in glob.glob('ios/App/App/Assets.xcassets/Splash.imageset/*.png'):
 png(path,(512,512),(16,18,16),(197,239,123),True)
