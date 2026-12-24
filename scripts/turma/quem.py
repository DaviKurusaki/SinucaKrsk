"""monta cada um: python3 quem.py davi jose thomas"""
from montar import *
def head_bits(i,photo,cfg):
    d=pickle.load(open(f'fim-{i}.pkl','rb')); M,P=load(i); F=dict(B=d['B'],ds=d['ds']); fitB[i]=d['B']; rb=warper(F,P); return d,M,P,rb
def jose():
    i=9; d,M,P,rb=head_bits(i,'jose.jpg',JOSE); Pb=load(10)[1]; h,rest=cabeca(i,d['p'],rb,10,Pb,d['Lm'],.24,{'bravo':.22,'sorriso':.10}); b,bt,bn=corpo(10,(24,24,26),JOSE['tom'],(34,34,38),None); ht=cv2.imread('tex-9.png')[...,::-1].astype(np.float32)/255; hn=np.asarray(Image.open(PUB+'9-head-n.avif').convert('RGB'))/255.
    cv,ct=comps(h['p'],h['i']); u,c=np.unique(ct,return_counts=True); t=h['i'][ct==u[c.argmax()]]; C=Cranio(h['p'],t); Lm=d['Lm']; brow=Lm[[105,334]][:,1].max(); orelha=h['p'][(np.abs(h['p'][:,0])>.075)&(h['p'][:,1]>1.60)]; ear=orelha[:,1].max() if len(orelha) else 1.66; print('  sobrancelha',round(brow,3),'orelha',round(ear,3),'topo',round(h['p'][:,1].max(),3),'z',np.round(h['p'][:,2].max(),3),np.round(h['p'][:,2].min(),3))
    r=np.random.default_rng(7); q,n=C.q,C.n; z=q[:,2]; lim=np.interp(z,[-.09,-.02,.03,.055,.075],[1.650,1.668,1.692,1.712,1.716]); ok=q[:,1]>lim; q,n=q[ok],n[ok]; o=r.permutation(len(q)); keep=[]; 
    for k in o: 
        gap=.0052 if q[k,2]>.046 and q[k,1]<1.752 else .0080
        if all(np.linalg.norm(q[k]-q[m])>gap for m in keep): keep.append(k)
        if len(keep)>=620: break
    q,n=q[keep],n[keep]; N=len(q); topo=np.clip((q[:,1]-1.715)/.045,0,1); frente=np.clip((q[:,2]-.03)/.04,0,1); cam=r.uniform(.003,.030,N)*(.5+.5*topo)+.004; L=r.uniform(.034,.054,N)*(.95-.12*topo)+.015*frente; print('  raízes',N)
    fr0=((q[:,2]>.046)&(q[:,1]<1.755)).astype(float); L=L+.010*fr0; cam=np.where(fr0>0,r.uniform(.003,.020,N),cam)
    d0=n*(.55+.75*topo)[:,None]+np.c_[q[:,0]*1.2,np.full(N,.10),frente*.35]+r.normal(size=(N,3))*.38; giro=r.normal(size=(N,3))*np.array([1,.25,1])
    def f(x,dd,t): return np.c_[x[:,0]*.55*(1-frente),np.full(N,-1.0+.45*topo-.25*t),(x[:,2]+.01)*1.3+.25*frente*topo]*.62+giro*(.16+.10*fr0)[:,None]+np.cross(giro,dd)*.34+np.c_[np.zeros(N),-.55*fr0,.10*fr0*(1-t)]
    G=crescer(C,q,d0,L,22,f,cam,r)
    lowf=brow+.009+r.uniform(-.005,.016,N); y=G[...,1]; fr=G[...,2]>.045; 
    for a in range(N):
        w=np.where((y[a]<lowf[a])&fr[a])[0]
        if len(w): m=max(4,w[0]); s=np.linspace(0,m,22); G[a]=np.stack([np.interp(s,np.arange(22),G[a][:,k]) for k in range(3)],1)
    # fios soltos, que tiram a cara de peruca
    SO=260; k=r.choice(N,SO,replace=False); a=r.integers(8,20,SO); q2=G[k,a]; s2,n2=C(q2); d2=U(n2*.9+r.normal(size=(SO,3))*.6); G2=q2[:,None]+d2[:,None]*np.linspace(0,1,22)[None,:,None]*r.uniform(.009,.022,SO)[:,None,None]+np.array([0,-1,0])*(np.linspace(0,1,22)[None,:,None]**2)*r.uniform(.002,.012,SO)[:,None,None]; G=np.concatenate([G,G2]); N=len(G)
    X,Nn,Uv,I,ax=molas(G,np.where(np.arange(N)<N-SO,r.uniform(.0026,.0042,N),r.uniform(.0034,.0058,N)),np.where(np.arange(N)<N-SO,r.uniform(.0048,.0070,N),r.uniform(.0060,.0095,N)),r,larg=.74,porvolta=6,maxv=66); A,nn=oclusao(X,Nn,C,.03); Nn=U(Nn*.8+nn*.35); o_=M['bones'].index('head'); fio=rigido(X,Nn,Uv,I,A,o_); fio['few']=.62; print('  cachinhos',N,'vértices',len(X))
    lob=np.array([[s*x,yy,zz] for s in (1,-1) for x,yy,zz in [brinco(h['p'],t)]]); L_=[]
    for c in lob:
        for e in ((0,.0017,0),(0,-.0017,0),(0,0,.0017),(0,0,-.0017),(0,0,0)): L_.append(bolinha(c+np.array(e)+[np.sign(c[0])*.0012,0,0],.00165))
    E=junta(L_); body=np.vstack([h['p'],b['p']]); ti=np.vstack([h['i'],b['i']+len(h['p'])]); K=corrente(body,ti,1.452,1.505,.0012,.0042); me=junta([E,K]); nb=len(E[0]); met=rigido(me[0],me[1],np.zeros((len(me[0]),2)),me[2],np.ones(len(me[0])),o_); met['j'][nb:,0]=M['bones'].index('chest'); 
    yk=me[0][nb:,1]; met['j'][nb:,1]=M['bones'].index('neck'); w=np.clip((yk-1.462)/.05,0,.55); met['w'][nb:,1]=w; met['w'][nb:,0]=1-w
    return dict(idx=24,M=raw(10),rest=rest,pele=JOSE['tom'],parts=[('head',sombra_cabelo(h,fio['p'])),('body',b),('fio',fio),('metal',met)],tex={'head':(ht,70),'head-n':(hn,62),'body':(bt,60),'body-n':(bn,62),'fio':(textura_molas((36,29,27),(150,134,128),3),80)})
def davi():
    i=8; d,M,P,rb=head_bits(i,'davi.jpg',DAVI); Pb=load(10)[1]; h,rest=cabeca(i,d['p'],rb,10,Pb,d['Lm'],.36,pescoco=.10); b,bt,bn=corpo(10,(27,38,64),DAVI['tom'],(58,74,94),None,relogio=False); ht=cv2.imread('tex-8.png')[...,::-1].astype(np.float32)/255; hn=np.asarray(Image.open(PUB+'8-head-n.avif').convert('RGB'))/255.
    cv,ct=comps(h['p'],h['i']); u,c=np.unique(ct,return_counts=True); t=h['i'][ct==u[c.argmax()]]; C=Cranio(h['p'],t); Lm=d['Lm']; brow=Lm[[105,334]][:,1].max(); print('  sobrancelha',round(brow,3),'topo',round(h['p'][:,1].max(),3),'olho',round(Lm[33,1],3),'nariz',round(Lm[1,1],3))
    r=np.random.default_rng(11); q,n=C.q,C.n; z=q[:,2]; top=h['p'][:,1].max(); xp=.012 # risca, um pouco para o lado
    lim=np.interp(z,[-.09,-.03,.0,.03,.05,.07],[1.585,1.600,1.672,1.690,1.712,1.722]); ok=q[:,1]>lim; q,n=q[ok],n[ok]; o=r.permutation(len(q)); keep=[]
    for k in o:
        if all(np.linalg.norm(q[k]-q[m])>(.0060 if abs(q[k,0]-.012)<.022 and q[k,2]>-.03 else .0088) for m in keep): keep.append(k)
        if len(keep)>=520: break
    q,n=q[keep],n[keep]; N=len(q); lado=np.sign(q[:,0]-xp); topo=np.clip((q[:,1]-1.70)/(top-1.70),0,1); fr=np.clip((q[:,2]-.01)/.055,0,1); tras=np.clip((-q[:,2]-.01)/.05,0,1); nuca=np.clip((1.66-q[:,1])/.05,0,1); print('  mechas',N)
    L=np.where(lado<0,.135,.112)*(.62+.38*topo)*(1-.35*nuca)*r.uniform(.88,1.14,N)*1.02; risca=(np.abs(q[:,0]-xp)<.020)&(q[:,2]>-.03); cam=(.004+.026*r.random(N)**1.2)*(.40+.60*topo)+.003; ph=np.floor(q[:,0]/.03)*1.7+np.floor(q[:,2]/.035)*2.3; ruido=r.normal(size=(N,3))
    cam=np.where(risca,cam*.75+.002,cam)
    bico=(q[:,2]>.058)&(np.abs(q[:,0]-xp)<.030); d0=n*np.where(bico,1.0,.0)[:,None]+n*np.where(risca,.55,.50+.45*topo)[:,None]+np.c_[lado*(.45+.5*fr+.35*risca),np.full(N,.10),.45*fr-.55*tras]+ruido*.16
    fora=(cam>np.quantile(cam,.45)).astype(float)
    def f(x,dd,t):
        # sai da risca, abre para os lados, cai com o peso; atrás vai para a nuca
        s_=np.where(np.abs(x[:,0]-xp)<.004,lado,np.sign(x[:,0]-xp)); solta=np.clip((t-.62)/.38,0,1); return np.c_[s_*(.70*(1-t)*(.35+.65*topo))+s_*.42*solta*fora,np.full(N,-.55-1.05*t)+.80*solta**2*fora,.16*fr*(1-2.2*t)-.35*tras*(1-t)-.10*(1-fr)*(1-tras)]*.55+ruido*.05
    m=16; G=crescer(C,q,d0,L,m,f,cam,r); T,B,Nn,sn=quadro(G,C); tt=np.linspace(0,1,m)[None,:]; amp=(.0012+.0105*tt**1.15)*(1+.35*ruido[:,:1]); lam=.098; s=L[:,None]*tt; ond=np.sin(2*np.pi*s/lam+ph[:,None]+.5*ruido[:,1:2]); G=G+B*(amp*ond)[...,None]+sn*(amp*.55*np.sin(2*np.pi*s/lam+ph[:,None]+1.4))[...,None]
    s1,n1=C(G.reshape(-1,3)); G=G+(n1*np.maximum(0,.0025-s1)[:,None]).reshape(G.shape); T,B,Nn,sn=quadro(G,C)
    W=np.interp(np.linspace(0,1,m),[0,.2,.7,1],[.80,1,.95,.70])[None]*r.uniform(.019,.030,N)[:,None]; tw=r.normal(size=N)[:,None]*.22+.22*np.sin(tt*4+ph[:,None]); B2=B*np.cos(tw)[...,None]+Nn*np.sin(tw)[...,None]; N2=Nn*np.cos(tw)[...,None]-B*np.sin(tw)[...,None]; col=np.where(cam>np.quantile(cam,.72),r.integers(3,8,N),r.integers(0,5,N)); u0=col/8+.004
    X,No,Uv,I=fitas(G,W,B2,N2,u0,u0+1/8-.008,curva=.16); A,nn=oclusao(X,No,C,.03); No=U(No*.45+nn*.75); o_=M['bones'].index('head'); fio=rigido(X,No,Uv,I,A,o_)
    lb=brinco(h['p'],t); L_=[]
    for sx in (1,-1): L_.append(argola(np.array([sx*(lb[0]+.0008),lb[1]-.0042,lb[2]]),(.35*sx,0,1),.0050,.0009))
    na=Lm[358]; na2=Lm[327]; s_,nq=C(((na+na2)/2)[None]); pn=(na*.55+na2*.45); s_,nq=C(pn[None]); pn=pn-nq[0]*s_[0]; L_.append(argola(pn+np.array([.0004,-.0006,0]),(.2,1,.25),.0031,.0005,18,6)); E=junta(L_); body=np.vstack([h['p'],b['p']]); ti=np.vstack([h['i'],b['i']+len(h['p'])]); Cn=Cranio(h['p'],h['i'])
    def nuca(a,b_):
        f=np.linspace(0,np.pi,40)[1:-1]; q=np.stack([a[0]*np.cos(f),1.497+.004*np.sin(f),np.interp(f,[0,np.pi],[a[2],b_[2]])-.075*np.sin(f)],1); s_,n_=Cn(q); return q+n_*(.0022-s_)[:,None]*np.clip(np.sin(f)*3,0,1)[:,None]
    K=corrente(body,ti,1.372,1.500,.0010,.0048,longa=True,nuca=nuca); me=junta([E,K]); nb=len(E[0]); met=rigido(me[0],me[1],np.zeros((len(me[0]),2)),me[2],np.ones(len(me[0])),o_); met['j'][nb:,0]=M['bones'].index('chest'); yk=me[0][nb:,1]; met['j'][nb:,1]=M['bones'].index('neck'); w=np.clip((yk-1.462)/.05,0,.55); met['w'][nb:,1]=w; met['w'][nb:,0]=1-w
    return dict(idx=23,M=raw(10),rest=rest,pele=DAVI['tom'],parts=[('head',sombra_cabelo(h,fio['p'])),('body',b),('fio',fio),('metal',met)],tex={'head':(ht,70),'head-n':(hn,62),'body':(bt,60),'body-n':(bn,62),'fio':(textura_mechas((50,38,31),(138,111,90),5),78)})
def brinco(p,t):
    e=p[(p[:,0]>.066)&(p[:,1]<1.635)&(p[:,1]>1.594)&(p[:,2]<.013)&(p[:,2]>-.03)]; y=e[:,1].min(); q=e[e[:,1]<y+.008]; k=q[q[:,0].argmax()]; print('  lóbulo',np.round(k,3)); return k+np.array([0,.0015,0])
def thomas():
    """sem foto: segue o que o jogo já dizia dele (máquina, cavanhaque curto, sobrancelha grossa, moletom preto, piercings, porte cheio)"""
    i=11; M,P=load(i); B,tri,_=base_points(i,P); fitB[i]=B; o=P['head']['p']; Lm=B.copy()
    def cheio(x): # rosto redondo: bochecha, maxilar e papada
        y,z=x[:,1],x[:,2]; g=lambda v,c,s: np.exp(-((v-c)/s)**2); f=g(y,1.583,.036)*np.clip((z+.045)/.06,0,1); d=np.zeros_like(x); d[:,0]=x[:,0]*.115*f; d[:,2]=.0050*f*np.clip(np.abs(x[:,0])/.04,0,1)*np.clip((z-.01)/.05,0,1); pp=g(y,1.540,.020)*np.clip((z-.0)/.05,0,1)*np.clip(1-np.abs(x[:,0])/.06,0,1); d[:,1]-=.0055*pp; d[:,2]+=.0060*pp; d[:,0]+=x[:,0]*.06*g(y,1.525,.03); return d
    h,rest=cabeca(i,o+cheio(o),cheio,11,P,Lm,.12); b,bt,bn=corpo(11,(24,25,29),(190,143,115),None,None)
    A,Bt=lin(tex(11,'head')),lin(tex(2,'head')); X,N,ok=uvmap(P['head'],tri,o); lum=np.array([.2126,.7152,.0722]); by=Lm[[105,334]][:,1].max(); tom=lin(np.array((190,143,115))/255)
    ck=ok&((np.linalg.norm(X-(Lm[50]+Lm[205])/2,axis=-1)<.012)|(np.linalg.norm(X-(Lm[280]+Lm[425])/2,axis=-1)<.012)); ra,rb_=np.median(A[ck],0),np.median(Bt[ck],0); a=tom*(A/ra).clip(1e-3); c=tom*(Bt/rb_).clip(1e-3)**np.array([1,1,1]); low=nblur(np.log(c.clip(1e-3)),(ok&(X[...,2]>.03)).astype(np.float32),90); fm=(ease(X[...,1],1.500,1.545)*(1-ease(X[...,1],by+.007,by+.016))*ease(X[...,2],.020,.050)*ok); fm=fm*(1-ease(np.abs(X[...,0]),np.interp(X[...,1],[1.570,1.612],[.076,.046]),np.interp(X[...,1],[1.570,1.612],[.086,.057])))*(1-ease(X[...,1],1.700,1.712)); fm=nblur(fm.astype(np.float32),ok.astype(np.float32),7)[...,None]; t=a*(1-fm)+c*fm
    La=A@lum; hm=couro('maq',.010)(X,N,None,La,ok)*ok; r=np.random.default_rng(5); no=blur(r.normal(size=hm.shape),.75); no/=no.std(); gz=np.interp(X[...,2],[-.05,.0],[0,1]); gr=.12*(1-gz)+(.88+.12*gz)*ease(X[...,1],1.572+.036*gz,1.645+.045*gz); mix=(hm*np.clip(gr*(.985+.05*no),0,1))[...,None]; pele=tom*np.exp(.05*no)[...,None]; pin=(tapa(La/np.median(La[ck]),X,ok,1.572)*(1-fm[...,0]))[...,None]; t=t*(1-pin)+pele*pin; t=emenda(t,pin[...,0],hm,ok,X,no); rasp=lin(np.array((27,24,23))/255)*np.exp(.20*no)[...,None]; t=t*(1-mix)+rasp*mix
    e=lin(tex(9,'head')); y0,x0=int(.82*2048),int(.17*2048); q=e[y0:,x0:x0+420]; t[y0:,x0:x0+420]=q*np.where(q.max(-1,keepdims=True)>.35,.60,.85); t=np.where(ok[...,None]|(np.mgrid[0:2048,0:2048][0]>y0)[...,None],t,A); lb=cv2.distanceTransformWithLabels((~ok).astype(np.uint8),cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL); ys,xs=np.where(ok); tab=np.zeros((lb[1].max()+1,2),int); tab[lb[1][ys,xs]]=np.stack([ys,xs],1); g3=(~ok)&(lb[0]<14); g3[y0:,:x0+420]=False; t[g3]=t[tab[lb[1][g3]][:,0],tab[lb[1][g3]][:,1]]; t=olhos(t); ht=srgb(t).astype(np.float32)
    hn=np.asarray(Image.open(PUB+'2-head-n.avif').convert('RGB'))/255.; ha=np.asarray(Image.open(PUB+'11-head-n.avif').convert('RGB'))/255.; k=cv2.resize(fm[...,0],(ha.shape[1],ha.shape[0]))[...,None]; hn=ha*(1-k)+hn*k; km=cv2.resize(hm.astype(np.float32),(ha.shape[1],ha.shape[0]))[...,None]; hn=hn*(1-km*.8)+np.array([.5,.5,.10])*km*.8
    cv,ct=comps(h['p'],h['i']); u,c_=np.unique(ct,return_counts=True); tt=h['i'][ct==u[c_.argmax()]]; C=Cranio(h['p'],tt); o_=M['bones'].index('head'); L_=[]
    pos=lambda q: q+cheio(q[None])[0]
    def na_pele(q): s_,n_=C(q[None]); return q-n_[0]*s_[0],n_[0]
    fim=pos(Lm[105]*.35+Lm[70]*.65)
    for dy in (.0062,-.0072): q,n_=na_pele(fim+[0,dy,0]); L_.append(bolinha(q+n_*.0012,.0021))
    q,n_=na_pele(pos(Lm[405]*.6+Lm[321]*.4)); L_.append(argola(q+n_*.0008+[0,.0012,0],(1,.1,.35),.0044,.0007,20,6)); lb_=brinco(h['p'],tt)
    for sx in (1,-1): L_.append(bolinha(np.array([sx*(lb_[0]+.0012),lb_[1]+.002,lb_[2]]),.0026))
    E=junta(L_); met=rigido(E[0],E[1],np.zeros((len(E[0]),2)),E[2],np.ones(len(E[0])),o_); return dict(idx=25,M=raw(11),rest=rest,pele=(190,143,115),parts=[('head',h),('body',b),('metal',met)],tex={'head':(ht,70),'head-n':(hn,62),'body':(bt,60),'body-n':(bn,62)})
def sai(D_):
    m=D_['M']; meta={'nome':D_['idx'],'bones':m['bones'],'rest':D_['rest'],'pele':[round(c/255,4) for c in D_['pele']]}; grava(D_['idx'],meta,D_['parts'],D_['tex'])
if __name__=='__main__':
    for k in sys.argv[1:]: print(k); sai(globals()[k]())
