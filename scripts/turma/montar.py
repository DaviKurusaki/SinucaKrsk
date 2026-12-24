"""junta cabeça, corpo, cabelo e metal num arquivo que o jogo lê"""
from comp import *; from cabelo import *; from nk import loop; import pickle,gzip,struct,sys,os
DIST=os.path.join(WEB,'dist/modelos/pessoas/')
def raw(i):
    b=gzip.decompress(open(f'{PUB}{i}.bin','rb').read()); n=struct.unpack('<I',b[:4])[0]; return json.loads(b[4:4+n])
def grava(idx,meta,parts,texs):
    blob=bytearray(); out=[]
    def push(a): blob.extend(b'\0'*(-len(blob)%4)); o=len(blob); blob.extend(a.tobytes()); return o
    for k,q in parts:
        d={'k':k,'nv':len(q['p']),'ni':q['i'].size,'p':push(np.round(q['p']*16000).astype('<i2')),'n':push(np.round(q['n']*127).clip(-127,127).astype('i1')),'u':push(np.round(np.clip(q['u'],-1.6,1.6)*20000).astype('<i2')),'j':push(q['j'].astype('u1')),'w':push(np.round(q['w']*255).astype('u1')),'a':push(np.round(q['a']*255).astype('u1')),'i':push(q['i'].astype('<u2')),'m':{}}
        assert len(q['p'])<65536,(k,len(q['p']))
        for m,(a,b) in q.get('m',{}).items(): d['m'][m]=[len(a),push(np.asarray(a).astype('<u2')),push(np.round(b*30000).astype('<i2'))]
        if k=='fio' and q.get('few'): d['few']=int(q['i'].size*q['few'])//3*3
        out.append(d); print(' ',k,len(q['p']),'vértices',q['i'].size//3,'triângulos')
    meta=dict(meta,parts=out); js=json.dumps(meta,separators=(',',':')).encode(); js+=b' '*(-len(js)%4)
    for D_ in [d for d in (PUB,DIST) if os.path.isdir(d)]:
        open(f'{D_}{idx}.bin','wb').write(gzip.compress(struct.pack('<I',len(js))+js+bytes(blob),9,mtime=0))
    for k,(im,q) in texs.items(): 
        Image.fromarray((np.clip(im,0,1)*255+.5).astype('u1')).save(f'{PUB}{idx}-{k}.avif',quality=q,speed=6,**({'subsampling':'4:4:4'} if k.endswith('-n') else {}))
        if os.path.isdir(DIST): open(f'{DIST}{idx}-{k}.avif','wb').write(open(f'{PUB}{idx}-{k}.avif','rb').read())
    print(' ',sum(os.path.getsize(PUB+f) for f in os.listdir(PUB) if f.startswith(f'{idx}.') or f.startswith(f'{idx}-'))//1024,'KB')
def vn_(p,i):
    fn=np.cross(p[i[:,1]]-p[i[:,0]],p[i[:,2]]-p[i[:,0]]); inv,tw=weld(p,i); v=np.zeros((inv.max()+1,3)); [np.add.at(v,tw[:,k],fn) for k in range(3)]; return U(v)[inv]
def cabeca(i,pnew,rb,Mb,Pb,Lm,sono=0.,cara={},pescoco=0.):
    """rosto moldado: olhos giram como bola inteira, piscar ajustado à nova abertura e pescoço levado até a gola do outro corpo"""
    M,P=load(i); h=P['head']; o=h['p']; p=pnew.copy(); names=M['bones']; meta=raw(i); rest={k:list(v) for k,v in raw(Mb)['rest'].items()}
    for e in ('eyeL','eyeR'):
        b=names.index(e); w=(h['w']*(h['j']==b)).sum(1)>.5; c=np.array(meta['rest'][e]); mv=rb(c[None])[0] if rb else np.zeros(3); f=o[w][o[w][:,2]>c[2]]; mv=(rb(f).mean(0) if rb else mv); mv[2]-=.0006; p[w]=o[w]+mv; rest[e]=np.round(c+mv,5).tolist()
    m={k:(a,d.copy()) for k,(a,d) in h['m'].items()}
    for k,(up,lo,x) in {'piscaL':(386,374,1),'piscaR':(159,145,-1)}.items():
        if k not in m: continue
        a,d=m[k]; B=fitB[i]; q=(Lm[up,1]-Lm[lo,1])/max(1e-4,(B[up,1]-B[lo,1])); q=np.clip(q,.6,1.35); print('  abertura',k,round(float(q),2)); d=d*q; p[a]+=d*sono; m[k]=(a,d*(1-sono))
    for k,w in cara.items(): a,dd=m[k]; p[a]+=dd*w
    # a pálpebra passa sempre por fora do globo, aberta, a meio caminho ou fechada
    fora_=np.ones(len(p),bool)
    for e in ('eyeL','eyeR'): fora_&=~((h['w']*(h['j']==names.index(e))).sum(1)>.5)
    for e,k in (('eyeL','piscaL'),('eyeR','piscaR')):
        c=np.array(rest[e]); w=(h['w']*(h['j']==names.index(e))).sum(1)>.5; Rg=np.linalg.norm(p[w]-c,axis=1); Rg=np.percentile(Rg[(p[w]-c)[:,2]>.004],98)
        def fora(x,mg):
            v=x-c; d_=np.linalg.norm(v,axis=1); q=(d_<Rg+mg)&(v[:,2]>.35*d_)&(d_>Rg*.72); x=x.copy(); x[q]=c+v[q]/d_[q][:,None]*(Rg+mg); return x,q
        n_,q=fora(p,.0017); q&=fora_; p[q]=n_[q]; print('  globo',e,'raio mm',round(Rg*1000,1),'pálpebra empurrada',int(q.sum()))
        if k in m: a,dd=m[k]; al=p[a]+dd; f_,q=fora(al,.0019); q&=fora_[a]; dd=dd.copy(); dd[q]=(f_-p[a])[q]; m[k]=(a,dd)
    # gola
    A=loop(P,'head'); A=A[A[:,1]<1.55]; C=loop(Pb,'body'); C=C[(C[:,1]>1.42)&(np.abs(C[:,0])<.12)&(np.abs(C[:,2])<.12)]; z0=-.012; ang=lambda q: np.arctan2(q[:,0],q[:,2]-z0)
    def per(q): t=ang(q); s=np.argsort(t); t,q=t[s],q[s]; return lambda x: np.stack([np.interp(x,np.r_[t-2*np.pi,t,t+2*np.pi],np.r_[q[:,k],q[:,k],q[:,k]]) for k in range(3)],1)
    fa,fc=per(A),per(C); t=ang(o); ya=fa(t)[:,1]; d=fc(t)-fa(t); k=np.clip(1-(o[:,1]-ya)/.055,0,1); k=k*k*(3-2*k)*(o[:,1]<1.60); p=p+d*k[:,None]; w=np.exp(-((o[:,1]-1.540)/.022)**2)*np.clip((.060-o[:,2])/.02,0,1)*np.clip((o[:,1]-ya)/.02,0,1); p[:,0]*=1-pescoco*w; edge=(o[:,1]-ya)<.004; p[edge]+=U(np.c_[-p[edge,0],np.zeros(edge.sum()),z0-p[edge,2]])*-.0012-np.array([0,.004,0])
    n=U(h['n']+vn_(p,h['i'])-vn_(o,h['i'])); return dict(h,p=p,n=n,m=m),rest
fitB={}
def corpo(i,tecido,pele,calca,ref,relogio=True,estampa=None,sapato=None):
    M,P=load(i); b=P['body']; t=lin(tex(i,'body')); H,W=t.shape[:2]; y,x=np.mgrid[0:H,0:W]/H; L=t@[.2126,.7152,.0722]; r,g,bl=t[...,0],t[...,1],t[...,2]
    if i==10:
        pano=((x>.30)&(x<.70)&(y>.03)&(y<.862))|(((x<.31)|(x>.69))&(y>.433)&(y<.60)&(bl>r*1.02)); 
        e=(x>.428)&(x<.572)&(y>.527)&(y<.738); e|=(x>.485)&(x<.515)&(y>.42)&(y<.443); g_=(pano&~e).astype(np.float32); Ls=L.astype(np.float32); base=nblur(Ls,g_,70); fio=Ls/blur(Ls,4).clip(1e-3); src=np.roll(fio,int(.372*H),0); f=blur(e.astype(np.float32),3); Ls=Ls*(1-f)+base*src*f; ref_=np.median(Ls[pano&~e]); k=np.clip(Ls/ref_,.05,3)[...,None]**.9; novo=lin(np.array(tecido)/255)*k
        pele_m=((x<.31)|(x>.69))&(y>.57)&(r>bl*1.35)&(r>.10); jeans=((x<.31)|(x>.69))&(y<.465)&~pano
    else:
        pele_m=(r>bl*1.7)&(r>.16); novo=None; pano=np.zeros((H,W),bool); jeans=pano
    out=t.copy(); pm=blur(pano.astype(np.float32),1.2)[...,None]
    if novo is not None: out=out*(1-pm)+novo*pm
    if i==10 and not relogio:
        for y0,y1,x0,x1 in ((.808,.852,.755,.985),): a,b_,c,d=[int(v*H) for v in (y0,y1,x0,x1)]; q=np.linspace(0,1,b_-a)[:,None,None]; up,dn=out[a-6-(b_-a):a-6,c:d][::-1],out[b_+6:b_+6+(b_-a),c:d][::-1]; out[a:b_,c:d]=up*(1-q)+dn*q; pele_m[a:b_,c:d]=True
    if i==10:
        jm=np.median(L[jeans&(L>.01)]); out[jeans]=(lin(np.array(calca)/255)*np.clip(L/jm,0,4)[...,None]**.85)[jeans]
        sk=np.median(out[pele_m],0); q=out/sk; s=blur(pele_m.astype(np.float32),1.5)[...,None]; out=out*(1-s)+(lin(np.array(pele)/255)*q.clip(0,3)**.9)*s
    if i==11:
        sat=(t.max(-1)-t.min(-1)); pele_m=(r>.18)&(r>bl*1.45)&(r>g*1.15); sk=np.median(t[pele_m],0) if pele_m.sum()>500 else None
        mar=(~pele_m)&(r>bl*1.12)&(L<.12); q=np.median(L[mar&(L>.004)]); s=blur(mar.astype(np.float32),1.2)[...,None]; out=out*(1-s)+(lin(np.array(tecido)/255)*np.clip(L/q,0,6)[...,None]**.85)*s
        if sk is not None: s=blur(pele_m.astype(np.float32),1.5)[...,None]; out=out*(1-s)+(lin(np.array(pele)/255)*(t/sk).clip(0,3)**.9)*s
    if i==10 and not relogio:
        # tira a pulseira do braço
        c=b['u'][b['i']].mean(1); X_=c[:,0]; Y_=1-c[:,1]; keep=~((X_>.37)&(X_<.645)&(Y_>.872)&(Y_<.968)); b=dict(b,i=b['i'][keep])
    nm=np.asarray(Image.open(f'{PUB}{i}-body-n.avif').convert('RGB')).astype(np.float32)/255
    if i==10: h_=nm.shape[0]; ee=cv2.resize(blur(e.astype(np.float32),5),(h_,h_))[...,None]; gg=(cv2.resize((pano&~e).astype(np.float32),(h_,h_))>.9).astype(np.float32); q=nblur(nm,gg,22); q[...,:2]=nm[...,:2]*.4+q[...,:2]*.6; nm=nm*(1-np.minimum(1,ee*1.6))+q*np.minimum(1,ee*1.6)
    return b,srgb(out.clip(0,1)).astype(np.float32),nm
def sombra_cabelo(h,X):
    """sombra que o cabelo faz na testa, na nuca e no couro"""
    k=cKDTree(X[::2]); p,n=h['p'],h['n']; c=np.zeros(len(p))
    for d,r in ((.008,.009),(.018,.013),(.030,.017)): c+=k.query_ball_point(p+n*d+np.array([0,.35*d,0]),r,return_length=True)/(r/.009)**2
    q=c/np.percentile(c[c>0],60); return dict(h,a=(h['a']*(.46+.54*np.exp(-1.1*q))).clip(0,1))
def rigido(X,N,Uv,I,A,osso): n=len(X); j=np.zeros((n,4),int); j[:,0]=osso; w=np.zeros((n,4)); w[:,0]=1; return dict(p=X,n=N,u=Uv,i=I,a=A,j=j,w=w,m={})
def bolinha(c,r,n=10,m=7,esc=(1,1,1)):
    a=np.linspace(0,2*np.pi,n,endpoint=False); b=np.linspace(0,np.pi,m); q=np.array([[np.sin(t)*np.cos(f),np.cos(t),np.sin(t)*np.sin(f)] for t in b for f in a]); I=[]; 
    for y in range(m-1):
        for x in range(n): p0,p1=y*n+x,y*n+(x+1)%n; I+=[[p0,p1,p0+n],[p1,p1+n,p0+n]]
    return q*np.array(esc)*r+c,q,np.array(I)
def argola(c,eixo,R,r,n=22,m=7,arco=2*np.pi):
    e=U(np.array(eixo,float)[None])[0]; a=U(np.cross(e,[0,1,.01])[None])[0]; b=np.cross(e,a); X=[];N=[];I=[]
    for i in range(n):
        f=arco*i/n; d=a*np.cos(f)+b*np.sin(f)
        for j in range(m): g=2*np.pi*j/m; v=d*np.cos(g)+e*np.sin(g); X.append(c+d*R+v*r); N.append(v)
    for i in range(n):
        for j in range(m): a0,a1=i*m+j,i*m+(j+1)%m; b0,b1=((i+1)%n)*m+j,((i+1)%n)*m+(j+1)%m; I+=[[a0,b0,a1],[a1,b0,b1]]
    return np.array(X),np.array(N),np.array(I)
def junta(L):
    X,N,I,o=[],[],[],0
    for x,n,i in L: X.append(x);N.append(n);I.append(i+o);o+=len(x)
    return np.vstack(X),np.vstack(N),np.vstack(I)
def corrente(pts,t,frente,tras,larg=.0016,elo=.0052,longa=False,nuca=None):
    """corrente grumet: elos torcidos que assentam na pele e na camiseta"""
    C=Cranio(pts,t); n=160; a=np.linspace(0,2*np.pi,n,endpoint=False); z0=-.015; k=(1+np.cos(a))/2; y=tras+(frente-tras)*k**1.6; Q=[]
    for f,yy in zip(a,y):
        d=np.array([np.sin(f),0,np.cos(f)]); r=np.linspace(.03,.16,131); q=np.array([0,yy,z0])+d*r[:,None]; s,nn=C(q); w=np.where(s<.0006)[0]; Q.append(q[min(len(q)-1,(w.max()+1) if len(w) else 40)])
    Q=np.array(Q); 
    for _ in range(3): Q=(np.roll(Q,1,0)+Q*2+np.roll(Q,-1,0))/4
    if longa:
        # corrente comprida: contorna a nuca e cai em U por cima da camiseta
        W_=700; ex=.36; xy=np.stack([(pts[:,0]/ex+.5)*W_,(.5-(pts[:,1]-1.42)/ex)*W_],1); zb=raster(xy,pts[:,2],t,W_,W_)[2]; zb=np.where(zb<-1,-.05,zb).astype(np.float32); f=np.linspace(0,np.pi,90); x=.068*np.cos(f); y=1.497-(1.497-frente)*np.sin(f)**.85; z=cv2.remap(cv2.GaussianBlur(zb,(0,0),4),((x/ex+.5)*W_).astype(np.float32),((.5-(y-1.42)/ex)*W_).astype(np.float32),cv2.INTER_LINEAR).ravel(); F=np.stack([x,y,z],1); b=nuca(F[-1],F[0]); Q=np.vstack([F,b]); L_=np.r_[0,np.cumsum(np.linalg.norm(np.diff(np.vstack([Q,Q[:1]]),axis=0),axis=1))]; u=np.linspace(0,L_[-1],200,endpoint=False); Q=np.stack([np.interp(u,L_,np.r_[Q[:,k],Q[0,k]]) for k in range(3)],1)
        for _ in range(4): Q=(np.roll(Q,1,0)+Q*2+np.roll(Q,-1,0))/4
    s,nn=C(Q); Q=Q+nn*np.maximum(0,.0016-s)[:,None]; Qc=np.vstack([Q,Q[:1]]); l=np.r_[0,np.cumsum(np.linalg.norm(np.diff(Qc,axis=0),axis=1))]; m=int(l[-1]/(elo*.62)); L=[]
    for i in range(m):
        u=l[-1]*i/m; c=np.array([np.interp(u,l,Qc[:,k]) for k in range(3)]); c2=np.array([np.interp((u+.002)%l[-1],l,Qc[:,k]) for k in range(3)]); T=U((c2-c)[None])[0]; _,nr=C(c[None]); B=U(np.cross(T,nr[0])[None])[0]; g=.55*(1 if i%2 else -1); B2=B*np.cos(g)+nr[0]*np.sin(g); N2=np.cross(T,B2); x,no,I=bolinha(np.zeros(3),1,8,5); R=np.stack([T*elo*.55,B2*larg*1.15,N2*larg*.55],0); L.append((x@R+c+nr[0]*.0004,U(no@np.stack([T/ .55,B2,N2*1.8],0)),I))
    return junta(L)
