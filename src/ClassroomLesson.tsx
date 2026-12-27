import { useMemo, useState, type ReactNode } from 'react';
import { arrivalBy, admissionRate, DEFAULT_LINK_WIDTH, GRADE_WINDOW_M, RELEASE_INTERVAL, simulate, type Person, type Rehearsal, type RouteData } from './crowd';
import { classroom, classroomLink, classroomScenario, classroomTimeline, eventsThrough, isPresetRun, journeyTimes, type ClassroomRun } from './classroom';
import { ReadingDialog } from './ReadingDialog';
import { downloadTechnicalFile } from './TechnicalData';
import type { ManualLanguage } from './manual-content';
import { waitClock } from './viz';

type LessonProps = {
  language: ManualLanguage;
  data: RouteData;
  model: Rehearsal;
  person?: Person;
  settings: ClassroomRun;
  seconds: number;
  arrived: number;
  started: boolean;
  settingsControl?: ReactNode;
  onReview: (run: ClassroomRun) => void;
  onJump: (seconds: number, focus: 'routes' | 'junction' | 'end') => void;
};

export function ClassroomLesson({ language, data, model, person, settings, seconds, arrived, started, onJump, onReview, settingsControl }: LessonProps) {
  const t = (en: string, th: string) => language === 'th' ? th : en;
  const { width, delay: preparation } = settings;
  const [compare, setCompare] = useState(false);
  const [showPace, setShowPace] = useState(false);
  const [level, setLevel] = useState(false);
  const plan = useMemo(() => ({ slow: { count: model.slowCount, speed: model.slowSpeed }, terrain: model.terrain }), [model]);
  const personId = person?.id;
  const paceTwin = useMemo(() => showPace && personId !== undefined
    ? simulate(data, model.people.length, model.walkSpeed, width, preparation, { count: model.runCount, speed: classroom.run }, personId, plan).people[personId]
    : undefined, [showPace, data, model, width, preparation, personId, plan]);
  const timeline = useMemo(() => classroomTimeline(model), [model]);
  const alternativeWidth = width === 1 ? 2 : 1;
  const alternative = useMemo(() => compare
    ? simulate(data, model.people.length, model.walkSpeed, alternativeWidth, preparation, { count: model.runCount, speed: model.runSpeed }, undefined, plan)
    : undefined, [compare, data, model, alternativeWidth, preparation, plan]);
  const levelFinish = useMemo(() => level && model.terrain
    ? Math.max(...simulate(data, model.people.length, model.walkSpeed, width, preparation, { count: model.runCount, speed: model.runSpeed }, undefined, { slow: plan.slow }).people.map(item => item.finish))
    : undefined, [level, data, model, width, preparation, plan]);
  const points = useMemo(() => {
    const last = timeline.arrivals.length - 1;
    const step = Math.max(1, Math.ceil(last / 200));
    const x = (time: number) => 240 * time / model.duration;
    const y = (index: number) => 30 * (1 - (index + 1) / timeline.arrivals.length);
    const samples = timeline.arrivals.flatMap((time, index) => index % step === 0 || index === last
      ? [`H${x(time).toFixed(2)}V${y(index).toFixed(2)}`] : []);
    return `M0 30${samples.join('')}H240`;
  }, [timeline, model.duration]);
  const own = person ? journeyTimes(person) : undefined;
  const incoming = started ? eventsThrough(timeline.incoming, seconds) : 0;
  const admitted = started ? eventsThrough(timeline.admitted, seconds) : 0;
  const queued = incoming - admitted;
  const lastArrival = timeline.arrivals.at(-1)!;
  /* The four key moments carry their own clock value, so the row reads as the
     exercise's timetable instead of a row of unlabelled tabs. The peak moment
     uses the same shorthand as the English label; its full wording stays in
     the button's title. The first-wait moment carries a shorter wording for
     the narrow phone, where the full wording and the clock value cannot share
     one line; the full wording stays in the button's accessible name and
     title, and the short wording is its prefix, so the visible label is
     always inside the accessible name. */
  const moments = [
    { id: 'start', label: t('Start points', 'จุดเริ่ม'), short: undefined, detail: t('The mapped routes begin here', 'เส้นทางที่แสดงบนแผนที่เริ่มต้นที่นี่'), seconds: timeline.departure, focus: 'routes' as const },
    ...(timeline.firstQueue !== undefined ? [
      { id: 'first-wait', label: t('Queue starts', 'เริ่มมีคิว'), short: t('Queue', 'เริ่มมีคิว'), detail: t('The first moment people wait at the pinch', 'ช่วงแรกที่คนเริ่มรอที่คอขวด'), seconds: timeline.firstQueue, focus: 'junction' as const },
      { id: 'peak', label: t('Longest queue', 'คิวยาวสุด'), short: t('Longest', 'คิวยาวสุด'), detail: t('The pinch point where the most people wait', 'คอขวดที่คนรอมากที่สุด'), seconds: timeline.peak.seconds, focus: 'junction' as const },
    ] : []),
    { id: 'last', label: t('Last arrival', 'ถึงคนสุดท้าย'), short: t('Last', 'สุดท้าย'), detail: t('The last person reaches the practice endpoint', 'คนสุดท้ายมาถึงปลายทางฝึก'), seconds: lastArrival, focus: 'end' as const },
  ];
  const modified = !isPresetRun(settings);
  // Most of the group shows what the pinch does; the last arrival may be set by a slower walker instead.
  const [most, comparison] = useMemo(() => [model, alternative].map(run => run && arrivalBy(run.people, .9)), [model, alternative]);
  const alternativeLast = alternative && Math.max(...alternative.people.map(item => item.finish));
  const scale = Math.ceil(Math.max(comparison ?? 0, most ?? 0) / 600) * 600;
  function exportRun() {
    downloadTechnicalFile('soonami-bang-niang-run.json', JSON.stringify({
      version: 1, scenario: classroomScenario(settings), model: model.terrain || model.slowCount ? 'deterministic-fifo-point-queue-v2' : 'deterministic-fifo-point-queue-v1',
      tier: 'illustrative practice', origin: 'exercise warning', timeUnit: 's',
      routes: { file: '/data/rehearsal-routes.json', source: data.source, accessed: data.accessed,
        approaches: data.routes.map(route => route.name), endNode: data.routes[0]?.nodeIds.at(-1) },
      settings, runPaceMps: classroom.run, slowerPaceMps: classroom.slow,
      assumptions: { releaseIntervalPerApproachS: RELEASE_INTERVAL,
        admissionPeoplePerMetrePerSecond: admissionRate(1), otherLinkWidthM: DEFAULT_LINK_WIDTH,
        slopePace: model.terrain ? { curve: 'Tobler 1993, capped at level pace', gradeWindowM: GRADE_WINDOW_M, grid: '/data/terrain.json', source: model.terrain.source, accessed: model.terrain.accessed } : null },
      selected: person && { id: person.id, route: person.route, paceMps: person.speed, timing: own },
      events: { departure: timeline.departure, pinchFirstWait: timeline.firstQueue ?? null,
        pinchPeak: timeline.peak.count ? timeline.peak : null, lastArrival },
      results: { participants: model.people.length, runners: model.runCount, slower: model.slowCount,
        longestSingleWaitS: model.maxQueueWait, pinchNode: model.bottleneck },
    }, null, 2), 'application/json');
  }

  const lesson = language === 'th'
    ? { lang: 'th', 'aria-label': 'บทเรียนอพยพ' }
    : { lang: 'en', 'aria-label': 'Evacuation lesson' };
  const [showMoments, setShowMoments] = useState(false);
  return <div role="group" className="classroom-lesson" {...lesson} data-moments={showMoments}
    onKeyDown={event => {
      if (event.key !== 'Escape' || !showMoments || event.target instanceof Element && event.target.closest('dialog')) return;
      const toggle = event.currentTarget.querySelector<HTMLButtonElement>('.moment-toggle');
      if (!toggle?.offsetWidth) return;
      setShowMoments(false);
      toggle.focus({preventScroll:true});
    }}>
    <div className="classroom-events" id="exercise-moments" aria-label={t('Key moments — jump to an event', 'จุดสำคัญ — ไปยังเหตุการณ์')}>
      {moments.map(moment => <button key={moment.id} onClick={() => onJump(moment.seconds, moment.focus)}
        aria-label={`${moment.label} ${waitClock(moment.seconds)}`}
        title={`${moment.label} ${waitClock(moment.seconds)} — ${moment.detail}`}>
        <span>{moment.short
          ? <><span className="moment-full">{moment.label}</span><span className="moment-short">{moment.short}</span></>
          : moment.label}</span><b>{waitClock(moment.seconds)}</b>
      </button>)}
    </div>
    <div className="classroom-measures">
      <span className="classroom-metrics">
        <span>{t('Arrived', 'ถึงแล้ว')} <strong>{arrived.toLocaleString(language)} / {model.people.length.toLocaleString(language)}</strong></span>
        <span className="classroom-queue" title={t("Waiting where the routes narrow", "รอที่จุดทางแคบสมมติ")}><strong>{queued.toLocaleString(language)}</strong> {t("waiting", "รอคิว")}</span>
      </span>
      <span className="classroom-actions">
      <button type="button" className="moment-toggle" aria-expanded={showMoments} aria-controls="exercise-moments"
        onClick={event => {
          if (!showMoments && event.detail === 0) {
            requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('#exercise-moments button')?.focus({preventScroll:true}));
          }
          setShowMoments(open => !open);
        }}>{t('Moments','จุดสำคัญ')}</button>
      <ReadingDialog language={language} className="classroom-calculation" title={t('How evacuation time is calculated', 'วิธีคำนวณเวลาอพยพ')} triggerLabel={t('Calculation', 'การคำนวณ')}>
        <section className="classroom-calculation-overview">
          <h3>{t('Arrivals after the exercise warning', 'จำนวนถึงปลายทางหลังคำเตือนในการฝึก')}</h3>
          <div className="classroom-arrivals" role="img" aria-label={t(`Cumulative arrivals: ${arrived} of ${model.people.length} at ${waitClock(seconds)} after warning`, `ถึงปลายทางสะสม ${arrived} จาก ${model.people.length} คน หลังคำเตือน ${waitClock(seconds)}`)}>
            <div><span>{t('At exercise endpoint', 'ถึงปลายทางฝึก')}</span><strong>{arrived.toLocaleString(language)} / {model.people.length.toLocaleString(language)}</strong></div>
            <svg viewBox="0 0 240 32" preserveAspectRatio="none" aria-hidden="true">
              <path className="classroom-arrival-grid" d="M0 0V30H240V0 M0 15H240 M60 0V30 M120 0V30 M180 0V30" />
              <path d={points} />
              <line x1={Math.min(240, 240 * seconds / model.duration)} x2={Math.min(240, 240 * seconds / model.duration)} y1="0" y2="30" />
            </svg>
            <div><span>0:00</span><span>{waitClock(model.duration / 2)}</span><span>{waitClock(model.duration)} {t('min:sec', 'นาที:วินาที')}</span></div>
          </div>
          <p>{t('Last arrival', 'ถึงคนสุดท้าย')} <strong>{waitClock(lastArrival)}</strong> · {t('Time labels show completed seconds.', 'เวลาแสดงวินาทีเต็มที่ผ่านไป')}</p>
          <p>{t('The mapped destination is an unapproved practice endpoint. The exercise clock measures time since the practice warning.', 'ปลายทางที่แสดงเป็นจุดฝึกที่ยังไม่รับรอง นาฬิกาเริ่มจากสัญญาณเตือนในการฝึก')}</p>
        </section>
        <section>
          <h3>{t('At the assumed pinch point', 'ที่คอขวดสมมติ')}</h3>
          <p>{width} m × 1.2 {t('people per metre per second', 'คนต่อเมตรต่อวินาที')} = <strong>{Number(admissionRate(width).toFixed(2))} {t('people/s', 'คน/วินาที')}</strong></p>
          <p>{t('Since warning', 'หลังคำเตือน')} +{waitClock(seconds)} · {t('Reached junction', 'มาถึงจุดรวม')} {incoming} · {t('Admitted', 'ผ่านเข้าเส้นทาง')} {admitted} · {t('Waiting', 'รออยู่')} {queued}</p>
          <p>{t('At full flow, one admission every', 'เมื่อใช้ช่องทางเต็มอัตรา ให้ผ่านทุก')} <strong>{(1 / admissionRate(width)).toFixed(3)} {t('s', 'วิ')}</strong>. {t('Admission follows arrival order. Assembly capacity needs a separate measurement.', 'ให้ผ่านตามลำดับที่มาถึง ความจุจุดรวมพลต้องวัดแยก')}</p>
          <p>{t('Release interval per approach', 'ช่วงปล่อยตัวต่อเส้นทาง')} {RELEASE_INTERVAL} {t('s', 'วิ')} · {t('Other link width assumed', 'สมมติความกว้างช่วงอื่น')} {DEFAULT_LINK_WIDTH} {t('m', 'ม.')}. {model.terrain ? t('Each link uses mapped distance, the person’s pace and the slope.', 'แต่ละช่วงใช้ระยะทางตามแผนที่ ความเร็วของแต่ละคน และความชัน') : t('The model uses mapped distance and fixed pace. Elevation provides visual context.', 'แบบจำลองใช้ระยะทางตามแผนที่และความเร็วคงที่ ความสูงใช้ประกอบการดูภูมิประเทศ')}</p>
        </section>
        {own && person && <section>
          <h3>{t('One person’s journey', 'การเดินทางของผู้จำลองหนึ่งคน')}</h3>
          <p>{t('The selected person travels at', 'ตัวแทนที่เลือกเคลื่อนที่ด้วยความเร็ว')} {person.speed} m/s. {model.terrain ? t('That is the level-ground pace. Climbs slow it.', 'เป็นความเร็วบนทางราบ ทางขึ้นทำให้ช้าลง') : t('Each leg uses mapped distance divided by pace.', 'เวลาต่อช่วงเท่ากับระยะทางบนแผนที่หารด้วยความเร็ว')}</p>
          <p>{t('Before release', 'ก่อนออกเดินทาง')} {waitClock(own.release)} + {t('moving', 'เคลื่อนที่')} {waitClock(own.movement)} + {t('waiting', 'รอคิว')} {waitClock(own.waiting)} ≈ <strong>{waitClock(own.finish)}</strong></p>
          <button aria-expanded={showPace} onClick={() => setShowPace(value => !value)}>{t('Compare this person at the other pace', 'เทียบความเร็วอีกระดับของตัวแทนคนเดิม')}</button>
          {paceTwin && <p>{t('Same person, origin and release slot at', 'ตัวแทนเดิม ต้นทางและเวลาเริ่มเดิม ที่ความเร็ว')} {paceTwin.speed} m/s → <strong>{waitClock(paceTwin.finish)}</strong></p>}
        </section>}
        <section>
          <h3>{t('Change only the pinch width', 'เปลี่ยนเฉพาะความกว้างคอขวด')}</h3>
          <button onClick={() => setCompare(value => !value)} aria-expanded={compare}>{t(`Compare with ${alternativeWidth} m`, `เทียบกับ ${alternativeWidth} ม.`)}</button>
          {alternative && most !== undefined && comparison !== undefined && alternativeLast !== undefined && <>
            <div className="classroom-arrivals">
              <div><span>{t('90% arrive, after warning', 'ถึงแล้ว 90% หลังคำเตือน')}</span><span>{t('min', 'นาที')}</span></div>
              {[[width, most], [alternativeWidth, comparison]].map(([metres, finish]) =>
                <div className="classroom-width-row" key={metres}>
                  <span>{metres} {t('m', 'ม.')}</span>
                  <meter value={finish} min={0} max={scale} aria-label={t(`90% arrive with ${metres} m width`, `ถึงแล้ว 90% เมื่อกว้าง ${metres} ม.`)} />
                  <strong>{waitClock(finish)}</strong>
                </div>)}
              <div className="classroom-width-ticks"><span>0</span><span>{scale / 120}</span><span>{scale / 60}</span></div>
            </div>
            <p>{t('Last arrival', 'คนสุดท้ายถึง')} · {width} m {waitClock(lastArrival)} · {alternativeWidth} m {waitClock(alternativeLast)}</p>
            <p>{t('Longest single wait anywhere', 'รอที่จุดเดียวนานที่สุดในโครงข่าย')} · {width} m {waitClock(model.maxQueueWait)} · {alternativeWidth} m {waitClock(alternative.maxQueueWait)}</p>
          </>}
        </section>
        {model.terrain && <section>
          <h3>{t('What the climb adds', 'ทางขึ้นเพิ่มเวลาเท่าไร')}</h3>
          <button onClick={() => setLevel(value => !value)} aria-expanded={level}>{t('Compare with level ground', 'เทียบกับทางราบ')}</button>
          {levelFinish !== undefined && <p>{t('Last arrival', 'ถึงคนสุดท้าย')} <strong>{waitClock(lastArrival)}</strong> · {t('same group on level ground', 'กลุ่มเดียวกันบนทางราบ')} <strong>{waitClock(levelFinish)}</strong></p>}
        </section>}
        <section>
          <h3>{t('Reproduce this run', 'ทำซ้ำแบบฝึกนี้')}</h3>
          <p>{modified ? t('Modified Bang Niang exercise', 'แบบฝึกบางเนียงที่ปรับค่า') : settings.hills ? t('Bang Niang classroom v2', 'บทเรียนบางเนียง รุ่น 2') : t('Bang Niang classroom v1', 'บทเรียนบางเนียง รุ่น 1')} · {settings.count.toLocaleString(language)} · {settings.walk}/{classroom.run} m/s · {Math.round(settings.runShare * 100)}% {t('runners', 'วิ่ง')} · {Math.round(settings.slowShare * 100)}% {t('slower', 'เดินช้า')} · {settings.hills ? t('slopes on', 'คิดความชัน') : t('level ground', 'ทางราบ')} · {settings.width} m · {t('OSM snapshot', 'ข้อมูล OSM ณ วันที่')} {data.accessed}</p>
          <p><button onClick={exportRun}>{t('Download run JSON', 'ดาวน์โหลด JSON แบบฝึก')}</button></p>
          <p><a href={classroomLink(language, 'explore', settings)}>{t('Open this run', 'เปิดแบบฝึกนี้')}</a> · <a href={classroomLink(language, 'drill', settings)} onClick={event => {
            if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            onReview(settings);
          }}>{t('Record a campus drill', 'บันทึกการซ้อมในสถานศึกษา')}</a></p>
        </section>
      </ReadingDialog>
      {settingsControl}
      </span>
    </div>
  </div>;
}
