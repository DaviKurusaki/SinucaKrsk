"""molda as cabeças pelas fotos: python3 fotos.py [davi|jose]"""
from comp import *; import pickle,sys
rows=[]
for photo,i,c in [q for q in (('davi.jpg',8,DAVI),('jose.jpg',9,JOSE)) if len(sys.argv)<2 or q[0][:4] in sys.argv[1]]:
    t,R,M,P=compose(photo,i,c); cv2.imwrite(f'tex-{i}.png',(t[...,::-1]*255).astype('u1')); T={'head':t.astype(np.float32)}; p=R['p']; v=R['F']['view']; yaw=np.arctan2(v[0],v[2]); a=lit(P,T,p); b=lit(P,T,p,yaw=yaw); d=lit(P,T,p,yaw=-yaw); im=cv2.imread(photo)[...,::-1]/255.; cc=R['F']['L'][:,:2].mean(0).astype(int); r=int(.135/ .142*np.linalg.norm(R['F']['L'][234]-R['F']['L'][454])); cr=im[max(0,cc[1]-r):cc[1]+r,max(0,cc[0]-r):cc[0]+r]; pickle.dump(dict(p=p,Lm=R['Lm'],B=R['F']['B'],ds=R['F']['ds'],goal=R['F']['goal']),open(f'fim-{i}.pkl','wb')); rows.append(np.hstack([cv2.resize(cr,(700,700)),b,a,d]))
cv2.imwrite('c.png',(np.vstack(rows)[...,::-1]*255).clip(0,255).astype('u1'))
