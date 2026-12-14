// A compact PDF writer for A4 pages rendered by the browser's canvas.
// JPEG pages are embedded as image XObjects; offsets are measured in bytes.
const encoder=new TextEncoder();
export function jpegPagesToPDF(pages,width=1240,height=1754){
 if(!pages.length)throw Error('El guion está vacío.');
 const parts=[],offsets=[0];let length=0;
 const push=v=>{const bytes=typeof v==='string'?encoder.encode(v):v;parts.push(bytes);length+=bytes.length;};
 const obj=(id,body,stream)=>{offsets[id]=length;push(id+' 0 obj\n'+body);if(stream){push('\nstream\n');push(stream);push('\nendstream');}push('\nendobj\n');};
 push('%PDF-1.4\n%StrucVerse\n');
 obj(1,'<< /Type /Catalog /Pages 2 0 R >>');
 obj(2,'<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>');
 for(const [i,jpeg] of pages.entries()){
  const page=3+i*3,image=page+1,content=page+2;
  obj(page,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 '+image+' 0 R >> >> /Contents '+content+' 0 R >>');
  obj(image,'<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpeg.length+' >>',jpeg);
  const commands=encoder.encode('q 595.28 0 0 841.89 0 0 cm /Im0 Do Q');
  obj(content,'<< /Length '+commands.length+' >>',commands);
 }
 const xref=length;push('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
 for(let i=1;i<offsets.length;i++)push(String(offsets[i]).padStart(10,'0')+' 00000 n \n');
 push('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
 return new Blob(parts,{type:'application/pdf'});
}
