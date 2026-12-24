from texf import *
def dist_to(Lm,ids,X): 
    d=np.full(X.shape[:2],9.,np.float32)
    for k in ids: d=np.minimum(d,np.linalg.norm(X-Lm[k],axis=-1))
    return d
def compose(photo,i,cfg):
    M,P=load(i); T0=tex(i,'head'); R=make(photo,i,P,{'head':T0},zk=cfg.get('zk',.6),D=cfg.get('D',.55)); X,N,ok=R['X'],R['N'],R['ok']; sg=np.sign(R['F']['view'][0]); Lm=R['Lm']; near=X[...,0]*sg; w,wm=R['w'],R['wm']
    seam=ease(near,-.016,-.006); a=w*seam; b=wm*(1-seam); lack=1-ease(a+b,.2,.8); a2=a+lack*w*.6; b2=b+lack*wm*.6; tot=a2+b2; fe_=np.minimum(dist_to(Lm,BROW,X)/.012,np.minimum(dist_to(Lm,EYES,X)/.014,dist_to(Lm,[61,291,0,17,13,14,40,270,91,321,37,267,84,314,1,2,98,327,94,97,326],X)/.016)); kc=ease(fe_,.8,1.4)[...,None]; dl=np.log(R['colc'].clip(1e-4)/R['colm']).mean(-1,keepdims=True); sp=ease(dl,.10,.22)*kc; R['colm']=R['colm']*(1-sp)+R['colc']*sp; photoC=(R['col']*a2[...,None]+R['colm']*b2[...,None])/tot[...,None].clip(1e-4); W=ease(tot,.05,.75)
    feat=np.minimum(dist_to(Lm,BROW,X)/.008,np.minimum(dist_to(Lm,EYES,X)/.010,np.minimum(dist_to(Lm,[61,291,0,17,13,14,40,270,91,321,37,267,84,314],X)/.012,dist_to(Lm,[1,2,98,327,94,97,326],X)/.012))); sk=(feat>1)&(w>.9)&(near>-.004); idx=np.flatnonzero(sk); idx=idx[np.random.default_rng(0).permutation(len(idx))[:60000]]; B=SH(N).reshape(-1,9)[idx]; y=np.log(R['col'].reshape(-1,3)[idx]); wt=np.ones(len(idx))
    for _ in range(8): A=B*wt[:,None]; co=np.linalg.solve(A.T@B+np.diag([0]+[len(idx)*.004]*3+[len(idx)*.03]*5),A.T@y); e=(y-B@co).mean(1); wt=1/(1+(e/.10)**2)
    sh=(SH(N)@co); mean=np.median((B@co),0); sN=sh-mean; sM=(SH(N*[-1,1,1])@co)-mean; f=cfg.get('luz',.85); own=(a2/tot.clip(1e-4))[...,None]; light=np.exp(np.clip(f*(own*sN+(1-own)*sM),-1.1,1.1)); alb=photoC/light
    tone=lin(np.array(cfg['tom'])/255); m=(W>.8)&(feat>1); cur=np.median(alb[m],0); alb=alb*(tone/cur)
    # buracos pequenos (dobra do lábio, asa do nariz) recebem a cor em volta
    g=(W>.85).astype(np.float32); core=blur(g,14)>.45
    fill=alb*0; fw=np.zeros(W.shape)
    for sg_ in (3,8,20): q=nblur(alb,g,sg_); c=(blur(g,sg_)>.06)&(fw==0); fill[c]=q[c]; fw[c]=1
    hole=ease(1-W,.1,.6)*core*fw; alb=alb*(1-hole[...,None])+fill*hole[...,None]; W=np.maximum(W,hole)
    by=np.interp(np.abs(X[...,0]),*np.array(sorted([(abs(Lm[k,0]),Lm[k,1]) for k in (107,66,105,63,70)])).T); fk=ease(X[...,1],by+.0035,by+.0095)*(np.abs(X[...,0])<.066); g2=((W>.9)&(feat>1)).astype(np.float32); alb=alb*(1-fk[...,None])+nblur(alb,g2,45)*fk[...,None]*np.where(blur(g2,45)>.02,1,0)[...,None]+alb*fk[...,None]*np.where(blur(g2,45)>.02,0,1)[...,None]
    loc=nblur(alb,((feat>1.2)&(W>.8)).astype(np.float32),22); bk=(ease(1.35-dist_to(Lm,BROW,X)/.0052,0,.5)*ease(np.abs(X[...,0]),.004,.021))[...,None]*(blur(((feat>1.2)&(W>.8)).astype(np.float32),22)>.02)[...,None]; alb=np.where(bk>0,loc*(np.minimum(alb,loc)/loc.clip(1e-4))**(1+(cfg.get('sobr',1)-1)*bk)*bk+alb*(1-bk),alb); W=W*ease(X[...,2],.012,.040)
    # lábios: desenho limpo da base, com a cor dos lábios da foto
    from matplotlib.path import Path as MP
    up_=[61,185,40,39,37,0,267,269,270,409,291,308,415,310,311,312,13,82,81,80,191,78]; lo_=[61,146,91,181,84,17,314,405,321,375,291,308,324,318,402,317,14,87,178,88,95,78]; pt=X[...,:2]; bx=ok&(np.abs(X[...,0])<.045)&(np.abs(X[...,1]-Lm[13,1])<.03)&(X[...,2]>Lm[61,2]-.02); B0=lin(T0); lips=np.zeros(W.shape,np.float32); lipc=alb.copy()
    for ids in (up_,lo_):
        q=np.zeros(W.shape,bool); q[bx]=MP(Lm[ids,:2]).contains_points(pt[bx],radius=.0004); s=q&(blur((W>.8).astype(np.float32),2)>.8); 
        if s.sum()<200: s=q
        c=lin(np.array(cfg['labios'][0 if ids is up_ else 1])/255); r=np.median(B0[q],0); l=(B0/r).mean(-1,keepdims=True).clip(.42,1.25); k_=nblur(np.ones(W.shape+(3,))*0+c*l**cfg.get('labio',.8),q.astype(np.float32),2.5); lipc=np.where((blur(q,5)>.02)[...,None],k_,lipc); lipc[q]=(c*l**cfg.get('labio',.8))[q]; lips=np.maximum(lips,q)
    lips=blur(lips,3.5); lips=np.maximum(lips,blur((bx&(dist_to(Lm,[78,191,80,81,82,13,312,311,310,415,308],X)<.0022)).astype(np.float32),2)); alb=alb*(1-lips[...,None])+lipc*lips[...,None]; W=np.maximum(W,lips)
    fm_=((feat>1)&(W>.7)).astype(np.float32); md=nblur(np.log(alb.clip(1e-3)),fm_,11)-nblur(np.log(alb.clip(1e-3)),fm_,80); alb*=np.exp(-md*cfg.get('mancha',.45)*(ease(feat,1.1,2.2)*ease(blur(fm_,11),.3,.7))[...,None])
    lowL=nblur(np.log(alb.clip(1e-3)),m.astype(np.float32),80); alb*=np.exp(-(lowL-np.log(tone))*cfg.get('nivela',.45)*ease(blur(m.astype(np.float32),80),.02,.2)[...,None])
    base=lin(T0); ck=((np.linalg.norm(X-(Lm[50]+Lm[205])/2,axis=-1)<.012)|(np.linalg.norm(X-(Lm[280]+Lm[425])/2,axis=-1)<.012))&ok; ref=np.median(base[ck],0); t2=tone*(base/ref).clip(1e-3)**cfg.get('contraste',1)
    if cfg.get('pescoco'): o=lin(tex(cfg['pescoco'],'head')); n2=tone*(o/np.median(o[ck],0)).clip(1e-3); k=(1-ease(X[...,1],1.535,1.565))*(X[...,2]>-.05); t2=t2*(1-k[...,None])+n2*k[...,None]
    hairm=cfg['cabelo'](X,N,T0,base@[.2126,.7152,.0722],ok)*ok; no=blur(np.random.default_rng(4).normal(size=W.shape),.8); no/=no.std(); hair=lin(np.array(cfg['tinta'])/255)*np.exp(.22*no)[...,None]; dk_=base@[.2126,.7152,.0722]; pin=tapa(dk_/np.median(dk_[ck]),X,ok)[...,None]; pin0=pin[...,0]; t2=t2*(1-pin)+tone*np.exp(.04*no)[...,None]*pin; out=t2*(1-hairm[...,None])+hair*hairm[...,None]
    if cfg.get('barbinha'):
        jl=Lm[[132,58,172,136,150,149,176,148,152,377,400,378,379,365,397,288,361]]; jl=np.vstack([jl[:-1]*(1-q)+jl[1:]*q for q in np.linspace(0,1,9)[:-1]]); jw=dist_to(jl,list(range(len(jl))),X); bb=np.exp(-(np.maximum(jw-.0015,0)/.0042)**2)*(X[...,1]<1.612); bb=blur((bb*(1+.35*no)).clip(0,1).astype(np.float32),1)[...,None]*cfg['barbinha']; pel=lin(np.array((62,44,36))/255); out=out*(1-bb)+pel*bb; alb=alb*(1-bb)+pel*bb
    fine=np.exp(np.log(base.clip(1e-3))-blur(np.log(base.clip(1e-3)),3)).mean(-1,keepdims=True); alb=alb*np.clip(fine,.8,1.25)**(cfg.get('poro',.6)*ease(feat,.6,1.2)[...,None])
    W=np.where(ok,ease(blur(W,cfg.get('pena',9)),.25,.95),0); gd=((W>.6)&(feat>1)).astype(np.float32); mism=nblur(np.log(alb.clip(1e-3))-np.log(t2.clip(1e-3)),gd,50)*(ease(blur(gd,50),.0,.12)*(1-hairm))[...,None]; out=out*np.exp(mism); out=out*(1-hairm[...,None]*0); W=W*(1-hairm); res=np.where(ok[...,None],out*(1-W[...,None])+alb*W[...,None],base)
    e=lin(tex(cfg.get('olho',i),'head')); y0,x0=int(.82*2048),int(.17*2048); q=e[y0:,x0:x0+420]; res[y0:,x0:x0+420]=q*np.where(q.max(-1,keepdims=True)>.35,.54,.85); nx=cv2.distanceTransformWithLabels((~ok).astype(np.uint8),cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL); far_,lb=nx; ys,xs=np.where(ok); tab=np.zeros((lb.max()+1,2),int); tab[lb[ys,xs]]=np.stack([ys,xs],1); g3=(~ok)&(far_<14); g3[y0:,x0:x0+420]=False; res[g3]=res[tab[lb[g3]][:,0],tab[lb[g3]][:,1]]; R['W']=W; R['hair']=hairm; res=emenda(res,pin0*(1-ease(W,.3,.9)),hairm,ok,X,no); res=cilios(res,Lm,X); res=olhos(res,X,ok); return srgb(res),R,M,P
def tapa(b,X,ok,y0=1.612):
    """onde a base tem cabelo pintado (e a borda dele), para virar pele lisa"""
    k=ok.astype(np.float32); lisa=nblur((b>.62).astype(np.float32),k,3)>.9; lisa=nblur(lisa.astype(np.float32),k,9); z=X[...,2]; zona=np.maximum((X[...,1]>1.695)*1.,np.maximum(ease(np.abs(X[...,0]),.050,.058)*(X[...,1]>y0),(z<-.004)*(X[...,1]>1.49)*1.)); orelha=(np.abs(X[...,0])>.0665)&(z>-.036)&(z<.020)&(X[...,1]<1.706)&(b>.25); return nblur(((1-ease(lisa,.80,.99))*zona*(~orelha)).astype(np.float32),k,4)
def cilios(res,Lm,X,f=1.):
    """linha escura dos cílios, que na foto se perde no borrão"""
    for ids,w,k in (([33,246,161,160,159,158,157,173,133],.0013,.62),([263,466,388,387,386,385,384,398,362],.0013,.62),([33,7,163,144,145,153,154],.0009,.28),([263,249,390,373,374,380,381],.0009,.28)):
        l=Lm[ids]; l=np.vstack([l[:-1]*(1-q)+l[1:]*q for q in np.linspace(0,1,9)[:-1]]); d=np.full(X.shape[:2],9.,np.float32); bx=(np.abs(X[...,0]-l[:,0].mean())<.03)&(np.abs(X[...,1]-l[:,1].mean())<.02)&(X[...,2]>l[:,2].min()-.012); q=X[bx]; d[bx]=np.min([np.linalg.norm(q-p,axis=1) for p in l],0); m=blur(np.exp(-(d/w)**2),1)[...,None]*k*f; res=res*(1-m)+np.array([.012,.008,.006])*m
    return res
def emenda(res,pin,hair,ok,X,no,sg=38):
    """a pele pintada pega a cor da pele de verdade que está em volta"""
    orelha=(np.abs(X[...,0])>.0665)&(X[...,2]>-.036)&(X[...,2]<.020); g=((pin<.02)&(hair<.02)&ok&~orelha&(X[...,1]<1.72)).astype(np.float32); acc=np.zeros_like(res); w=np.zeros(pin.shape,np.float32)
    for s in (sg,sg*2.4): b=blur(g,s); q=nblur(res,g,s); m=np.clip(b/.10,0,1)*(1-w); acc+=q*m[...,None]; w+=m
    q=(acc/w.clip(1e-3)[...,None])*np.exp(.035*no)[...,None]; k=(ease(blur(np.maximum(pin,0).astype(np.float32),6),.02,.5)*np.clip(w*3,0,1)*(1-hair))[...,None]*ok[...,None]; return res*(1-k)+q*k
def olhos(res,X=None,ok=None,k=1.16):
    """íris no tamanho de gente (12 mm, e não 15) e sem o reflexo pintado: o brilho vem da luz do salão. Vale para o olho da base 9"""
    y0,y1,x0,x1=int(.83*2048),2048,int(.17*2048),int(.37*2048); q=res[y0:y1,x0:x1].astype(np.float32).copy(); yy,xx=np.mgrid[0:q.shape[0],0:q.shape[1]].astype(np.float32); cy,cx,Ri,Re=210.,192.,36.,66.; d=np.hypot(yy-cy,xx-cx); w=ease(37-d,0,3)*ease(cy+9-yy,0,5); fl=cv2.remap(q,xx,2*cy+6-yy,cv2.INTER_LINEAR); q=q*(1-w[...,None])+fl*w[...,None]; q*=(1-.75*ease(15.5-d,0,3))[...,None]; q*=(1-.35*ease(d,27,34)*ease(37-d,0,3))[...,None]
    src=np.where(d<Ri/k,d*k,np.where(d<Re,Ri+(d-Ri/k)/(Re-Ri/k)*(Re-Ri),Re+(d-Re)*(90-Re)/(260-Re))); f=(src/np.maximum(d,1e-3)).astype(np.float32); ilha=blur(((xx>62+.02*np.abs(yy-210))).astype(np.float32),1)[...,None]; res[y0:y1,x0:x1]=res[y0:y1,x0:x1]*(1-ilha)+ilha*cv2.remap(q,cx+(xx-cx)*f,cy+(yy-cy)*f,cv2.INTER_LINEAR); return res
def lit(P,Tx,p=None,parts=('head',),size=700,yaw=0,cy=1.635,span=.27,pitch=0,L=(.35,.45,.85)):
    P2={k:dict(v) for k,v in P.items()}; 
    if p is not None: P2['head']['p']=p
    c,s=np.cos(yaw),np.sin(yaw); R=np.array([[c,0,-s],[0,1,0],[s,0,c]]); cp,sp=np.cos(pitch),np.sin(pitch); R=np.array([[1,0,0],[0,cp,-sp],[0,sp,cp]])@R; out=np.full((size,size,3),.45,np.float32); Z=np.full((size,size),-1e9,np.float32); L=np.array(L)/np.linalg.norm(L)
    for k in parts:
        q=P2[k]; t=q['i']; v=(q['p']-[0,cy,0])@R.T; xy=np.stack([(v[:,0]/span+.5)*size,(.5-v[:,1]/span)*size],1); ti,bc,z=raster(xy,v[:,2],t,size,size); m=(ti>=0)&(z>Z); tt=t[np.maximum(ti,0)]; uv=(q['u'][tt]*bc[...,None]).sum(2); col=sample(Tx[k],uv); inv,tw=weld(q['p'],t); fn=np.cross(v[t[:,1]]-v[t[:,0]],v[t[:,2]]-v[t[:,0]]); vn=np.zeros((inv.max()+1,3)); [np.add.at(vn,tw[:,j],fn) for j in range(3)]; vn/=np.linalg.norm(vn,axis=1,keepdims=True)+1e-12; n=(vn[inv][tt]*bc[...,None]).sum(2); sh=.55+.62*np.clip((n@L+.15)/1.15,0,1)
        if k=='opacity': m&=col[...,3]>.45; sh=np.full_like(sh,.9)
        out[m]=srgb(lin(col[...,:3])*sh[...,None])[m]; Z[m]=z[m]
    return out
hy=lambda X,lo,hi: ease(X[...,1],lo,hi)
LINHA=dict(z=[-.10,-.055,-.035,-.005,.016,.030,.045,.058,.070,.085],zt=[-.10,-.055,-.035,-.005,.010,.034,.041,.050,.060,.072,.085],
    maq=[1.568,1.574,1.592,1.615,1.603,1.600,1.655,1.690,1.707,1.713,1.715],jose=[1.585,1.592,1.612,1.655,1.668,1.690,1.708,1.718,1.722,1.724],davi=[1.560,1.566,1.590,1.622,1.630,1.664,1.702,1.717,1.722,1.724])
def couro(nome,pena=.012,suave=0.):
    """linha do cabelo medida em altura; a orelha fica de fora porque na base ela é clara"""
    def f(X,N,T0,Lb,ok=None):
        l=np.interp(X[...,2],LINHA['zt' if nome=='maq' else 'z'],LINHA[nome]); h=ease(X[...,1],l-pena/2-suave*np.interp(X[...,2],[.03,.055],[1,0]),l+pena/2); o_=(np.abs(X[...,0])>.0655)&(X[...,2]>-.036)&(X[...,2]<.022)&(X[...,1]<1.712); ref=np.median(Lb[(np.abs(X[...,0])<.03)&(X[...,2]>.06)&(X[...,1]>1.68)&(X[...,1]<1.70)]); k=np.ones(h.shape,np.float32) if ok is None else ok.astype(np.float32); d=nblur((Lb<.42*ref).astype(np.float32),k,4); return h*np.where(o_,ease(d,.35,.65),1)
    return f
DAVI=dict(mancha=.25,nivela=.7,sobr=1.15,D=.9,tom=(176,127,100),recua=1.716,olho=9,tinta=(30,23,19),labios=((132,78,73),(143,86,81)),cabelo=couro('davi'),barbinha=.42)
JOSE=dict(mancha=.6,nivela=.8,sobr=2.0,fade=True,labio=.38,D=.8,tom=(162,109,79),tinta=(15,13,13),labios=((122,73,61),(150,92,80)),contraste=.7,cabelo=couro('jose',.030,.018))
