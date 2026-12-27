import { classroomFromSearch, classroomScenario, classroomLink, classroomRunCode } from './classroom';
import { useState } from 'react';
import { validateDrill } from './research';
import { parseDrillArchive, type DrillRecord } from './drill-log';
import { EvacuationGuide } from './EvacuationGuide';
import { StackBar } from './charts';
import type { ManualLanguage } from './manual-content';

const drillStorageKey = 'soonami-drills-v1';

function readArchive() {
  const raw = localStorage.getItem(drillStorageKey);
  return raw ? parseDrillArchive(JSON.parse(raw)) : { records: [], invalid: 0 };
}

// Keep even duplicate legacy records distinct when a neighbouring row is removed.
const recordKeys = new WeakMap<DrillRecord, number>();
let sequence = 0;
function recordKey(record: DrillRecord) {
  if (!recordKeys.has(record)) recordKeys.set(record, ++sequence);
  return recordKeys.get(record);
}

export function Drill({language}:{language:ManualLanguage}) {
  const t=(en:string,th:string)=>language==='th'?th:en;
  const [draft,setDraft]=useState({participants:'',reached:'',assisted:'',minutes:''});
  const [route,setRoute]=useState(''),[review,setReview]=useState(''),[message,setMessage]=useState('');
  const [owner, setOwner] = useState('');
  const [retest, setRetest] = useState('');
  const reference = classroomFromSearch(location.search);
  const classroomDrill = reference.guided && !reference.invalid;
  const [archive,setArchive]=useState(()=>{
    try {return readArchive();}
    catch{return{records:[],invalid:1};}
  });
  const counts={participants:Number(draft.participants),reached:Number(draft.reached),assisted:Number(draft.assisted),minutes:Number(draft.minutes)};
  const complete=Object.values(draft).every(v=>v.trim()!=='');
  const valid=complete&&validateDrill(counts)&&counts.participants<=5000&&counts.minutes<=180;
  const missing=valid?counts.participants-counts.reached:null;
  function record(): DrillRecord {
    return {
      ...counts, route, review, recordedAt: new Date().toISOString(),
      ...(classroomDrill ? { scenario: classroomScenario(reference.settings) } : {}),
      ...(classroomDrill && reference.run ? { scenarioRun: classroomRunCode(reference.run) } : {}),
      ...(owner.trim() ? { owner: owner.trim() } : {}),
      ...(retest ? { retest } : {}),
    };
  }
  function exportDebrief() {
    const drill = record();
    const lines = [
      'Drill debrief / สรุปผลการซ้อม',
      drill.scenario ? `Classroom reference / บทเรียนอ้างอิง · ${drill.scenario}` : '',
      classroomDrill && reference.run ? `Modeled settings / ค่าจำลอง · ${reference.run.count} people · ${reference.run.walk} m/s · ${reference.run.runShare * 100}% run · ${reference.run.slowShare * 100}% slower · slopes ${reference.run.hills ? 'on' : 'off'} · ${reference.run.width} m · +${reference.run.delay} s · approach ${reference.run.route + 1}` : '',
      classroomDrill ? `Replay reference / เปิดแบบฝึกอ้างอิง · ${new URL(classroomLink(language,'explore',reference.settings),location.href)}` : '',
      `Route / เส้นทาง · ${drill.route || '—'}`,
      `Counted / ตรวจนับ · ${drill.reached}/${drill.participants}`,
      `Outstanding / ยังนับไม่ครบ · ${drill.participants - drill.reached}`,
      `Assisted / ได้รับความช่วยเหลือ · ${drill.assisted}`,
      `Observed minutes / นาทีที่สังเกต · ${drill.minutes}`,
      `Constraint / อุปสรรค · ${drill.review || '—'}`,
      `Action owner / ผู้รับผิดชอบ · ${drill.owner || '—'}`,
      `Retest date / วันซ้อมซ้ำ · ${drill.retest || '—'}`,
    ];
    download(lines.filter(Boolean).join('\n'), 'soonami-drill-debrief.txt', 'text/plain;charset=utf-8');
  }
  function download(body: string, filename: string, type: string) {
    const url = URL.createObjectURL(new Blob([body], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function exportRecords(records:DrillRecord[]){
    download(JSON.stringify(records, null, 2), 'soonami-drill-records.json', 'application/json');
  }
  function save(){
    if(!valid||archive.invalid)return;
    try {
      const latest = readArchive();
      if (latest.invalid) {
        setArchive(latest);
        return;
      }
      const records = [record(), ...latest.records];
      localStorage.setItem(drillStorageKey, JSON.stringify(records));
      setArchive({records, invalid:0});
      setMessage(t('Saved on this device.','บันทึกในอุปกรณ์นี้แล้ว'));
    } catch {
      setMessage(t('Storage unavailable. Export the current record instead; your entries remain.','พื้นที่จัดเก็บไม่พร้อม ส่งออกบันทึกปัจจุบันแทน ข้อมูลที่กรอกยังอยู่'));
    }
  }

  function removeSavedRecord(saved: DrillRecord) {
    if (!window.confirm(t('Remove this saved drill record from this device?','ลบบันทึกการซ้อมรายการนี้ออกจากอุปกรณ์หรือไม่'))) return;
    try {
      const latest = readArchive();
      if (latest.invalid) {
        setArchive(latest);
        return;
      }
      const serialized = JSON.stringify(parseDrillArchive([saved]).records[0]);
      const index = latest.records.findIndex(item => JSON.stringify(item) === serialized);
      if (index < 0) {
        setArchive(latest);
        setMessage(t('This record is already absent.','ไม่มีบันทึกรายการนี้แล้ว'));
        return;
      }
      const records = latest.records.filter((_, i) => i !== index);
      if (records.length) localStorage.setItem(drillStorageKey, JSON.stringify(records));
      else localStorage.removeItem(drillStorageKey);
      setArchive({records, invalid:0});
      setMessage(t('Saved record removed.','ลบบันทึกรายการนี้แล้ว'));
    } catch {
      setMessage(t('Could not remove the saved record.','ลบบันทึกรายการนี้ไม่ได้'));
    }
  }
  return <article className="drill-workspace" {...(language === 'th' ? { lang: 'th' } : { lang: 'en' })}>
    <header className="task-heading"><h1>{t('Review an evacuation drill','ทบทวนการซ้อมอพยพ')}</h1><p>{t('Record what happened on a locally agreed route. Reconcile people before comparing times.','บันทึกสิ่งที่เกิดขึ้นบนเส้นทางที่ตกลงในพื้นที่ ตรวจนับคนให้ครบก่อนเปรียบเทียบเวลา')}</p></header>
    <div className="drill-task-grid">
      <section className="drill-form" id="drill-form" aria-labelledby="drill-record-title">
        <h2 id="drill-record-title">{t('1 / Record observed counts','1 / บันทึกจำนวนที่สังเกตจริง')}</h2>
        {classroomDrill && <p className="field-note"><a href={classroomLink(language,'explore',reference.settings)}>{reference.run
          ? t('Model reference: modified Bang Niang run', 'แบบจำลองอ้างอิง: บางเนียงที่ปรับค่า')
          : reference.settings.hills ? t('Classroom reference: Bang Niang v2', 'บทเรียนอ้างอิง: บางเนียง รุ่น 2') : t('Classroom reference: Bang Niang v1', 'บทเรียนอ้างอิง: บางเนียง รุ่น 1')}</a></p>}
        {reference.invalid && <p className="field-note">{t('The exercise reference is unavailable.', 'ใช้แบบฝึกอ้างอิงจากลิงก์นี้ไม่ได้')} <a href={classroomLink(language,'drill')}>{t('Use Bang Niang v2', 'ใช้บางเนียง รุ่น 2')}</a></p>}
        <label className="drill-route">{t('Route / meeting point (optional)','เส้นทาง / จุดนัดหมาย (ถ้ามี)')}<input maxLength={300} value={route} onChange={e=>setRoute(e.target.value)}/><span className="print-value">{route || t('Not entered','ยังไม่ได้กรอก')}</span></label>
        <div className="drill-counter-grid">{([
          ['participants',t('Participants','ผู้เข้าร่วม')],['reached',t('Counted at meeting point','นับได้ที่จุดนัดหมาย')],['assisted',t('People assisted','ผู้ได้รับความช่วยเหลือ')],['minutes',t('Elapsed minutes','เวลาที่ใช้ (นาที)')],
        ] as const).map(([key,label])=><label key={key}>{label}<input inputMode={key==='minutes'?'decimal':'numeric'} type="number" min={key==='participants'?1:0} max={key==='participants'?5000:key==='minutes'?180:counts.participants||5000} step={key==='minutes'?'any':1} value={draft[key]} onChange={e=>setDraft(p=>({...p,[key]:e.target.value}))}/><span className="print-value">{draft[key] || t('Not entered','ยังไม่ได้กรอก')}</span></label>)}</div>
        <p className="field-note">{t('Assisted people are part of the group, not an extra headcount. A meeting-point count does not certify refuge safety.','ผู้ได้รับความช่วยเหลือเป็นส่วนหนึ่งของกลุ่ม ไม่ใช่จำนวนที่ต้องบวกเพิ่ม การนับถึงจุดนัดหมายไม่รับรองความปลอดภัยของจุดอพยพ')}</p>
        {valid&&<StackBar total={counts.participants} label={t('Headcount reconciliation','การตรวจนับ')} parts={[{kind:'counted',label:t('counted','นับได้'),value:counts.reached},{kind:'missing',label:t('not yet accounted','ยังนับไม่ครบ'),value:counts.participants-counts.reached}]} />}
        <div className="drill-reconciliation" aria-live="polite"><strong>{missing===null?'—':missing}</strong><span>{missing===null?t('Enter all four observations.','กรอกข้อมูลที่สังเกตทั้งสี่ช่อง'):missing>0?t('not yet accounted for — reconcile with the coordinator','คนที่ยังตรวจนับไม่ครบ — ประสานผู้ควบคุมการซ้อม'):t('all participants counted at the meeting point','ตรวจนับผู้เข้าร่วมครบที่จุดนัดหมาย')}</span></div>
        {complete&&!valid&&<p className="error" role="alert">{t('Check whole-person counts, totals within participants and a positive time up to180 minutes.','ตรวจจำนวนคนเป็นจำนวนเต็ม ไม่เกินผู้เข้าร่วม และเวลามากกว่า0ไม่เกิน180นาที')}</p>}
        <label className="drill-review">{t('2 / What needs changing before the next drill?','2 / ต้องปรับอะไรบ้างก่อนซ้อมครั้งต่อไป?')}<textarea rows={2} maxLength={1000} value={review} onChange={e=>setReview(e.target.value)} placeholder={t('Obstacle, owner and review date','ปัญหา ผู้รับผิดชอบ และวันทบทวน')}/><span className="print-value">{review || t('Not entered','ยังไม่ได้กรอก')}</span></label>
        <details className="drill-debrief">
          <summary>{t('Debrief and retest', 'สรุปผลและนัดซ้อมซ้ำ')}</summary>
          <label>{t('Responsible role', 'ตำแหน่งผู้รับผิดชอบ')} <input value={owner} onChange={e => setOwner(e.target.value)} maxLength={120} /><span className="print-value">{owner || t('Not entered','ยังไม่ได้กรอก')}</span></label>
          <label>{t('Retest date', 'วันซ้อมซ้ำ')} <input type="date" value={retest} onChange={e => setRetest(e.target.value)} /><span className="print-value">{retest || t('Not entered','ยังไม่ได้กรอก')}</span></label>
          <button disabled={!valid} onClick={exportDebrief}>{t('Export bilingual debrief', 'ส่งออกสรุปผลสองภาษา')}</button>
        </details>
        <div className="drill-actions"><button className="primary" disabled={!valid||archive.invalid>0} onClick={save}>{t('Save drill record','บันทึกผลการซ้อม')}</button><button disabled={!valid} onClick={()=>exportRecords([record()])}>{t('Export current','ส่งออกบันทึกนี้')}</button></div>
        <p className="field-note">{t('On this device only. No participant names are needed.','เก็บในอุปกรณ์นี้เท่านั้น ไม่ต้องระบุชื่อผู้เข้าร่วม')}</p>
        {message&&<p role="status">{message}</p>}
        {archive.invalid>0&&<p className="error" role="alert">{t('Some stored records cannot be read. Original storage is preserved; export the current record instead of overwriting it.','บางบันทึกเดิมอ่านไม่ได้ ระบบเก็บข้อมูลเดิมไว้ ส่งออกบันทึกนี้แทนการเขียนทับ')}</p>}
        <details className="drill-history"><summary>{t('Saved records','บันทึกที่เก็บไว้')} ({archive.records.length})</summary>{archive.records.length===0?<p>{t('No saved drill records.','ยังไม่มีบันทึกการซ้อม')}</p>:<><button onClick={()=>exportRecords(archive.records)}>{t('Export saved records','ส่งออกบันทึกที่เก็บไว้')}</button><ol>{archive.records.map(d=><li key={recordKey(d)}><strong>{d.reached}/{d.participants}</strong> {t('counted','คนที่นับได้')} · {d.assisted} {t('assisted','คนที่ได้รับความช่วยเหลือ')} · {d.minutes} {t('min','นาที')}{d.recordedAt&&<time dateTime={d.recordedAt}> · {t('recorded','บันทึกเมื่อ')} {d.recordedAt.slice(0,10)}</time>}{d.route&&<p>{d.route}</p>}{d.review&&<p>{d.review}</p>}{(d.owner || d.retest)&&<p>{[d.owner, d.retest].filter(Boolean).join(' · ')}</p>}{!archive.invalid&&<button type="button" className="inline-action" onClick={()=>removeSavedRecord(d)}>{t("Remove record","ลบบันทึก")}</button>}</li>)}</ol></>}</details>
      </section>
      <aside className="drill-guide"><EvacuationGuide language={language}/></aside>
    </div>
  </article>;
}
