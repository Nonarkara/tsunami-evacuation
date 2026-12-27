import {manualLanguage} from './manual-content';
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
    const perPage=parseInt(getComputedStyle(body).columnCount,10)||1;
    // How many pages the content needs.
    //
    // The count cannot be read from the layout it measures: the turner takes
    // 40px away from the window while it is showing, the window's height
    // decides how the content fragments into columns, the columns decide the
    // count, and a one-page flow is laid out as one stretched column instead
    // of a fragmented one. Read that loop and the flow settles on one page
    // with the rest of the text clipped where no turner can reach it, or
    // flips between the two states while the renderer works itself out.
    //
    // So the count is measured against one fixed height — the height a column
    // holds while the turner is showing — and in the layout a many-page flow
    // uses: the content block, the one-page stretch rules set aside. What the
    // browser then fragments is what the reader will turn through, waste and
    // all: a block that may not be split leaves a gap in one column and needs
    // another, which arithmetic on the content's height cannot see.
    //
    // The measurement touches no style that outlives it, so it cannot wake
    // the observer that asked for it.
    const styles=getComputedStyle(box);
    const turner=parseFloat(styles.getPropertyValue('--flow-turner'))||0;
    const gap=parseFloat(styles.getPropertyValue('--flow-gap'))||0;
    // A flow whose content scrolls in one piece has no pages to count.
    const bodyStyle=getComputedStyle(body);
    const paged=bodyStyle.height!=='auto';
    // The shortest column the content may be cut into. Below this a column
    // holds no block at all and the browser fragments forever, so the flow
    // keeps one block's height in every column.
    const minColumn=parseFloat(bodyStyle.minHeight)||0;
    // A window with no height has no page to count.
    if(paged&&box.clientHeight<minColumn)return;
    let count;
    if(paged){
      const flow=box.parentElement;
      const turnerUp=flow?.getAttribute('data-pages')!=='1';
      const flowHeight=box.clientHeight+(turnerUp?turner+gap:0);
      const columnHeight=Math.max(minColumn,flowHeight-turner-gap);
      const previousDisplay=body.style.display,previousHeight=body.style.height;
      const previousPages=flow?.getAttribute('data-pages');
      if(flow)flow.removeAttribute('data-pages');
      body.style.display='block';
      body.style.height=`${columnHeight}px`;
      const columnGap=parseFloat(getComputedStyle(body).columnGap)||24;
      // Columns the browser makes at the reference height, then pages of
      // perPage columns each. With one column per page this is the count
      // itself; with two or three it keeps the measurement on the same fixed
      // reference instead of reading the fragmented layout it is deciding.
      const columns=Math.max(1,Math.round((body.scrollWidth+columnGap)/((body.clientWidth+columnGap)/perPage)));
      body.style.height=previousHeight;
      body.style.display=previousDisplay;
      if(flow&&previousPages)flow.setAttribute('data-pages',previousPages);
      count=Math.max(1,Math.ceil(columns/perPage));
    } else {
      // A flow of several columns reports the columns the browser has made.
      count=Math.max(1,Math.round((body.scrollWidth+24)/step));
    }
    setStride(step);setTotal(count);setPage(p=>Math.min(p,count-1));
  },[]);
  useLayoutEffect(()=>{
    const box=host.current,body=content.current;if(!box||!body)return;
    const observer=new ResizeObserver(measure);observer.observe(box);
    // Charts size themselves after layout; watch them so a late height change re-counts pages.
    const watchCharts=()=>body.querySelectorAll('.viz').forEach(el=>observer.observe(el));watchCharts();
    const mutation=new MutationObserver(()=>{watchCharts();requestAnimationFrame(measure);});
    mutation.observe(body,{subtree:true,childList:true,attributes:true,attributeFilter:['open','hidden','height','width']});
    // A resize is counted the moment the window changes, not only when the
    // browser's rendering steps get round to it: under load those steps can be
    // seconds behind, and until the count catches up the turner offers a page
    // that holds nothing.
    window.addEventListener('resize',measure);
    document.fonts.ready.then(measure);measure();
    // ponytail: late layout (map/terrain load) can move columns without any observable resize; two cheap re-counts cover it.
    const late=[1500,5000].map(ms=>setTimeout(measure,ms));
    return()=>{observer.disconnect();mutation.disconnect();window.removeEventListener('resize',measure);late.forEach(clearTimeout);};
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
  const th=manualLanguage(location.search,navigator.language)==='th';
  return <div className={`paged-flow ${className}`} {...(th ? { lang: 'th' } : { lang: 'en' })} data-pages={total} aria-label={label}>
    <div className="flow-window" ref={host} onFocusCapture={e=>reveal(e.target)} onClickCapture={e=>{
      const anchor=(e.target as Element).closest('a[href^="#"]');
      const id=anchor?.getAttribute('href')?.slice(1),target=id?document.getElementById(id):null;
      if(target&&content.current?.contains(target)){e.preventDefault();e.stopPropagation();reveal(target);target.setAttribute('tabindex','-1');(target as HTMLElement).focus({preventScroll:true});history.replaceState(null,'',`#${id}`);}
    }}>
      <div className="flow-content" ref={content} style={{transform:`translateX(${-page*stride}px)`}}>{children}</div>
    </div>
    <nav className="page-turner" aria-label={`${label} navigation`}>
      <button disabled={page===0} onClick={()=>setPage(p=>p-1)} aria-label="Previous page / หน้าก่อน"><span className="turn-arrow" aria-hidden="true">←</span> <span>{th?'ก่อนหน้า':'Previous'}</span></button>
      {outline.length>1&&<select className="page-jump" aria-label={`${label}: jump to section`} value="" onChange={e=>{
        const target=content.current?flowHeadings(content.current)[Number(e.target.value)]:undefined;
        if(target){reveal(target);target.setAttribute('tabindex','-1');(target as HTMLElement).focus({preventScroll:true});}
      }}><option value="">{th?'หัวข้อ':'Sections'}</option>{outline.map((title,i)=><option key={JSON.stringify([title, outline.slice(0,i).filter(name=>name===title).length])} value={i}>{title}</option>)}</select>}
      <span aria-live="polite">{page+1} / {total}</span>
      <button disabled={page>=total-1} onClick={()=>setPage(p=>p+1)} aria-label="Next page / หน้าถัดไป"><span>{th?'ถัดไป':'Next'}</span> <span className="turn-arrow" aria-hidden="true">→</span></button>
    </nav>
  </div>;
}
