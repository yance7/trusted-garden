"""Bake eight shelterbelt tree portraits with branching wood and sunlit leaf clusters.

The seed, crown dimensions and branching habits are authored in farm coordinates.
Only the finished atlas is needed in the browser. Requires NumPy and Pillow.
"""
from pathlib import Path
from math import cos, sin, pi, sqrt

import numpy as np
from PIL import Image, ImageDraw


# Crown radius, lowest bough, number of leaders, bark RGB, leaf RGB, habit.
TREES = [
    (.48,.29,3,(96,88,70),(80,103,63),'oak'),
    (.40,.32,2,(111,108,86),(100,122,67),'ash'),
    (.23,.18,1,(117,117,90),(101,123,74),'poplar'),
    (.47,.31,3,(105,102,82),(105,120,72),'willow'),
    (.38,.34,2,(161,151,125),(111,131,77),'birch'),
    (.43,.38,2,(100,86,66),(73,99,66),'pine'),
    (.30,.22,1,(102,99,77),(81,108,71),'alder'),
    (.44,.26,3,(103,87,64),(106,120,64),'orchard'),
]


def portrait(index, profile):
    radius, floor, leaders, bark, leaf, habit = profile
    rng = np.random.default_rng(36451 + index*4153)
    width, height = 640, 832
    events = []
    light = np.array([-.52,.78,.35]); bark = np.array(bark); leaf = np.array(leaf)
    def pixel(p): return (round(width*(.5+p[0]*.89)), round(height*(.978-p[1]*.93)))
    def tone(colour): return tuple(np.clip(colour, 0, 255).astype(int))
    def wood(a, b, thickness):
        events.append(((a[2]+b[2])*.5, 'wood', pixel(a), pixel(b), max(1,round(thickness*width)), tone(bark*rng.uniform(.78,1.08))))
    def leaves(center, spread):
        # A folded mass of small terminal twigs leaves openings between boughs.
        for _ in range(215):
            surface = rng.normal(size=3); surface /= np.linalg.norm(surface)
            offset = surface * rng.uniform(.54,1.)**(1/3)
            p = center + offset*spread
            normal = .65*surface + .35*np.array([p[0]/radius,(p[1]-.60)*2.4,p[2]/radius])
            normal /= max(.1,np.linalg.norm(normal)); lambert = max(0., normal@light)
            outer = min(1.,sqrt(p[0]**2+p[2]**2)/(radius*.90))
            ambient = .49 + .17*outer + .20*p[1]
            colour = leaf * (ambient + lambert*.52) + np.array([13,9,-4])*lambert
            colour += rng.normal(0,4) + np.array([-5.,0.,6.])*(1.-lambert)
            x,y=pixel(p); size = rng.uniform(1.5,4.2)*(1.23 if habit=='oak' else 1.)
            events.append((p[2], 'leaf', x, y, size, tone(colour)))
    for leader in range(leaders):
        turn = rng.uniform(0.,2*pi); lean = rng.uniform(.025,.10)
        ceiling = 1. if leader==0 else rng.uniform(.83,.96)
        def spine(t):
            return np.array([cos(turn)*lean*t**.87 + .01*sin(t*6+leader), t*ceiling, sin(turn)*lean*t])
        last = spine(0)
        for h in np.linspace(.1,.89,11):
            here = spine(h); wood(last,here,(.023 if leaders>1 else .033)*max(.04,(1.-h*.91))**.65); last=here
        count = 23 if leaders==1 else 14
        for j in range(count):
            t = .08 + .85*(j+rng.uniform(.1,.85))/count
            y = floor + t*(ceiling-floor)
            theta = j*2.399963+turn+rng.uniform(-.24,.24)
            dome = max(.03,sin(pi*(t*.91+.06)))**(.38 if habit in ('oak','pine') else .63)
            length = radius*dome*rng.uniform(.72,1.)*(.80 if leaders>1 else 1.)
            start = spine(max(.12,(y-rng.uniform(.12,.23))/ceiling))
            end = np.array([cos(theta)*length,y,sin(theta)*length]) + spine(y/ceiling)*[.74,0,.74]
            middle = start*.47+end*.53; middle[1]-=.025
            wood(start,middle,.014*(1.-t*.63)); wood(middle,end,.007*(1.-t*.67))
            for k in range(4):
                branch = theta + (k-1.5)*.65+rng.uniform(-.27,.27)
                tip = end.copy(); tip[0]+=cos(branch)*radius*rng.uniform(.08,.28);tip[2]+=sin(branch)*radius*rng.uniform(.08,.28)
                tip[1] += rng.uniform(-.032,.044) - (.047 if habit=='willow' else 0.)
                tip[1] = min(tip[1],.985)
                wood(middle*.32+end*.68,tip,.004)
                sx=radius*rng.uniform(.15,.24);sy=rng.uniform(.045,.076)
                if habit in ('willow','poplar'): sy*=1.35
                if habit=='pine': sy*=.66; sx*=1.18
                leaves(tip,np.array([sx,sy,sx*.91]))
    im=Image.new('RGBA',(width,height)); draw=ImageDraw.Draw(im)
    for _,kind,a,b,size,col in sorted(events,key=lambda e:e[0]):
        if kind=='wood': draw.line([a,b],fill=col,width=size)
        else: draw.ellipse([a-size*1.26,b-size*.78,a+size*1.26,b+size*.78],fill=col)
    return im.resize((320,416),Image.Resampling.LANCZOS)


if __name__=='__main__':
    atlas=Image.new('RGBA',(1280,832))
    for index,profile in enumerate(TREES): atlas.paste(portrait(index,profile),((index%4)*320,(index//4)*416))
    target=Path('public/field-guide/windbreak-canopies.webp');atlas.save(target,quality=86,method=6)
    print(target, target.stat().st_size)
