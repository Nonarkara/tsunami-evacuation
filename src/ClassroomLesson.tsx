import { useMemo, useState, type ReactNode } from 'react';
import { admissionRate, DEFAULT_LINK_WIDTH, RELEASE_INTERVAL, simulate, type Person, type Rehearsal, type RouteData } from './crowd';
import { classroom, classroomId, classroomLink, classroomRunCode, classroomTimeline, defaultClassroomRun, eventsThrough, journeyTimes, type ClassroomRun } from './classroom';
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
  const personId = person?.id;
  const paceTwin = useMemo(() => showPace && personId !== undefined
    ? simulate(data, model.people.length, model.walkSpeed, width, preparation, { count: model.runCount, speed: classroom.run }, personId).people[personId]
    : undefined, [showPace, data, model, width, preparation, personId]);
  const timeline = useMemo(() => classroomTimeline(model), [model]);
  const alternativeWidth = width === 1 ? 2 : 1;
  const alternative = useMemo(() => compare
    ? simulate(data, model.people.length, model.walkSpeed, alternativeWidth, preparation, { count: model.runCount, speed: model.runSpeed })
    : undefined, [compare, data, model, alternativeWidth, preparation]);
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
  const modified = classroomRunCode(settings) !== classroomRunCode(defaultClassroomRun);
  const comparison = useMemo(() => alternative?.people.reduce((last, item) => Math.max(last, item.finish), 0), [alternative]);
  const scale = comparison === undefined ? 0 : Math.ceil(Math.max(comparison, lastArrival) / 600) * 600;
  function exportRun() {
    downloadTechnicalFile('soonami-bang-niang-run-v1.json', JSON.stringify({
      version: 1, scenario: classroomId, model: 'deterministic-fifo-point-queue-v1',
      tier: 'illustrative practice', origin: 'exercise warning', timeUnit: 's',
      routes: { file: '/data/rehearsal-routes.json', source: data.source, accessed: data.accessed,
        approaches: data.routes.map(route => route.name), endNode: data.routes[0]?.nodeIds.at(-1) },
      settings, runPaceMps: classroom.run,
      assumptions: { releaseIntervalPerApproachS: RELEASE_INTERVAL,
        admissionPeoplePerMetrePerSecond: admissionRate(1), otherLinkWidthM: DEFAULT_LINK_WIDTH },
      selected: person && { id: person.id, route: person.route, paceMps: person.speed, timing: own },
      events: { departure: timeline.departure, pinchFirstWait: timeline.firstQueue ?? null,
        pinchPeak: timeline.peak.count ? timeline.peak : null, lastArrival },
      results: { participants: model.people.length, runners: model.runCount,
        longestSingleWaitS: model.maxQueueWait, pinchNode: model.bottleneck },
    }, null, 2), 'application/json');
  }

  return <section className="classroom-lesson" lang={language} aria-label={t('Evacuation lesson', 'บทเรียนอพยพ')}>
    <div className="classroom-events" aria-label={t('Jump to event', 'ไปยังเหตุการณ์')}>
      <button onClick={() => onJump(timeline.departure, 'routes')}>{t('Start points', 'จุดเริ่ม')}</button>
      {timeline.firstQueue !== undefined && <>
        <button onClick={() => onJump(timeline.firstQueue, 'junction')}>{t('First wait at pinch', 'เริ่มรอที่คอขวด')}</button>
        <button onClick={() => onJump(timeline.peak.seconds, 'junction')}>{t('Peak at pinch', 'คอขวดคนรอมากสุด')}</button>
      </>}
      <button onClick={() => onJump(lastArrival, 'end')}>{t('Last arrival', 'ถึงคนสุดท้าย')}</button>
    </div>
    <div className="classroom-measures">
      <span>{t('Exercise endpoint', 'ปลายทางฝึก')} <strong>{arrived.toLocaleString(language)} / {model.people.length.toLocaleString(language)}</strong></span>
      <span className="classroom-queue" title={t("Waiting where the routes narrow", "รอที่จุดทางแคบสมมติ")}><strong>{queued.toLocaleString(language)}</strong> {t("waiting", "รอคิว")}</span>
      <ReadingDialog language={language} title={t('How evacuation time is calculated', 'วิธีคำนวณเวลาอพยพ')} triggerLabel={t('Calculation', 'การคำนวณ')}>
        <section>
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
          <p>{t('Release interval per approach', 'ช่วงปล่อยตัวต่อเส้นทาง')} {RELEASE_INTERVAL} {t('s', 'วิ')} · {t('Other link width assumed', 'สมมติความกว้างช่วงอื่น')} {DEFAULT_LINK_WIDTH} {t('m', 'ม.')}. {t('The model uses mapped distance and fixed pace. Elevation provides visual context.', 'แบบจำลองใช้ระยะทางตามแผนที่และความเร็วคงที่ ความสูงใช้ประกอบการดูภูมิประเทศ')}</p>
        </section>
        {own && person && <section>
          <h3>{t('One person’s journey', 'การเดินทางของผู้จำลองหนึ่งคน')}</h3>
          <p>{t('The selected person travels at', 'ตัวแทนที่เลือกเคลื่อนที่ด้วยความเร็ว')} {person.speed} m/s. {t('Each leg uses mapped distance divided by pace.', 'เวลาต่อช่วงเท่ากับระยะทางบนแผนที่หารด้วยความเร็ว')}</p>
          <p>{t('Before release', 'ก่อนออกเดินทาง')} {waitClock(own.release)} + {t('moving', 'เคลื่อนที่')} {waitClock(own.movement)} + {t('waiting', 'รอคิว')} {waitClock(own.waiting)} ≈ <strong>{waitClock(own.finish)}</strong></p>
          <button aria-expanded={showPace} onClick={() => setShowPace(value => !value)}>{t('Compare this person at the other pace', 'เทียบความเร็วอีกระดับของตัวแทนคนเดิม')}</button>
          {paceTwin && <p>{t('Same person, origin and release slot at', 'ตัวแทนเดิม ต้นทางและเวลาเริ่มเดิม ที่ความเร็ว')} {paceTwin.speed} m/s → <strong>{waitClock(paceTwin.finish)}</strong></p>}
        </section>}
        <section>
          <h3>{t('Change only the pinch width', 'เปลี่ยนเฉพาะความกว้างคอขวด')}</h3>
          <button onClick={() => setCompare(value => !value)} aria-expanded={compare}>{t(`Compare with ${alternativeWidth} m`, `เทียบกับ ${alternativeWidth} ม.`)}</button>
          {alternative && comparison !== undefined && <>
            <div className="classroom-arrivals">
              <div><span>{t('Last arrival after warning', 'คนสุดท้ายถึงหลังคำเตือน')}</span><span>{t('min', 'นาที')}</span></div>
              {[[width, lastArrival], [alternativeWidth, comparison]].map(([metres, finish]) =>
                <div className="classroom-width-row" key={metres}>
                  <span>{metres} {t('m', 'ม.')}</span>
                  <meter value={finish} min={0} max={scale} aria-label={t(`Last arrival with ${metres} m width`, `คนสุดท้ายถึงเมื่อกว้าง ${metres} ม.`)} />
                  <strong>{waitClock(finish)}</strong>
                </div>)}
              <div className="classroom-width-ticks"><span>0</span><span>{scale / 120}</span><span>{scale / 60}</span></div>
            </div>
            <p>{t('Longest single wait anywhere', 'รอที่จุดเดียวนานที่สุดในโครงข่าย')} · {width} m {waitClock(model.maxQueueWait)} · {alternativeWidth} m {waitClock(alternative.maxQueueWait)}</p>
          </>}
        </section>
        <section>
          <h3>{t('Reproduce this run', 'ทำซ้ำแบบฝึกนี้')}</h3>
          <p>{modified ? t('Modified Bang Niang exercise', 'แบบฝึกบางเนียงที่ปรับค่า') : t('Bang Niang classroom v1', 'บทเรียนบางเนียง รุ่น 1')} · {settings.count.toLocaleString(language)} · {settings.walk}/{classroom.run} m/s · {Math.round(settings.runShare * 100)}% {t('runners', 'วิ่ง')} · {settings.width} m · {t('OSM snapshot', 'ข้อมูล OSM ณ วันที่')} {data.accessed}</p>
          <p><button onClick={exportRun}>{t('Download run JSON', 'ดาวน์โหลด JSON แบบฝึก')}</button></p>
          <p><a href={classroomLink(language, 'explore', settings)}>{t('Open this run', 'เปิดแบบฝึกนี้')}</a> · <a href={classroomLink(language, 'drill', settings)} onClick={event => {
            if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            onReview(settings);
          }}>{t('Record a campus drill', 'บันทึกการซ้อมในสถานศึกษา')}</a></p>
        </section>
      </ReadingDialog>
      {settingsControl}
    </div>
  </section>;
}
