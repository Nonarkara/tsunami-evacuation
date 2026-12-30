import { cycleDialogFocus } from './dialog-focus';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { PagedFlow } from './PagedFlow';

export function ReadingDialog({title,children,className='',language,triggerLabel,compact=false,hashPrefix}:{title:string;children:ReactNode;className?:string;language?:'en'|'th';triggerLabel?:ReactNode;compact?:boolean;hashPrefix?:string}) {
  const dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null),id=useId();
  useEffect(()=>{
    function trap(event:KeyboardEvent){
      const element=dialog.current;
      if(element)cycleDialogFocus(element,event);
    }
    document.addEventListener('keydown',trap,true);
    return()=>document.removeEventListener('keydown',trap,true);
  },[]);
  const hashOpener=useRef<HTMLElement|null>(null);
  const openedByHash=useRef(false);
  useEffect(()=>{
    const prefix=hashPrefix??'';
    if(!prefix)return;
    function openSection(){
      const element=dialog.current;
      const hash=location.hash.slice(1);
      if(!element)return;
      if(!hash.startsWith(prefix)){
        if(openedByHash.current&&element.open)element.close();
        return;
      }
      const section=element.querySelector(`#${CSS.escape(hash)}`);
      const heading=section?.querySelector<HTMLElement>(':scope > h3');
      if(!heading)return;
      if(!element.open)element.showModal();
      openedByHash.current=true;
      heading.tabIndex=-1;
      heading.focus({preventScroll:true});
      section?.scrollIntoView({block:'nearest'});
    }
    function recordOpener(event:MouseEvent){
      if(event.defaultPrevented||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
      if(!(event.target instanceof Element))return;
      const link=event.target.closest<HTMLAnchorElement>('a[href^="#"]');
      if(link?.hash.slice(1).startsWith(prefix))hashOpener.current=link;
    }
    openSection();
    document.addEventListener('click',recordOpener);
    window.addEventListener('hashchange',openSection);
    return()=>{
      document.removeEventListener('click',recordOpener);
      window.removeEventListener('hashchange',openSection);
    };
  },[hashPrefix]);
  return <><button ref={trigger} type="button" className={`reading-trigger ${className}`} aria-haspopup="dialog" aria-label={title} title={title} onClick={()=>{dialog.current?.showModal();dialog.current?.querySelector<HTMLButtonElement>('.reading-close')?.focus({preventScroll:true});}}>{triggerLabel??title}</button>{createPortal(
    <dialog ref={dialog} className={`reading-dialog${compact?' compact-reading':''}`} {...((language ?? document.documentElement.lang) === 'th' ? { lang: 'th' } : { lang: 'en' })} aria-labelledby={id} onClose={()=>{
      if(openedByHash.current&&hashPrefix&&location.hash.slice(1).startsWith(hashPrefix))history.replaceState(null,'','#research');
      (hashOpener.current??trigger.current)?.focus({preventScroll:true});
      hashOpener.current=null;
      openedByHash.current=false;
    }}>
      <header><h2 id={id}>{title}</h2><button autoFocus className="reading-close" aria-label="Close reading / ปิด" onClick={()=>dialog.current?.close()}>×</button></header>
      <PagedFlow label={title}>{children}</PagedFlow>
    </dialog>,document.body)}</>;
}
