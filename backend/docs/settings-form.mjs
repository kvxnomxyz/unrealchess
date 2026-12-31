// Reference for Claude: render the published schema in the existing frontend.
// No dependencies and no secrets. Caller supplies trusted schema from UnrealChess API.
// This returns UI controls and a create-game payload builder; style with the existing CSS.
export function renderGameSettings(container,schema,{onChange=()=>{}}={}){
 container.replaceChildren();const records=new Map();
 function element(tag,text){const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;}
 const controls=element('div');controls.className='game-settings';container.append(controls);
 for(const field of schema.fields){
  const group=element('div');group.className='game-setting';controls.append(group);
  let read;
  if(field.type==='color-integer-map'){
   group.append(element('p',field.label));const inputs={};
   for(const color of field.colors){const label=element('label',color+' '),input=element('input');input.type='number';input.min=String(field.min);input.max=String(field.max);input.step='1';input.placeholder='Default';label.append(input);group.append(label);inputs[color]=input;}
   read=()=>Object.fromEntries(Object.entries(inputs).filter(([,n])=>n.value!=='').map(([c,n])=>[c,Number(n.value)]));
  }else{
   const label=element('label',field.label+' '),input=element(field.type==='select'?'select':'input');label.append(input);group.append(label);
   if(field.type==='select'){for(const value of field.options){const option=element('option',value);option.value=value;input.append(option);}input.value=String(field.default);}
   else if(field.type==='boolean'){input.type='checkbox';input.checked=field.default===true;}
   else {input.type='number';input.min=String(field.min);input.max=String(field.max);input.step='1';if(field.default!==null)input.value=String(field.default);else input.placeholder=field.placeholder||'Random';if(field.required)input.required=true;}
   read=()=>field.type==='boolean'?input.checked:field.type==='select'?input.value:field.type==='nullable-integer'&&input.value===''?null:Number(input.value);
  }
  records.set(field.key,{field,group,read});
 }
 let fen=null;
 if(schema.customFen){const label=element('label','Custom FEN (optional) ');fen=element('input');fen.type='text';fen.maxLength=300;fen.placeholder='Default starting position';label.append(fen);controls.append(label);}
 function values(){return Object.fromEntries([...records].map(([key,{read}])=>[key,read()]));}
 function refresh(){const v=values();for(const {field,group} of records.values())group.hidden=!!field.showWhen&&!Object.entries(field.showWhen).every(([k,x])=>v[k]===x);onChange(v);}
 controls.addEventListener('change',refresh);refresh();
 return {getSettings:values,getCreatePayload(){const settings=values(),custom=fen?.value.trim();return {mode:schema.mode,kind:schema.kind,settings,...(custom?{fen:custom}:{})};},destroy(){controls.remove();}};
}
