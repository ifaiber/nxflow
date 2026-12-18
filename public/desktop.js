export function ask(message,initial='',password=false){
 return new Promise(resolve=>{
  const dialog=document.createElement('dialog');dialog.className='nx-dialog';
  const form=document.createElement('form');form.method='dialog';
  const label=document.createElement('label');label.textContent=message;
  const input=document.createElement('input');input.value=initial;input.type=password?'password':'text';input.required=true;
  const buttons=document.createElement('div');buttons.className='dialog-actions';
  for(const [text,value] of [['Cancelar','cancel'],['Aceptar','accept']]){const b=document.createElement('button');b.value=value;b.type=value==='cancel'?'button':'submit';b.textContent=text;b.className=value==='accept'?'primary':'outline';if(value==='cancel')b.onclick=()=>dialog.close('cancel');buttons.append(b);}
  label.append(input);form.append(label,buttons);dialog.append(form);document.body.append(dialog);
  form.addEventListener('submit',e=>{e.preventDefault();if(input.value.trim())dialog.close('accept');});
  dialog.addEventListener('close',()=>{const result=dialog.returnValue==='accept'?input.value.trim():null;dialog.remove();resolve(result);},{once:true});
  dialog.showModal();input.select();
 });
}
export function confirmAction(message){
 return new Promise(resolve=>{
  const dialog=document.createElement('dialog');dialog.className='nx-dialog';
  const p=document.createElement('p');p.textContent=message;
  const buttons=document.createElement('div');buttons.className='dialog-actions';
  for(const [label,value] of [['Cancelar','cancel'],['Aceptar','accept']]){const b=document.createElement('button');b.textContent=label;b.type='button';b.className=value==='accept'?'primary':'outline';b.onclick=()=>dialog.close(value);buttons.append(b);}
  dialog.append(p,buttons);document.body.append(dialog);
  dialog.addEventListener('close',()=>{const ok=dialog.returnValue==='accept';dialog.remove();resolve(ok);},{once:true});dialog.showModal();
 });
}
export function chooseExport(){
 return new Promise(resolve=>{
  const dialog=document.createElement('dialog');dialog.className='nx-dialog';
  const title=document.createElement('h3');title.textContent='Exportar JSON';
  const description=document.createElement('p');description.textContent='Los secretos solo se incluyen si eliges exportarlos. El archivo con secretos contiene credenciales en texto plano. Las credenciales escritas directamente en peticiones también pueden estar presentes.';
  const buttons=document.createElement('div');buttons.className='dialog-actions export-actions';
  for(const [label,value] of [['Cancelar','cancel'],['Sin secretos','redacted'],['Incluir secretos','secrets']]){const b=document.createElement('button');b.textContent=label;b.type='button';b.className=value==='redacted'?'primary':'outline';b.onclick=()=>dialog.close(value);buttons.append(b);}
  dialog.append(title,description,buttons);document.body.append(dialog);
  dialog.addEventListener('close',()=>{const result=dialog.returnValue==='secrets'?true:dialog.returnValue==='redacted'?false:null;dialog.remove();resolve(result);},{once:true});dialog.showModal();
 });
}

