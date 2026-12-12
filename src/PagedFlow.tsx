import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/** Off-page columns still have layout rectangles; hidden tasks and closed topics do not. */
function flowHeadings(body:HTMLElement) {
  return Array.from(body.querySelectorAll<HTMLElement>('h2,h3,summary')).filter(element=>{
    if(element.closest('[hidden]'))return false;
    for(let details=element.parentElement?.closest('details');details;details=details.parentElement?.closest('details')){
      if(!details.open&&element!==details.querySelector(':scope > summary'))return false;
    }
    return Array.from(element.getClientRects()).some(rect=>rect.width>0&&rect.height>0);
  });
}

/** Fixed-height reading pages. Content fragments into columns; controls turn pages, never shrink text. */
export function PagedFlow({children,label='Reading pages',className=''}:{children:ReactNode;label?:string;className?:string}) {
  const host=useRef<HTMLDivElement>(null), content=useRef<HTMLDivElement>(null);
  const [outline,setOutline]=useState<string[]>([]);
  const [page,setPage]=useState(0),[total,setTotal]=useState(1),[stride,setStride]=useState(1);
  const measure=useCallback(()=>{
    const box=host.current, body=content.current;if(!box||!body||box.clientWidth===0)return;
    const titles=flowHeadings(body).map(el=>el.textContent?.trim()??'');
    setOutline(old=>JSON.stringify(old)===JSON.stringify(titles)?old:titles);
    const step=box.clientWidth+24;
    // Measure natural column flow independently of the optional single-page chart stretch.
    const previousDisplay=body.style.display;
    if(getComputedStyle(body).display==='flex')body.style.display='block';
    // How many columns the content needs. A single-column flow is measured by
    // height: the content's height divided by the column height. The width of
    // a fragmented layout cannot be used — the number of pages decides how
    // tall the window is, the window's height decides how the content
    // fragments, and the fragments decide the number of pages. Read that loop
    // and the layout flips between two states forever, the app never settles,
    // and the renderer spins until it runs out of memory. The height is
    // measured without touching the layout, so the measurement cannot wake
    // the observer that asked for it.
    const perPage=parseInt(getComputedStyle(body).columnCount,10)||1;
    const columnHeight=Math.max(1,body.clientHeight);
    // The columns are exact: N columns of width W with gap G measure N*(W+G)-G.
    // Rounding the remainder to the nearest column, rather than up, keeps a
    // sub-pixel overflow from inventing a blank page at the end.
    const count=perPage===1
      ? Math.max(1,Math.ceil(body.scrollHeight/columnHeight))
      : Math.max(1,Math.round((body.scrollWidth+24)/step));
    body.style.display=previousDisplay;
    setStride(step);setTotal(count);setPage(p=>Math.min(p,count-1));
  },[]);
  useLayoutEffect(()=>{
    const box=host.current,body=content.current;if(!box||!body)return;
    const observer=new ResizeObserver(measure);observer.observe(box);
    // Charts size themselves after layout; watch them so a late height change re-counts pages.
    const watchCharts=()=>body.querySelectorAll('.viz').forEach(el=>observer.observe(el));watchCharts();
    const mutation=new MutationObserver(()=>{watchCharts();requestAnimationFrame(measure);});
    mutation.observe(body,{subtree:true,childList:true,attributes:true,attributeFilter:['open','hidden','height','width']});
    document.fonts.ready.then(measure);measure();
    // ponytail: late layout (map/terrain load) can move columns without any observable resize; two cheap re-counts cover it.
    const late=[1500,5000].map(ms=>setTimeout(measure,ms));
    return()=>{observer.disconnect();mutation.disconnect();late.forEach(clearTimeout);};
  },[measure]);
  useLayoutEffect(measure,[children,measure]);
  function reveal(target:Element){
    const box=host.current;if(!box)return;
    const x=target.getBoundingClientRect().left-box.getBoundingClientRect().left+page*stride;
    setPage(Math.max(0,Math.min(total-1,Math.floor((x+1)/stride))));
  }
  useEffect(()=>{
    const hash=location.hash.slice(1);
    const target=hash?content.current?.querySelector(`#${CSS.escape(hash)}`):null;
    if(target&&target.getClientRects().length)reveal(target);
  // Re-evaluate a deep link after columns are measured, not after each page turn.
  },[total,stride]);
  return <div className={`paged-flow ${className}`} data-pages={total} aria-label={label}>
    <div className="flow-window" ref={host} onFocusCapture={e=>reveal(e.target)} onClickCapture={e=>{
      const anchor=(e.target as Element).closest('a[href^="#"]');
      const id=anchor?.getAttribute('href')?.slice(1),target=id?document.getElementById(id):null;
      if(target&&content.current?.contains(target)){e.preventDefault();e.stopPropagation();reveal(target);target.setAttribute('tabindex','-1');(target as HTMLElement).focus({preventScroll:true});history.replaceState(null,'',`#${id}`);}
    }}>
      <div className="flow-content" ref={content} style={{transform:`translateX(${-page*stride}px)`}}>{children}</div>
    </div>
    <nav className="page-turner" aria-label={`${label} navigation`}>
      <button disabled={page===0} onClick={()=>setPage(p=>p-1)} aria-label="Previous page / หน้าก่อน">← <span>Previous / ก่อน</span></button>
      {outline.length>1&&<select className="page-jump" aria-label={`${label}: jump to section`} value="" onChange={e=>{
        const target=content.current?flowHeadings(content.current)[Number(e.target.value)]:undefined;
        if(target){reveal(target);target.setAttribute('tabindex','-1');(target as HTMLElement).focus({preventScroll:true});}
      }}><option value="">Sections / หัวข้อ</option>{outline.map((title,i)=><option key={i} value={i}>{title}</option>)}</select>}
      <span aria-live="polite">{page+1} / {total}</span>
      <button disabled={page>=total-1} onClick={()=>setPage(p=>p+1)} aria-label="Next page / หน้าถัดไป"><span>Next / ถัดไป</span> →</button>
    </nav>
  </div>;
}
