export function el(tag, props={}, ...children) {
  const node = document.createElement(tag);
  for (const [key,value] of Object.entries(props)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2).toLowerCase(),value);
    else if (key !== 'list' && key in node) node[key] = value;
    else node.setAttribute(key,value);
  }
  for (const child of children.flat(Infinity)) {
    if (child!==null && child!==undefined) node.append(child);
  }
  return node;
}
export const fmt = new Intl.NumberFormat('ko-KR',{maximumFractionDigits:3});
const smallNumber = new Intl.NumberFormat('ko-KR',{maximumSignificantDigits:6});
export function n(value) {
  if (!Number.isFinite(value)) return '—';
  return value!==0 && Math.abs(value)<.001 ? smallNumber.format(value) : fmt.format(value);
}
export const button = (label,click,props={}) => el('button',{type:'button',onclick:click,...props},label);
export const section = (...content) => el('section',{className:'panel stack'},content);
export const row = (...content) => el('div',{className:'row'},content);
export const field = (label,input,hint) => el('label',{className:'field'},label,input,hint ? el('small',{},hint):null);
export const check = (label,checked,change) => el('label',{className:'check'},
  el('input',{type:'checkbox',checked,onchange:event=>change(event.target.checked)}),label);
export const number = (value,opts={}) => el('input',{type:'number',value:value??'',step:'any',min:0,max:1e60,...opts});
export function select(options,value,change,props={}) {
  const node=el('select',props,options.map(([key,label])=>el('option',{value:key},label)));
  node.value=value;
  if (change) node.addEventListener('change',()=>change(node.value));
  return node;
}
export const hero = (title,description) => el('header',{className:'hero'},el('h1',{},title),el('p',{},description));
export function download(name,value) {
  const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)+'\n'],{type:'application/json'}));
  const a=el('a',{href:url,download:name});
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
