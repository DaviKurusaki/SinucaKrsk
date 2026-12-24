from lib import *
from collections import Counter
def loop(P,k):
    q=P[k]; inv,t=weld(q['p'],q['i']); c=Counter(); 
    for a,b,d in t:
        for e in ((a,b),(b,d),(d,a)): c[tuple(sorted(e))]+=1
    ed=[e for e,n in c.items() if n==1]; v=np.unique(np.array(ed).ravel()); pos=np.zeros((inv.max()+1,3)); pos[inv]=q['p']; return pos[v]
if __name__=='__main__':
    H={i:loop(load(i)[1],'head') for i in (1,2,6,8,9,10,11,3)}
    for i in H: a=H[i][(H[i][:,1]<1.54)]; print(i,'cabeca',len(a),np.round(a.min(0),3),np.round(a.max(0),3))
    for i in (1,2,6,8,9,10,11,3):
        b=loop(load(i)[1],'body'); b=b[(b[:,1]>1.42)&(np.abs(b[:,0])<.12)]; print(i,'corpo',len(b),np.round(b.min(0),3) if len(b) else '',np.round(b.max(0),3) if len(b) else '')
