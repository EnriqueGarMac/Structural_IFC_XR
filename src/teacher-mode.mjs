// This is a classroom debug gate, not server-side authentication.
export class TeacherMode{
  constructor(onChange=()=>{}){this.enabled=false;this.onChange=onChange;}
  unlock(password){
    if(password!=='profe12345')return false;
    this.enabled=true;this.onChange(true);return true;
  }
  lock(){this.enabled=false;this.onChange(false);}
}
