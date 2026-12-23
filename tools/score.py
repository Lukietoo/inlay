import numpy as np
import scipy.signal as signal
from scipy.io.wavfile import write
sr=48000
a=np.zeros((sr*30,2))
rng=np.random.default_rng(3251)
def time(d):return np.arange(round(sr*d))/sr
def put(at,s,pan=0):
    n=round(at*sr)
    x=s[:len(a)-n,None]
    a[n:n+len(x)]+=x*np.sqrt(np.array([1-pan,1+pan]))
def osc(midi):return (440*2**((midi-69)/12))*np.pi*2
def key(at,n,v=.2,p=0,d=2,soft=0):
    t=time(d)
    ph=osc(n)*t
    env=(1-np.exp(-t/(.005+soft*.04)))*np.exp(-t*(4.6-soft*1.9)/d)*np.clip((d-t)*9,0,1)
    tone=np.sin(ph+(.48-.4*soft)*np.sin(2*ph)*np.exp(-7*t))*.78+np.sin(ph*1.002)*.2
    tone+=np.sin(ph*2.001)*np.exp(-4*t)*.2+np.sin(ph*4.018)*np.exp(-9*t)*.08
    put(at,v*env*tone,p)
def bass(at,n,amp,d):
    t=time(d)
    ph=osc(n)*t
    env=(1-np.exp(-t*35))*np.exp(-t*1.38)*np.clip((d-t)*9,0,1)
    put(at,amp*env*(np.sin(ph)+.33*np.sin(ph*2)+.11*np.sin(ph*3)))
def noise(t,f1,f2):
    x=signal.sosfilt(signal.butter(3,[f1,f2],'bandpass',fs=sr,output='sos'),rng.standard_normal(len(t)))
    return x/np.std(x)
def hat(at,p,v,d):
    t=time(d)
    put(at,noise(t,6100,10400)*np.exp(-t*8/d)*(1-np.exp(-t*2100))*v,p)
def pulse(at,v):
    t=time(.34);put(at,np.sin(2*np.pi*(49*t+1.4*(1-np.exp(-47*t))))*v*np.exp(-16*t)*(1-np.exp(-500*t)))
def tap(at,f=1100,v=.17):
    t=time(.085);env=np.exp(-t*83)*(1-np.exp(-t*2700))
    put(at,v*(noise(t,800,3000)*.47+np.sin(f*6.283*t)*.83+np.sin(f*8.92*t)*.22)*env)
def shift(at,d,v,direction=1):
    t=time(d);n=noise(t,360,1950)*.78+noise(t,3600,6400)*.22
    e=np.sin(t*np.pi/d)**2
    for p in [-1,1]:put(at,v*e*n*(1+(t/d-.5)*p*direction*2),p)
# Twelve bars at 96 bpm. Voices stay close together as the bass changes.
g=(31,[50,57,59,66])
b=(35,[50,57,61,66])
em=(28,[50,55,59,66])
d=(38,[54,57,61,64])
aa=(33,[52,55,59,62])
cs=[g,b,em,d,g,b,em,aa,g,b,aa,d]
for i,(root,chord) in enumerate(cs):
    s=2.5*i
    bass(s,root,.26 if i else .19,2.38)
    for j,n in enumerate(chord):
        key(s+j*.026+.01,n,[.103,.084,.06,.049][j],[-.24,.25,-.3,.35][j],2.82,.5)
    if i in [1,2,3,5,6,7,8,9]:
        bass(s+1.875,root+12,.093,.53)
        for j in [0,1]:key(s+1.55+.03*j,chord[2-j],.056,.28-.65*j,1.25)
    if 2<=i<=9:
        for j in [0,4,7]:
            if j==7 and i%2==1:continue
            pulse(s+j*.3125,.14 if j==0 else .085)
        for j in [1,3,5,7]:
            hat(s+j*.3125+.022,(-1)**i*.29,.013 if j!=5 else .023,.28)
        for j in [2,6]:
            tap(s+j*.3125+.009,515,.045)
            hat(s+j*.3125+.017,.12,.026,.135)
melody=[(.3125,71),(.9375,69),(1.5625,66),(3.125,64),(3.45,66),(4.065,69),
 (5.015,71),(6.262,74),(6.888,71),(7.513,69),(8.45,66),(9.38,64),
 (10.015,62),(11.25,66),(11.57,69),(12.8,71),(13.43,69),(14.07,66),
 (15.004,64),(15.62,67),(16.25,71),(16.56,74),(17.815,76),(18.746,73),(19.36,69),
 (20,71),(20.95,69),(21.56,66),(22.8,62),(23.43,66),(24.10,69),
 (25.01,71),(25.94,69),(26.57,64),(27.52,66),(27.86,69),(28.14,74)]
for i,(s,n) in enumerate(melody):key(s,n,.082+.021*(i%3==0),.28*np.sin(i*1.5),1.73 if s<27 else 2.6)
for base in (0,14,22):
    shift(base+.93,1.47,.023)
    for j,n in enumerate([74,76,78,81]):key(base+1.38+j*.181,n,.025,-.65+j*.4,.69)
    for j in range(3):tap(base+4.67+j*.152,820+180*j,.085)
    shift(base+4.08,.71,.012)
for at in (7.49,13.63,21.63):shift(at,.64,.015,-1)
shift(9.04,2.05,.018,-1)
tap(9.02,720,.17)
tap(11.08,1180,.12)
key(11.17,76,.09,0,1.23)
# Stereo reflections with a soft, short tail.
dry=a.copy()
for i in range(2):
    t=time(1.44)
    impulse=rng.normal(0,.0026,len(t))*np.exp(-4.55*t)*np.clip((t-.027)*43,0,1)
    impulse=signal.sosfilt(signal.butter(2,[260,4800],'bandpass',fs=sr,output='sos'),impulse)
    a[:,i]+=signal.fftconvolve(dry[:,1-i],impulse)[:len(a)]
    for sec,level in [(.136+i*.018,.047),(.46875,.112),(.9375,.037)]:
        k=round(sr*sec);a[k:,i]+=dry[:-k,1-i]*level
# Dry mouse down and release, aligned with the animated tip in film.cjs.
for base in (0,14,22):
    click=base+4.9*.8
    tap(click,730,.24)
    tap(click+.097,1240,.145)
a=np.tanh(a*1.3)
a*=np.clip((30-time(30))/.99,0,1)[:,None]**1.65
a=a/abs(a).max()*.84
write('sound.wav',sr,np.rint(a*32767).astype(np.int16))
