// A small HTML fixture for event-driven workspace tests. Layout and selection
// still require a real browser; parse5 supplies the actual rendered tree here.
import {parseFragment,serialize} from 'parse5';

export function workspaceHost() {
  const root=parseFragment(''),wrappers=new WeakMap();
  function wrap(node) {
    if(!node)return null;
    if(wrappers.has(node))return wrappers.get(node);
    const attr=name=>node.attrs?.find(a=>a.name===name)?.value;
    const setAttr=(name,value)=>{node.attrs??=[];const prior=node.attrs.find(a=>a.name===name);if(prior)prior.value=String(value);else node.attrs.push({name,value:String(value)});};
    const listeners=new Map();
    const match=selector=>selector.split(',').some(s=>{
      s=s.trim();const tag=s.match(/^[\w-]+/),attrs=[...s.matchAll(/\[([\w-]+)(?:=["']?([^\]"']*)["']?)?\]/g)],classes=[...s.matchAll(/\.([\w-]+)/g)];
      return (!tag||node.tagName===tag[0])&&attrs.every(([,name,value])=>attr(name)!==undefined&&(value===undefined||attr(name)===value))&&classes.every(([,name])=>(attr('class')||'').split(/\s+/).includes(name));
    });
    const self={
      dataset:new Proxy({}, {get:(_,key)=>attr('data-'+String(key).replace(/[A-Z]/g,m=>'-'+m.toLowerCase())),set:(_,key,value)=>{setAttr('data-'+String(key).replace(/[A-Z]/g,m=>'-'+m.toLowerCase()),value);return true;}}),
      get isConnected(){for(let n=node;n;n=n.parentNode)if(n===root)return true;return false;},
      get innerHTML(){return serialize(node);},set innerHTML(html){for(const child of node.childNodes||[])child.parentNode=null;node.childNodes=parseFragment(String(html)).childNodes;for(const child of node.childNodes)child.parentNode=node;},
      get textContent(){return node.nodeName==='#text'?node.value:(node.childNodes||[]).map(c=>wrap(c).textContent).join('');},set textContent(value){self.innerHTML='';node.childNodes=[{nodeName:'#text',value:String(value),parentNode:node}];},
      get name(){return attr('name')||'';},get type(){return attr('type')||'';},
      get value(){return self._value??(node.tagName==='textarea'?self.textContent:attr('value')??'');},set value(value){self._value=String(value);},
      get disabled(){return self._disabled??(attr('disabled')!==undefined);},set disabled(value){self._disabled=value;},
      querySelectorAll(selector){const found=[];function visit(n){for(const child of n.childNodes||[]){if(child.tagName&&wrap(child).matches(selector))found.push(wrap(child));visit(child);}}visit(node);return found;},
      querySelector(selector){return self.querySelectorAll(selector)[0]||null;},
      matches:match,closest(selector){for(let n=node;n;n=n.parentNode)if(wrap(n).matches(selector))return wrap(n);return null;},
      get elements(){const all=self.querySelectorAll('input,textarea,select');return Object.assign(all,{namedItem:name=>all.find(el=>el.name===name)});},
      addEventListener(name,fn){const list=listeners.get(name)||[];list.push(fn);listeners.set(name,list);},
      async dispatch(name,target,extra={}){const event={target,preventDefault(){},stopPropagation(){},...extra};for(const fn of listeners.get(name)||[])await fn(event);if(self['on'+name])await self['on'+name](event);},
      setAttribute:setAttr,getAttribute:attr,hasAttribute:name=>attr(name)!==undefined,
      replaceChildren(){self.innerHTML='';},focus(){},scrollIntoView(){},setSelectionRange(start,end){self.selectionStart=start;self.selectionEnd=end;},
    };
    wrappers.set(node,self);return self;
  }
  return wrap(root);
}

export class WorkspaceFormData {
  constructor(form){this.values=form.elements.filter(el=>el.name&&!el.disabled).map(el=>[el.name,el.value]);}
  [Symbol.iterator](){return this.values[Symbol.iterator]();}
  get(name){return this.values.find(([key])=>key===name)?.[1]??null;}
}
