// Keep the base64 JSON request comfortably below the mail endpoint limit.
export const MAIL_MAX_BYTES=3200000;
export const MAIL_TARGET_BYTES=2800000;
export const MAIL_PDF_PROFILES=Object.freeze([
 [.82,1.5],[.74,1.25],[.64,1.1],[.57,1],[.49,.9],[.42,.8],[.36,.7],[.30,.6]
]);
export async function fitMailPDF(build,otherBytes=0){
 const budget=MAIL_TARGET_BYTES-otherBytes;
 if(!(budget>0))throw Error('Las tablas superan el límite de envío.');
 let pdf;
 for(const [quality,scale] of MAIL_PDF_PROFILES){
  pdf=await build({quality,scale});
  if(pdf?.size<=budget)return pdf;
 }
 // Use the hard limit only if the conservative margin cannot be met.
 if(pdf?.size+otherBytes<=MAIL_MAX_BYTES)return pdf;
 throw Error('El PDF sigue superando el límite de correo. Descarga el guion desde el navegador.');
}
export const registeredMail=record=>Boolean(record?.email&&!record.email.endsWith('.invalid'));
export const mailAlreadySent=(record,kind)=>Boolean(record?.mailSent?.[kind]);
export function markMailSent(record,kind){
 if(record&&(kind==='tables'||kind==='report'))(record.mailSent??={})[kind]=true;
}
export function tablesGate(record,large){
 return registeredMail(record)&&large?.stage==='parameterReview'&&large.tablesReady&&!mailAlreadySent(record,'tables');
}

// The intermediate CSV excludes displacement answers; final results require both answers.
export function practiceDownloadAccess(record,large){
 const tables=Boolean(record&&large?.tablesReady&&['parameterReview','answerZ','answerX','complete'].includes(large.stage));
 return {tables,final:tables&&large.stage==='complete'&&Boolean(large.done)};
}

export function practiceReportControls(record,large,{teacher=false}={}){
 const {tables,final}=practiceDownloadAccess(record,large),mail=registeredMail(record);
 return {
  csv:tables,pdf:final,nodes:final,share:final,
  mailTables:tables&&!final&&mail&&!mailAlreadySent(record,'tables'),
  mailReport:final&&mail&&!mailAlreadySent(record,'report'),
  mailTest:final&&mail&&teacher,
  directCSV:tables&&!final&&!mail
 };
}
