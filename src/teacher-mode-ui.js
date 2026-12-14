import {TeacherMode} from './teacher-mode.mjs';
export function setupTeacherMode(app){
  const button=document.getElementById('teacher-mode-toggle');
  const dialog=document.getElementById('teacher-mode-dialog');
  const form=document.getElementById('teacher-mode-form');
  const input=document.getElementById('teacher-mode-password');
  const error=document.getElementById('teacher-mode-error');
  app.teacherMode=new TeacherMode(enabled=>{
    button.textContent=enabled?'Modo profesor: activo':'Modo profesor';
    button.setAttribute('aria-pressed',String(enabled));
    if(app.xrControls)app.xrControls.dirty=true;
  });
  const clear=()=>{input.value='';error.textContent='';};
  button.addEventListener('click',()=>{
    if(app.teacherMode.enabled){app.teacherMode.lock();return;}
    clear();dialog.showModal();input.focus();
  });
  form.addEventListener('submit',event=>{
    event.preventDefault();
    if(app.teacherMode.unlock(input.value)){clear();dialog.close();}
    else{error.textContent='Clave incorrecta.';input.select();}
  });
  document.getElementById('teacher-mode-cancel').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',clear);
  return app.teacherMode;
}
