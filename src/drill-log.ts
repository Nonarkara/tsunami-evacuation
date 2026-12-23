import { classroomId, classroomIdV1, classroomRunCode, classroomScenario, parseClassroomRun } from './classroom';
import { validateDrill, type DrillLog } from './research';
export type DrillRecord=DrillLog & {recordedAt?:string;route?:string;review?:string;scenario?:typeof classroomId | typeof classroomIdV1;scenarioRun?:string;owner?:string;retest?:string};
export function parseDrillArchive(value:unknown):{records:DrillRecord[];invalid:number} {
  if(!Array.isArray(value))return{records:[],invalid:1};
  const records:DrillRecord[]=[];
  for(const item of value){
    if(!item||typeof item!=='object'){continue;}
    const p=item as Record<string,unknown>;
    const counts={participants:p.participants,reached:p.reached,assisted:p.assisted,minutes:p.minutes};
    if(!Object.values(counts).every(v=>typeof v==='number')||!validateDrill(counts as DrillLog))continue;
    if(['route','review'].some(k=>p[k]!==undefined&&(typeof p[k]!=='string'||(p[k] as string).length>2000)))continue;
    if(p.recordedAt!==undefined&&(typeof p.recordedAt!=='string'||!Number.isFinite(Date.parse(p.recordedAt))))continue;
    const scenario = p.scenario === classroomId || p.scenario === classroomIdV1 ? p.scenario : undefined;
    if (p.scenario !== undefined && !scenario) continue;
    const run = typeof p.scenarioRun === 'string' ? parseClassroomRun(p.scenarioRun) : undefined;
    if (p.scenarioRun !== undefined && (!run || scenario !== classroomScenario(run))) continue;
    if (p.owner !== undefined && (typeof p.owner !== 'string' || p.owner.length > 120)) continue;
    if (p.retest !== undefined && (typeof p.retest !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(p.retest) || !Number.isFinite(Date.parse(p.retest)))) continue;
    const details: Partial<DrillRecord> = {
      ...(scenario ? { scenario } : {}),
      ...(run ? { scenarioRun: classroomRunCode(run) } : {}),
      ...(typeof p.owner === 'string' ? { owner: p.owner } : {}),
      ...(typeof p.retest === 'string' ? { retest: p.retest } : {}),
    };
    records.push({...counts as DrillLog,...details,...(typeof p.recordedAt==='string'?{recordedAt:p.recordedAt}:{}),...(typeof p.route==='string'?{route:p.route}:{}),...(typeof p.review==='string'?{review:p.review}:{})});
  }
  return{records,invalid:value.length-records.length};
}
