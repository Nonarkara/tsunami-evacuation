import { useRef, useState } from 'react';
import { localTime } from './wave-data';

type Props = {
  th:boolean; now:number; falls:number; turns:number; lands:number;
  departure:number; contact?:number; slowed:number; moving:number;
  pause:()=>void; replay:(second:number)=>void; run:()=>void;
};

export function RehearsalGuide(p:Props) {
  const dialog=useRef<HTMLDialogElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const [sign,setSign]=useState(false);
  const [right,setRight]=useState(true);
  const [answer,setAnswer]=useState<boolean>();
  const t=(en:string,th:string)=>p.th?th:en;
  const min=Math.round((p.lands-p.falls)/60);
  const events:[number,string][]=[
    [p.falls,t('Sea begins to retreat','ทะเลเริ่มลด')],
    [p.turns,t('Sea starts rising again','น้ำเริ่มกลับมา')],
    [p.lands,t('Flooded land exceeds 0.02 km²','พื้นที่น้ำท่วมเกิน 0.02 ตร.กม.')]
  ];
  if(p.contact!==undefined) events.push([p.contact,t('First modeled contact · 10 cm','น้ำ 10 ซม. ถึงคนแรก')]);
  return <>
    <button ref={trigger} className="replay-clock" type="button" aria-haspopup="dialog"
      onClick={()=>{p.pause();setSign(false);setAnswer(undefined);dialog.current?.showModal()}}>
      <b data-rank="1">{localTime(p.now)}</b><em>{t('Time & signs','เวลาและป้าย')}</em>
    </button>
    <dialog className="replay-guide" ref={dialog} aria-labelledby="guide-title"
      onClose={()=>trigger.current?.focus({preventScroll:true})}>
      <header><h2 id="guide-title">{t('Khao Lak · 2004 replay','เขาหลัก · จำลองปี 2547')}</h2>
        <button type="button" onClick={()=>dialog.current?.close()} aria-label={t('Close','ปิด')}>×</button>
      </header>
      <div className="guide-switch">
        <button aria-pressed={!sign} onClick={()=>setSign(false)}>{t('Model time','เวลาจำลอง')}</button>
        <button aria-pressed={sign} onClick={()=>setSign(true)}>{t('Read a sign','ฝึกอ่านป้าย')}</button>
      </div>
      {sign ? <section>
        <p>{t('In this exercise the crowd goes the other way. Which way does the example sign point?', 'ตัวอย่างฝึกเท่านั้น ฝูงชนไปอีกทาง ป้ายอพยพนี้ชี้ไปทางไหน')}</p>
        <div className="guide-sign">
          <svg viewBox="0 0 100 60" role="img" aria-label={right?t('Arrow points right','ลูกศรชี้ขวา'):t('Arrow points left','ลูกศรชี้ซ้าย')}>
            <path transform={right?'':'translate(100 0) scale(-1 1)'} fill="currentColor" d="M6 22H53V3L94 30 53 57V38H6Z"/>
          </svg>
          <div><strong lang="th">เส้นทางอพยพสึนามิ</strong><br/><strong lang="en">Tsunami evacuation route</strong></div>
        </div>
        <div className="guide-switch">{[false,true].map(dir=><button key={String(dir)} aria-pressed={answer===dir} onClick={()=>setAnswer(dir)}>{dir?t('Right','ขวา'):t('Left','ซ้าย')}</button>)}</div>
        <p role="status">{answer===undefined?'':answer===right?t('Correct. Look for the next posted arrow.','ถูกต้อง มองหาลูกศรบนป้ายถัดไป'):t('Look again at the pointed end of the arrow.','ลองดูปลายลูกศรอีกครั้ง')}</p>
        <button onClick={()=>{setRight(!right);setAnswer(undefined)}}>{t('Change sign','เปลี่ยนป้าย')}</button>
        <p>{t('Model routes agree with 16 of 22 DDPM arrows. In an evacuation, follow local officials and posted tsunami routes. A sudden sea retreat is a warning to move inland and uphill immediately.','เส้นทางจำลองตรงกับลูกศร ปภ. 16 จาก 22 จุด เมื่ออพยพ ให้ทำตามเจ้าหน้าที่และป้ายเส้นทางอพยพสึนามิ หากทะเลลดผิดปกติให้รีบเข้าฝั่งไปยังที่สูงทันที')}</p>
      </section> : <section>
        <p>{t(`About ${min} minutes separate the offshore drop and the mapped flood threshold in this reconstruction. This is not time you can count on. Never wait for the sea to recede.`,`ในแบบจำลองนี้ น้ำทะเลลดนอกฝั่งก่อนน้ำท่วมถึงเกณฑ์บนแผนที่ประมาณ ${min} นาที ใช้เป็นเวลาหนีจริงไม่ได้ อย่ารอให้น้ำลด`)}</p>
        <p>{t('Play from a model frame · Thai time','เล่นจากช่วงจำลอง · เวลาไทย')}</p>
        {events.map(([at,label])=><button key={label} className="guide-jump" onClick={()=>{dialog.current?.close();p.replay(at)}}><strong>{localTime(at)}</strong>{label}</button>)}
        <p>{p.moving===0?t(`Departures start at ${localTime(p.departure)}. Nobody is on the route at this frame.`,`เริ่มออกเวลา ${localTime(p.departure)} ช่วงนี้ไม่มีคนบนเส้นทาง`):t(`Departures start at ${localTime(p.departure)}. At ${localTime(p.now)}, crowding slows ${p.slowed} of ${p.moving} people on the route.`,`เริ่มออกเวลา ${localTime(p.departure)} ณ เวลา ${localTime(p.now)} ความแออัดทำให้ ${p.slowed} จาก ${p.moving} คนบนเส้นทางช้าลง`)}</p>
        <button className="guide-run" onClick={()=>{dialog.current?.close();p.run()}}>{t('Street demo · 30 min delay · 3 m/s','ลองวิ่งบนถนน · ช้า 30 นาที · 3 ม./วินาที')}</button>
      </section>}
    </dialog>
  </>;
}
