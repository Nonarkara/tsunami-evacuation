import { useId } from 'react';
import { ReadingDialog } from './ReadingDialog';
import { bibtex, evidenceCsv, type ResearchLanguage } from './research-ledger';

export function downloadTechnicalFile(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ResearchDownloads({ language }: { language: ResearchLanguage }) {
  const thai = language === 'th';
  return <div className="research-downloads">
    <button onClick={() => downloadTechnicalFile('khao-lak-reported-results.csv', evidenceCsv(), 'text/csv;charset=utf-8')}>
      {thai ? 'ดาวน์โหลดผล CSV' : 'Download results CSV'}
    </button>
    <button onClick={() => downloadTechnicalFile('khao-lak-citation.bib', bibtex, 'application/x-bibtex;charset=utf-8')}>
      {thai ? 'ดาวน์โหลด BibTeX' : 'Download BibTeX'}
    </button>
    <a href="https://github.com/Nonarkara/tsunami-evacuation" target="_blank" rel="noreferrer">
      {thai ? 'โค้ดและชุดทดสอบ' : 'Code & tests'}
    </a>
  </div>;
}

export function TechnicalFiles({ language, prefix = '' }: { language: ResearchLanguage; prefix?: string }) {
  const thai = language === 'th';
  return <div className="technical-files" {...(thai ? { lang: 'th' } : { lang: 'en' })}>
    <section id={prefix + "tech-reported-results"}>
      <h3>{thai ? 'ผลจากบทความเขาหลัก' : 'Reported Khao Lak results'}</h3>
      <p>{thai ? 'เงื่อนไขเวลาทั้งสองแบบ' : 'Both warning and preparation schedules'} · <a href="https://ssrn.com/abstract=7270357" target="_blank" rel="noreferrer">SSRN 7270357 ↗</a></p>
      <ResearchDownloads language={language} />
    </section>
    <section id={prefix + "tech-practice-inputs"}>
      <h3>{thai ? 'ข้อมูลแบบฝึกบางเนียง' : 'Bang Niang practice inputs'}</h3>
      <p>{thai ? 'โครงข่าย OSM และกริดความสูง Mapzen · ปลายทางแบบฝึกยังไม่รับรอง' : 'OSM network and Mapzen elevation grid · unapproved practice endpoint'}</p>
      <div className="research-downloads">
        <a href="/data/rehearsal-routes.json" download>{thai ? 'เส้นทาง JSON' : 'Routes JSON'}</a>
        <a href="/data/terrain.json" download>{thai ? 'ความสูง JSON' : 'Elevation JSON'}</a>
        <a href="/data/README.md" target="_blank" rel="noreferrer">{thai ? 'ที่มาของไฟล์' : 'File provenance'}</a>
      </div>
    </section>
    <section id={prefix + "tech-ddpm"}>
      <h3>{thai ? 'บัญชีหมู่บ้านพังงา' : 'Phang Nga village inventory'}</h3>
      <p>{thai ? 'ปภ. · ภาพข้อมูล 28 ต.ค. 2026 · พิกัดในบัญชีหมู่บ้าน' : 'DDPM snapshot · 28 Oct 2026 · village inventory coordinates'}</p>
      <div className="research-downloads">
        <a href="/data/ddpm-phang-nga-risk-villages-2026-10-28.geojson" download>GeoJSON</a>
      </div>
    </section>
    <section>
      <div id={prefix + "tech-replay-water"} className="technical-action">
        <h3>{thai ? 'เล่นซ้ำและน้ำ' : 'Replay & water'}</h3>
        <div className="research-downloads">
          <a href="/data/hazard-replay.schema.json" download>{thai ? 'โครงสร้างไฟล์เล่นซ้ำ' : 'Replay file schema'}</a>
        </div>
      </div>
      <p className="field-note">{thai ? 'น้ำสาธิตไม่ใช่การพยากรณ์คลื่น น้ำไม่เปลี่ยนการเดิน ความสูงนี้ยืนยันความปลอดภัยไม่ได้' : 'Illustrative water is not a wave forecast. Water does not affect walkers. These heights cannot establish safety.'}</p>
    </section>
    <section id={prefix + "tech-sources"}>
      <h3>{thai ? 'แหล่งข้อมูล' : 'Sources & provenance'}</h3>
      <p className="field-note">{thai ? 'OSM network · Mapzen DEM · Esri imagery · DDPM village inventory' : 'OSM network · Mapzen DEM · Esri imagery · DDPM village inventory'}</p>
    </section>
    <nav className="technical-nav" aria-label={thai ? 'นำทางส่วนข้อมูล' : 'Technical sections'}>
      <a href={`?lang=${language}#research-results`} target="_blank" rel="noreferrer">{thai ? 'ผลการศึกษา' : 'Research results'}</a>
      <a href={`?lang=${language}#research-methods`} target="_blank" rel="noreferrer">{thai ? 'วิธีวิจัย' : 'Methods'}</a>
      <a href={`?lang=${language}#research-validation`} target="_blank" rel="noreferrer">{thai ? 'แผนตรวจสอบ' : 'Validation agenda'}</a>
      <a href={`?lang=${language}#research-reproduce`} target="_blank" rel="noreferrer">{thai ? 'ทำซ้ำและอ้างอิง' : 'Reproduce & cite'}</a>
    </nav>
  </div>;
}

export function TechnicalData({ language, symbol = false, deepLinks = false }: { language: ResearchLanguage; symbol?: boolean; deepLinks?: boolean }) {
  const instance = useId();
  return <ReadingDialog compact hashPrefix={deepLinks ? 'tech-' : undefined} language={language} className="technical-data-trigger" triggerLabel={symbol ? (language === 'th' ? 'ข้อมูล ↓' : 'Data ↓') : undefined}
    title={language === 'th' ? 'ข้อมูลและไฟล์ต้นทาง' : 'Data & sources'}>
    <TechnicalFiles language={language} prefix={deepLinks ? '' : instance} />
  </ReadingDialog>;
}
