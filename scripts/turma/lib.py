"""base das ferramentas dos rostos da casa: ler e desenhar os arquivos de `pessoas/`"""
import gzip, json, os, struct, numpy as np
from PIL import Image
AQUI=os.path.dirname(os.path.abspath(__file__)); WEB=os.path.join(AQUI,'../../apps/web/'); PUB=os.path.join(WEB,'public/modelos/pessoas/')
# fotos e rascunhos ficam só no computador de quem roda: a pasta está no .gitignore
TRAB=os.path.join(AQUI,'_trabalho'); os.makedirs(TRAB,exist_ok=True); os.chdir(TRAB)
def load(i):
    b=gzip.decompress(open(f'{PUB}{i}.bin','rb').read()); n=struct.unpack('<I',b[:4])[0]; M=json.loads(b[4:4+n]); B=b[4+n:]; P={}
    for q in M['parts']:
        g=lambda o,t,c: np.frombuffer(B,t,c,o); nv=q['nv']
        P[q['k']]=dict(p=g(q['p'],'<i2',nv*3).reshape(-1,3)/16000,n=g(q['n'],'i1',nv*3).reshape(-1,3)/127,u=g(q['u'],'<i2',nv*2).reshape(-1,2)/20000,j=g(q['j'],'u1',nv*4).reshape(-1,4),w=g(q['w'],'u1',nv*4).reshape(-1,4)/255,a=g(q['a'],'u1',nv)/255,i=g(q['i'],'<u2',q['ni']).reshape(-1,3).astype(int),m={k:(g(a,'<u2',c),g(d,'<i2',c*3).reshape(-1,3)/30000) for k,(c,a,d) in q['m'].items()})
    return M,P
def tex(i,k): return np.asarray(Image.open(f'{PUB}{i}-{k}.avif').convert('RGBA' if k=='opacity' else 'RGB')).astype(np.float32)/255
def weld(p,i):
    _,inv=np.unique(np.round(p*8000).astype(int),axis=0,return_inverse=True); return inv.ravel(),inv.ravel()[i]
def comps(p,i):
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    inv,t=weld(p,i); n=t.max()+1; e=np.concatenate([t[:,[0,1]],t[:,[1,2]]]); c=connected_components(coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),(n,n)),directed=False)[1]; return c[inv],c[t[:,0]]
def raster(xy,z,tri,H,W):
    """xy em pixels, z maior = mais perto. Devolve índice do triângulo e baricêntricas."""
    zb=np.full((H,W),-1e9,np.float32); ti=np.full((H,W),-1,np.int32); bc=np.zeros((H,W,3),np.float32)
    for k,(a,b,c) in enumerate(tri):
        A,B,C=xy[a],xy[b],xy[c]; x0,x1=int(max(0,np.floor(min(A[0],B[0],C[0])))),int(min(W-1,np.ceil(max(A[0],B[0],C[0])))); y0,y1=int(max(0,np.floor(min(A[1],B[1],C[1])))),int(min(H-1,np.ceil(max(A[1],B[1],C[1]))))
        if x1<x0 or y1<y0: continue
        d=(B[0]-A[0])*(C[1]-A[1])-(B[1]-A[1])*(C[0]-A[0])
        if abs(d)<1e-9: continue
        X,Y=np.meshgrid(np.arange(x0,x1+1)+.5,np.arange(y0,y1+1)+.5); w1=((X-A[0])*(C[1]-A[1])-(Y-A[1])*(C[0]-A[0]))/d; w2=((B[0]-A[0])*(Y-A[1])-(B[1]-A[1])*(X-A[0]))/d; w0=1-w1-w2; m=(w0>=-1e-4)&(w1>=-1e-4)&(w2>=-1e-4)
        if not m.any(): continue
        zz=w0*z[a]+w1*z[b]+w2*z[c]; s=zb[y0:y1+1,x0:x1+1]; m&=zz>s
        s[m]=zz[m]; ti[y0:y1+1,x0:x1+1][m]=k; bc[y0:y1+1,x0:x1+1][m]=np.stack([w0,w1,w2],-1)[m]
    return ti,bc,zb
def sample(im,uv):
    import cv2
    h,w=im.shape[:2]; return cv2.remap(im,(uv[...,0]*w-.5).astype(np.float32),((1-uv[...,1])*h-.5).astype(np.float32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT)
def shot(P,T,parts=('head',),size=700,cx=0,cy=1.635,span=.30,yaw=0,keep=None):
    c,s=np.cos(yaw),np.sin(yaw); R=np.array([[c,0,-s],[0,1,0],[s,0,c]]); out=np.full((size,size,3),.55,np.float32); Z=np.full((size,size),-1e9,np.float32)
    for k in parts:
        q=P[k]; t=q['i'] if keep is None or k not in keep else q['i'][keep[k]]; v=(q['p']-[0,cy,0])@R.T; xy=np.stack([(v[:,0]/span+.5)*size,(.5-v[:,1]/span)*size],1); ti,bc,z=raster(xy,v[:,2],t,size,size); m=(ti>=0)&(z>Z); uv=(q['u'][t[np.maximum(ti,0)]]*bc[...,None]).sum(2); col=sample(T[k],uv)
        if k=='opacity': m&=col[...,3]>.45
        out[m]=col[...,:3][m]; Z[m]=z[m]
    return out
