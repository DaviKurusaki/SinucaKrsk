from face import *
LIPS=[(13,14),(82,87),(312,317),(81,178),(311,402),(80,88),(310,318),(191,95),(415,324)]
BROW=[70,63,105,66,107,55,65,52,53,46,300,293,334,296,336,285,295,282,283,276]; EYES=[33,7,163,144,145,153,154,155,133,173,157,158,159,160,161,246,263,249,390,373,374,380,381,382,362,398,384,385,386,387,388,466]
OVAL=[10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109]
def close_lips(F):
    """os dois lados da linha da boca são um ponto só: andam juntos e a boca não abre"""
    d=F['ds']; B=F['B']
    for a,b in LIPS: m=(d[a]+d[b])/2; q=(B[a]+B[b])/2; d[a]=d[b]=m; B[a]=B[b]=q
S2=2048
def uvmap(h,tri,p):
    """para cada texel: posição, normal e validade"""
    uv=h['u']; xy=np.stack([uv[:,0]*S2,(1-uv[:,1])*S2],1); ti,bc,_=raster(xy,np.zeros(len(uv)),tri,S2,S2); ok=ti>=0; t=tri[np.maximum(ti,0)]; inv,tw=weld(h['p'],h['i']); fn=np.cross(p[h['i'][:,1]]-p[h['i'][:,0]],p[h['i'][:,2]]-p[h['i'][:,0]]); vn=np.zeros((inv.max()+1,3))
    for k in range(3): np.add.at(vn,tw[:,k],fn)
    vn/=np.linalg.norm(vn,axis=1,keepdims=True)+1e-12; vn=vn[inv]; X=(p[t]*bc[...,None]).sum(2); N=(vn[t]*bc[...,None]).sum(2); N/=np.linalg.norm(N,axis=-1,keepdims=True)+1e-9; return X,N,ok
def lin(c): return np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
def srgb(c): c=np.clip(c,0,1); return np.where(c<=.0031308,c*12.92,1.055*c**(1/2.4)-.055)
def blur(a,s): return cv2.GaussianBlur(a.astype(np.float32),(0,0),s)
def nblur(a,m,s): w=blur(m,s); r=blur(a*(m[...,None] if a.ndim==3 else m),s); return r/(w[...,None] if a.ndim==3 else w).clip(1e-4)
def SH(n): x,y,z=n[...,0],n[...,1],n[...,2]; return np.stack([np.ones_like(x),x,y,z,x*y,y*z,3*z*z-1,x*z,x*x-y*y],-1)
CORTE={'davi.jpg':[(200,665),(225,642),(262,619),(330,611),(372,594),(397,555),(405,510),(470,510),(493,524),(500,570),(507,620),(514,650)],'jose.jpg':[(284,728),(300,705),(395,705),(430,694),(465,702),(498,706),(508,718),(515,745)]}
def make(photo,i,P,T,D=.55,zk=.6):
    F=fit(photo,i,P,D,zk); F['fecha']=close_lips; close_lips(F); refine(F,P,T,i,3,photo[:4]); rb=warper(F,P); h=P['head']; p=h['p']+rb(h['p']); X,N,ok=uvmap(h,F['tri'],p); im=lin(cv2.imread(photo)[...,::-1].astype(np.float32)/255); W,H=F['size']; Lm=F['goal'][:468]
    px,_=F['project'](Lm); u=np.unique(np.round(px,1),axis=0,return_index=True)[1]; res=RBFInterpolator(px[u],(F['L'][:468,:2]-px)[u],kernel='thin_plate_spline',smoothing=20)
    gy,gx=np.mgrid[0:H:6,0:W:6]; G=res(np.stack([gx.ravel(),gy.ravel()],1).astype(float)).reshape(*gx.shape,2); face=cv2.fillPoly(np.zeros((H,W),np.uint8),[F['L'][OVAL,:2].astype(np.int32)],1); far=cv2.distanceTransform(1-face,cv2.DIST_L2,5)[::6,::6]; G*=np.exp(-far/40)[...,None]; G=cv2.resize(G.astype(np.float32),(W,H))
    c=np.array(CORTE[photo]); yl=np.interp(np.arange(W),c[:,0],c[:,1]); hair=(np.arange(H)[:,None]<yl[None])|((np.arange(W)<c[0,0])|(np.arange(W)>c[-1,0]))[None]&(np.arange(H)[:,None]<c[[0,-1],1].max()); inside_=cv2.distanceTransform((face>0).astype(np.uint8)*(~hair).astype(np.uint8),cv2.DIST_L2,5)
    pp,pz=F['project'](p); zb=raster(pp,pz,F['tri'],H,W)[2]; cam=F['view']
    im2=cv2.morphologyEx(im.astype(np.float32),cv2.MORPH_CLOSE,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(13,13)))
    def grab(Y,NN,im=im):
        q,z=F['project'](Y); q=q.astype(np.float32); g=cv2.remap(G,q[...,0],q[...,1],cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE); r=q+g; col=cv2.remap(im,r[...,0],r[...,1],cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE).clip(1e-4,1); d=cv2.remap(zb,q[...,0],q[...,1],cv2.INTER_NEAREST); see=(d-z)*.00045<.005; c=(NN*cam).sum(-1); inside=cv2.remap(inside_,r[...,0],r[...,1],cv2.INTER_LINEAR); return col,ease(c,.22,.6)*see*ease(inside,1,10),r
    col,w,r=grab(X,N); colm,wm,rm=grab(X*[-1,1,1],N*[-1,1,1])
    colc,_,_=grab(X*[-1,1,1],N*[-1,1,1],im2); return dict(F=F,p=p,X=X,N=N,ok=ok,col=col,w=w*ok,colc=colc,colm=colm,wm=wm*ok,Lm=Lm,rb=rb)
def ease(x,a,b): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
