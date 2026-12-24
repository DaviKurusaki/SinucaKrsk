from lib import *; import cv2
from scipy.interpolate import RBFInterpolator
S=900; SP=.30; CY=1.635
def base_points(i,P):
    L=np.array(json.load(open(os.path.join(AQUI,'bases.json')))[f'b{i}.png']['p'])[:,:2]; h=P['head']; cv,ct=comps(h['p'],h['i']); u,c=np.unique(ct,return_counts=True); t=h['i'][ct==u[c.argmax()]]; v=h['p']; xy=np.stack([(v[:,0]/SP+.5)*S,(.5-(v[:,1]-CY)/SP)*S],1); ti,bc,zb=raster(xy,v[:,2],t,S,S); X=np.zeros((len(L),3))
    for k,(x,y) in enumerate(L):
        best=None
        for r in (0,2,4,8,14):
            ys,xs=np.mgrid[int(y)-r:int(y)+r+1,int(x)-r:int(x)+r+1]; ys=ys.clip(0,S-1); xs=xs.clip(0,S-1); z=zb[ys,xs]; m=z>-1
            if m.any(): j=np.unravel_index((z-1e-3*np.hypot(xs-x,ys-y)*(r>4)).argmax(),z.shape); best=z[j]; break
        X[k]=[(x/S-.5)*SP,CY-(y/S-.5)*SP,best if best is not None else 0.05]
    return X,t,cv
def umeyama(A,B,w):
    w=w/w.sum(); a=(A*w[:,None]).sum(0); b=(B*w[:,None]).sum(0); H=((B-b)*w[:,None]).T@(A-a); U,D,Vt=np.linalg.svd(H); d=np.sign(np.linalg.det(U@Vt)); E=np.diag([1,1,d]); R=U@E@Vt; s=(D*np.diag(E)).sum()/((w[:,None]*(A-a)**2).sum()); return s,R,b-s*R@a
def fit(photo,i,P,D=.55,zk=.6):
    q=json.load(open('fotos.json'))[photo]; L=np.array(q['p']); W,H=q['w'],q['h']; B,tri,cv=base_points(i,P); c0=np.array([W/2,H/2]); wd=np.linalg.norm(L[234,:]-L[454,:]); m=.142/wd # metros por pixel no plano do rosto
    z=L[:,2]*m; k=(D+z)/D; C=np.stack([(L[:,0]-c0[0])*k,-(L[:,1]-c0[1])*k,-L[:,2]],1); ir=np.arange(468); wt=np.ones(468); s,R,t=umeyama(C[ir],B[ir],wt)
    for _ in range(6): e=np.linalg.norm(s*C[ir]@R.T+t-B[ir],axis=1); wt=1/(1+(e/.005)**2); s,R,t=umeyama(C[ir],B[ir],wt)
    X=s*C@R.T+t; mir=np.array([np.linalg.norm(B*[-1,1,1]-b,axis=1).argmin() for b in B]); view=R@np.array([0,0,1.]); yaw=np.degrees(np.arctan2(view[0],view[2])); 
    # confiança: lado virado para a câmera vale mais
    vis=np.clip(.5+ (B[:,0]*np.sign(view[0]))/.10,.08,1); d=X-B; dm=(d[mir]*[-1,1,1]); ds=(d*vis[:,None]+dm*vis[mir][:,None])/(vis+vis[mir])[:,None]; ds[:,2]*=zk
    print(photo,'giro',round(float(yaw),1),'inclin',np.round(np.degrees(np.arcsin(view[1])),1),'escala',s,'desloc mm max',np.round(np.abs(ds).max(0)*1000,1),'medio',np.round(np.abs(ds).mean(0)*1000,1))
    def project(Y):
        """ponto no espaço do rosto -> pixel da foto"""
        c=(Y-t)@R/s; zz=-c[...,2]*m; kk=(D+zz)/D; return np.stack([c[...,0]/kk+c0[0],-c[...,1]/kk+c0[1]],-1),c[...,2]
    return dict(L=L,B=B,X=X,ds=ds,project=project,view=view,tri=tri,cv=cv,mir=mir,size=(W,H))
def warper(F,P):
    h=P['head']['p']; use=np.arange(468); A=F['B'][use]; d=F['ds'][use]; _,u=np.unique(np.round(A,4),axis=0,return_index=True); A,d=A[u],d[u]
    far=h[(h[:,2]<-.015)|(h[:,1]<1.505)|(h[:,1]>1.755)]; far=np.unique(np.round(far,3),axis=0); far=far[np.random.default_rng(1).permutation(len(far))[:260]]
    # em volta do rosto o deslocamento morre aos poucos
    return RBFInterpolator(np.vstack([A,far]),np.vstack([d,np.zeros_like(far)]),kernel='thin_plate_spline',smoothing=2e-6)
def warp(F,P,rb):
    h=P['head']; new=h['p']+rb(h['p']); eyes={}
    for side,ids in (('L',[33,133,159,145,362,263,386,374]),):
        pass
    return new

import subprocess
def refine(F,P,T,i,n=3,tag='x'):
    """mede a cabeça já moldada com o mesmo leitor da foto e corrige o que sobrou"""
    goal=F['B']+F['ds']; h=P['head']
    for k in range(n):
        rb=warper(F,P); p2={'head':dict(h,p=h['p']+rb(h['p']))}; f=os.path.join(TRAB,f'_{tag}{k}.png'); cv2.imwrite(f,(shot(p2,T,('head',),S,cy=CY,span=SP)[...,::-1]*255).astype('u1')); subprocess.run(['node',os.path.join(AQUI,'fm.mjs'),f'_{tag}.json',f],check=True,stdout=subprocess.DEVNULL); L=np.array(json.load(open(f'_{tag}.json'))[f'_{tag}{k}.png']['p'])[:468,:2]; x=np.stack([(L[:,0]/S-.5)*SP,CY-(L[:,1]/S-.5)*SP],1); e=goal[:468,:2]-x; m=F['mir'][:468].clip(0,467); e=(e+e[m]*[-1,1])/2; print(tag,k,'erro medio mm',np.round(np.abs(e).mean(0)*1000,2),'max',np.round(np.abs(e).max(0)*1000,1)); F['ds'][:468,:2]+=.75*np.clip(e,-.006,.006); F['fecha'](F)
    F['goal']=goal
def closed(F,P,p):
    """boca fechada: os dois lados da linha dos lábios andam juntos"""
    h=P['head']; o=h['p']; j=np.zeros(len(o)); a,d=h['m']['boca']; j[a]=-d[:,1]; line=F['B'][[78,191,80,81,82,13,312,311,310,415,308]]; dist=np.min([np.linalg.norm(o-q,axis=1) for q in line],0); near=dist<.008; low=np.where(near&(j>.35*j[near].max()))[0]; up=np.where(near&(j<=.35*j[near].max()))[0]; q=p.copy(); D_=p-o
    from scipy.spatial import cKDTree
    tu,tl=cKDTree(o[up]),cKDTree(o[low]); 
    for A,B_,t in ((low,up,tu),(up,low,tl)):
        dd,ix=t.query(o[A]); w=np.clip(1-dd/.006,0,1)*np.clip(1.5-dist[A]/.004,0,1); q[A]=o[A]+D_[A]*(1-w[:,None]/2)+D_[B_[ix]]*(w[:,None]/2)
    return q
