"""Okada (1985) vertical displacement at the free surface for a rectangular thrust, nu=0.25."""
import numpy as np
A=0.5  # mu/(lambda+mu)
def chin(f,x,p,q,L,W): return f(x,p,q)-f(x,p-W,q)-f(x-L,p,q)+f(x-L,p-W,q)
def uz_dip(xi,eta,q,dip):
    s,c=np.sin(dip),np.cos(dip)
    R=np.sqrt(xi**2+eta**2+q**2);yb=eta*c+q*s;db=eta*s-q*c;X=np.sqrt(xi**2+q**2)
    I5=A*2/c*np.arctan((eta*(X+q*c)+X*(R+X)*s)/(xi*(R+X)*c))
    I5=np.where(np.abs(xi)<1e-6,0,I5)
    return db*q/(R*(R+xi))+s*np.arctan(xi*eta/(q*R))-I5*s*c
def uz_strike(xi,eta,q,dip):
    s,c=np.sin(dip),np.cos(dip)
    R=np.sqrt(xi**2+eta**2+q**2);db=eta*s-q*c
    I4=A/c*(np.log(R+db)-s*np.log(R+eta))
    return db*q/(R*(R+eta))+q*s/(R+eta)+I4*s
def okada(e,n,depth_c,strike,dip,rake,L,W,slip):
    """e,n metres from the fault centre; depth_c metres to the centre of the fault plane."""
    st,d,rk=map(np.radians,(strike,dip,rake))
    db=depth_c+np.sin(d)*W/2
    ec=e+np.cos(st)*np.cos(d)*W/2; nc=n-np.sin(st)*np.cos(d)*W/2
    x=np.cos(st)*nc+np.sin(st)*ec+L/2
    y=np.sin(st)*nc-np.cos(st)*ec+np.cos(d)*W
    p=y*np.cos(d)+db*np.sin(d);q=y*np.sin(d)-db*np.cos(d)
    return -slip/(2*np.pi)*(np.cos(rk)*chin(lambda a,b,c:uz_strike(a,b,c,d),x,p,q,L,W)+np.sin(rk)*chin(lambda a,b,c:uz_dip(a,b,c,d),x,p,q,L,W))
if __name__=='__main__':
    # Okada (1985) table 2, case 2: x=2,y=3,d=4,dip=70,L=3,W=2 -> uz strike -2.747E-3, dip -3.564E-2? (paper values)
    d=np.radians(70.);x,y,dep,L,W=2.,3.,4.,3.,2.
    p=y*np.cos(d)+dep*np.sin(d);q=y*np.sin(d)-dep*np.cos(d)
    print('strike',-1/(2*np.pi)*chin(lambda a,b,c:uz_strike(a,b,c,d),x,p,q,L,W),'dip',-1/(2*np.pi)*chin(lambda a,b,c:uz_dip(a,b,c,d),x,p,q,L,W))
    g=np.linspace(-300e3,300e3,301);E,N=np.meshgrid(g,g);u=okada(E,N,25e3,0,12,90,220e3,130e3,18)
    print('thrust striking north: max',u.max().round(2),'at east',E.flat[u.argmax()]/1e3,'min',u.min().round(2),'at east',E.flat[u.argmin()]/1e3)
