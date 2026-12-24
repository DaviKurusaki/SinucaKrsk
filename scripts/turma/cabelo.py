from lib import *; import cv2
from scipy.spatial import cKDTree
rot=lambda v,k,a: v*np.cos(a)+np.cross(k,v)*np.sin(a)+k*(v*k).sum(-1,keepdims=True)*(1-np.cos(a))
U=lambda v: v/(np.linalg.norm(v,axis=-1,keepdims=True)+1e-12)
class Cranio:
    """superfície da cabeça: distância com sinal e normal"""
    def __init__(s,p,t):
        fn=np.cross(p[t[:,1]]-p[t[:,0]],p[t[:,2]]-p[t[:,0]]); a=np.linalg.norm(fn,axis=1)/2; inv,tw=weld(p,t); vn=np.zeros((inv.max()+1,3)); [np.add.at(vn,tw[:,k],fn) for k in range(3)]; vn=U(vn)[inv]; r=np.random.default_rng(2); n=60000; f=r.choice(len(t),n,p=a/a.sum()); u=r.random((n,2)); m=u.sum(1)>1; u[m]=1-u[m]; b=np.stack([1-u.sum(1),u[:,0],u[:,1]],1)[...,None]; s.q=(p[t[f]]*b).sum(1); s.n=U((vn[t[f]]*b).sum(1)); s.k=cKDTree(s.q)
    def __call__(s,x):
        d,i=s.k.query(x,k=6); w=1/(d+1e-4)**2; w/=w.sum(1,keepdims=True); n=U((s.n[i]*w[...,None]).sum(1)); q=(s.q[i]*w[...,None]).sum(1); return ((x-q)*n).sum(1),n
def crescer(C,x0,d0,L,passos,forca,camada,rng,solto=None):
    """fios-guia: saem da raiz, seguem a direção pedida, caem com o peso e não entram na cabeça. camada: folga que cada um guarda"""
    n=len(x0); P=np.zeros((n,passos,3)); x=x0.copy(); d=U(d0); h=L/(passos-1)
    for k in range(passos):
        P[:,k]=x; t=k/(passos-1); d=U(d+forca(x,d,t)*h[:,None]/.01); y=x+d*h[:,None]; s,nn=C(y); alvo=camada*min(1,(k+1)/3.); f=np.maximum(0,alvo-s)
        if solto is not None: f=f-np.clip(s-alvo,0,.004)*solto(t,y)[:,None][:,0]
        y=y+nn*f[:,None]; d=U(y-x); x=x+d*h[:,None]
    return P
def quadro(P,C):
    T=U(np.gradient(P,axis=1)); s,n=C(P.reshape(-1,3)); n=n.reshape(P.shape); B=U(np.cross(T,n)); return T,B,U(np.cross(B,T)),n
def fitas(P,W,B,N,uv0,uv1,v0=0,v1=1,curva=.0):
    """cartão por mecha: três colunas, meio mais alto que as bordas"""
    n,m,_=P.shape; a=np.array([-1,0,1.]); X=P[:,:,None]+B[:,:,None]*(a[None,None,:,None]*W[...,None,None]/2)-N[:,:,None]*(np.abs(a)[None,None,:,None]*W[...,None,None]*curva); nn=U(N[:,:,None]+B[:,:,None]*a[None,None,:,None]*.75); u=uv0[:,None,None]+(uv1-uv0)[:,None,None]*(a+1)/2*np.ones((n,m,3)); v=(v0+(v1-v0)*np.linspace(0,1,m))[None,:,None]*np.ones((n,m,3)); ix=np.arange(n*m*3).reshape(n,m,3); q=[]
    for c in (0,1): a_,b_,c_,d_=ix[:,:-1,c],ix[:,:-1,c+1],ix[:,1:,c+1],ix[:,1:,c]; q.append(np.stack([a_,d_,b_,b_,d_,c_],-1))
    return X.reshape(-1,3),nn.reshape(-1,3),np.stack([u,v],-1).reshape(-1,2),np.stack(q,2).reshape(-1,3)
def molas(P,R,passo,rng,larg=.95,porvolta=7,maxv=110):
    """cachinho: fita enrolada em volta do fio-guia"""
    Xs=[];Ns=[];Us=[];Is=[];Ax=[];o=0
    for g,r,ps in zip(P,R,passo):
        s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(g,axis=0),axis=1))]; L=s[-1]; m=min(maxv,int(L/ps*porvolta)+1); t=np.linspace(0,L,m); c=np.stack([np.interp(t,s,g[:,k]) for k in range(3)],1); T=U(np.gradient(c,axis=0)); n=np.zeros_like(c); v=U(np.cross(T[0],rng.normal(size=3))[None])[0]
        for k in range(m): v=v-T[k]*(v@T[k]); v/=np.linalg.norm(v); n[k]=v
        b=np.cross(T,n); f=rng.random()*7+np.arange(m)*2*np.pi/porvolta*(1 if rng.random()<.5 else -1)+.5*np.sin(np.arange(m)*.21+rng.random()*7); rr=r*np.clip(np.minimum((t+.004)/.012,1),0,1)*np.clip((L-t)/.012+.45,0,1)*(1+.10*np.sin(np.arange(m)*.37+rng.random()*7)); rad=n*np.cos(f)[:,None]+b*np.sin(f)[:,None]; x=c+rad*rr[:,None]; hw=ps*larg/2*np.clip((L-t)/.01+.35,0,1); a=x-T*hw[:,None]-rad*(.12*r); d=x+T*hw[:,None]-rad*(.12*r); X=np.stack([a,d],1).reshape(-1,3); N=np.stack([U(rad-T*.55),U(rad+T*.55)],1).reshape(-1,3); vv=t/.030; u0=rng.integers(4)/4; Us.append(np.stack([np.stack([np.full(m,u0+.01),vv],1),np.stack([np.full(m,u0+.24),vv],1)],1).reshape(-1,2)); i=np.arange(m-1)*2+o; Is.append(np.stack([i,i+1,i+2,i+1,i+3,i+2],1).reshape(-1,3)); Xs.append(X); Ns.append(N); Ax.append(np.repeat(t/L,2)); o+=2*m
    return np.vstack(Xs),np.vstack(Ns),np.vstack(Us),np.vstack(Is),np.concatenate(Ax)
def textura_mechas(cor,claro,seed=0,W=1024,H=1024,cols=8,fios=150):
    """folha de mechas: cada coluna é uma mecha de fios finos que afina na ponta"""
    r=np.random.default_rng(seed); S=2; A=np.zeros((H*S,W*S),np.uint8); V=np.full((H*S,W*S),110,np.uint8); cw=W*S/cols
    for c in range(cols):
        cx=(c+.5)*cw; dens=[1,1,.85,.85,.7,.6,.4,.25][c]; k=r.random(3)*7
        for f in np.argsort(r.random(int(fios*dens))):
            e=r.normal()*.42; e=np.clip(e,-1.15,1.15); y=np.linspace(0,1,60); fim=np.clip(1-abs(e)*.22-r.random()**2*.30,.4,1.); y=y*fim; larg=.40*cw*np.interp(y,[0,.15,.55,1],[.80,1,.86,.16+.25*r.random()]); x=cx+e*larg/1.0*.95+cw*.045*np.sin(y*6+k[0]+e*1.4)+cw*.02*r.normal()*np.sin(y*11+r.random()*6); x=np.clip(x,cx-cw*.48,cx+cw*.48); g=int(np.clip(r.normal(128,46),30,250)); pts=np.stack([x,y*H*S],1); 
            for a in range(59):
                w=max(1,int(round(3.0*S/2*(1-(a/59)**3*.75)*(1 if fios>60 else .8)))); p,q=(tuple(np.round(pts[a]*8).astype(int)),tuple(np.round(pts[a+1]*8).astype(int))); cv2.line(A,p,q,255,w,cv2.LINE_AA,3); cv2.line(V,p,q,int(np.clip(g*(.55+.55*min(1,a/18.)),0,255)),w,cv2.LINE_AA,3)
    A=(A*np.clip((np.arange(H*S)[:,None]+r.random((1,W*S))*0)/(H*S*.035),0,1)).astype(np.uint8)
    A=cv2.resize(A,(W,H),interpolation=cv2.INTER_AREA); V=cv2.resize(V,(W,H),interpolation=cv2.INTER_AREA).astype(np.float32)/255; cor,claro=np.array(cor)/255.,np.array(claro)/255.; t=np.clip((V-.12)/.75,0,1)[...,None]; C=cor*(.45+.8*t)*(1-t*t*.55)+claro*t*t*.55; return np.dstack([np.clip(C,0,1),A/255.])[::-1].copy()   # v=0 na raiz
def textura_molas(cor,claro,seed=0,W=256,H=256):
    r=np.random.default_rng(seed); im=np.zeros((H,W,4),np.float32); n=W//4
    for c in range(4):
        x=np.arange(n)/n; g=np.zeros((H,n))
        for k in range(26): x0=r.random(); w=.02+.03*r.random(); ph=r.random()*7; dy=(.03*np.sin(np.arange(H)/H*2*np.pi*r.integers(1,3)+ph))[:,None]; g+=np.exp(-((x[None]-x0-dy)/w)**2)*(r.random()*.9+.1)
        g=np.clip(g/g.max()*1.3,0,1); al=np.clip(1.25-np.abs(x[None]-.5)*2*(1.05+.25*g.mean()),0,1)*2.6; C=np.array(cor)/255.*(.5+.8*g[...,None])*(1-g[...,None]**2*.5)+np.array(claro)/255.*g[...,None]**2*.5; im[:,c*n:(c+1)*n]=np.dstack([np.clip(C,0,1),np.clip(al+.25*g,0,1)])
    return im
def oclusao(X,N,C,esp,centro=np.array([0,1.67,-.005])):
    """quanto de cabelo existe por fora de cada ponto: dentro da massa é escuro"""
    k=cKDTree(X[::3]); s,n=C(X); out=np.zeros(len(X)); 
    for d in (.007,.015,.025): out+=np.array(k.query_ball_point(X+n*d,.0075,return_length=True,workers=2),float)
    q=out/np.percentile(out,85); a=np.exp(-1.35*q)*.95+.05; return np.clip(a*(.72+.28*np.clip((N*n).sum(1)+.35,0,1)),.05,1),n
