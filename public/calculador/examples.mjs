const node=(id,x,y,support='free',hinge=false)=>({id,x,y,support,hinge});
const mem=(id,i,j)=>({id,i,j,E:210,A:30,I:8000,releaseI:false,releaseJ:false});
const dist=(member,L,q0=-10,q1=q0)=>({id:'Q'+member,type:'dist',member,dir:'gy',a:0,b:L,q0,q1});
const point=(id,node,fx,fy)=>({id,type:'node',node,fx,fy,m:0});
export const examples={
 simple:{nodes:[node('N1',0,0,'pin'),node('N2',6,0,'rollerY')],members:[mem('B1','N1','N2')],loads:[dist('B1',6)]},
 cantilever:{nodes:[node('N1',0,0,'fixed'),node('N2',4,0)],members:[mem('B1','N1','N2')],loads:[point('P1','N2',0,-12)]},
 continuous:{nodes:[node('N1',0,0,'pin'),node('N2',5,0,'rollerY'),node('N3',10,0,'rollerY')],members:[mem('B1','N1','N2'),mem('B2','N2','N3')],loads:[dist('B1',5,-8),dist('B2',5,-8,-14)]},
 gerber:{nodes:[node('N1',0,0,'fixed'),node('N2',4,0,'free',true),node('N3',8,0,'rollerY')],members:[mem('B1','N1','N2'),mem('B2','N2','N3')],loads:[dist('B2',4)]},
 portal:{nodes:[node('N1',0,0,'fixed'),node('N2',0,3),node('N3',6,3),node('N4',6,0,'fixed')],members:[mem('B1','N1','N2'),mem('B2','N2','N3'),mem('B3','N4','N3')],loads:[dist('B2',6),point('P1','N3',5,0)]},
 pitched:{nodes:[node('N1',0,0,'pin'),node('N2',0,4),node('N3',4,6),node('N4',8,4),node('N5',8,0,'pin')],members:[mem('B1','N1','N2'),mem('B2','N2','N3'),mem('B3','N3','N4'),mem('B4','N5','N4')],loads:[dist('B2',Math.sqrt(20),-5,-10),dist('B3',Math.sqrt(20),-10,-5),point('P1','N2',15,0)]},
 multistorey:{nodes:[node('N1',0,0,'fixed'),node('N2',5,0,'fixed'),node('N3',10,0,'fixed'),node('N4',0,3.5),node('N5',5,3.5),node('N6',10,3.5),node('N7',0,7),node('N8',5,7),node('N9',10,7)],members:[
 ...[['N1','N4'],['N2','N5'],['N3','N6'],['N4','N7'],['N5','N8'],['N6','N9']].map(([i,j],k)=>({...mem('P'+(k+1),i,j),A:60,I:18000})),
 ...[['N4','N5'],['N5','N6'],['N7','N8'],['N8','N9']].map(([i,j],k)=>({...mem('V'+(k+1),i,j),A:45,I:12000}))
 ],loads:[dist('V1',5,-15),dist('V2',5,-10,-15),dist('V3',5,-8),dist('V4',5,-8),point('C1','N4',12,0),point('C2','N7',20,0)]}
};
