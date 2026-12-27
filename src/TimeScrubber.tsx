import { useLayoutEffect, useRef, useState } from 'react';

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** How many ruler labels fit on the track without printing over each other. */
type Fit = 'all' | 'ends' | 'end';

export function TimeScrubber({ language, label, duration, value, onChange }: { language:'th'|'en'; label: string; duration: number; value: number; onChange: (seconds: number) => void }) {
  const host = useRef<HTMLSpanElement>(null);
  const [fit, setFit] = useState<Fit>('all');
  useLayoutEffect(() => {
    const root = host.current;
    if (!root) return;
    const ruler = root.querySelector<HTMLElement>('.time-ruler');
    if (!ruler) return;
    const start = ruler.querySelector<HTMLElement>('.ruler-start');
    const middle = ruler.querySelector<HTMLElement>('.ruler-middle');
    const end = ruler.querySelector<HTMLElement>('.ruler-end');
    // The labels are measured, not guessed: the track's width and the three
    // labels' own widths decide what fits, so a long clock, a wide reading
    // text and a narrow phone all get the right answer without a threshold
    // written for one of them. A label that does not fit is made invisible
    // rather than removed, so it keeps its width and can be measured again.
    const clearance = 4;
    const measure = () => {
      const track = ruler.getBoundingClientRect().width;
      const width = (el: HTMLElement | null) => (el ? el.getBoundingClientRect().width : 0);
      const startWidth = width(start), middleWidth = width(middle), endWidth = width(end);
      const half = track / 2;
      const next: Fit =
        startWidth + clearance <= half - middleWidth / 2 && half + middleWidth / 2 + clearance <= track - endWidth ? 'all'
          : startWidth + clearance <= track - endWidth ? 'ends'
            : 'end';
      setFit(previous => previous === next ? previous : next);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(ruler);
    for (const el of [start, middle, end]) if (el) observer.observe(el);
    measure();
    document.fonts?.ready.then(measure);
    return () => observer.disconnect();
  }, [duration]);
  const elapsed = language === 'th'
    ? { lang: 'th', title: 'เวลาที่ผ่านไป · นาที:วินาที' }
    : { lang: 'en', title: 'Elapsed time · min:sec' };
  return <span className="time-scrubber"  ref={host}>
    <input aria-label={label} {...elapsed} aria-valuetext={`${clock(value)} / ${clock(duration)}`} type="range" min={0} max={duration} step={1} value={value} onChange={e => onChange(Number(e.target.value))} />
    <span className={`time-ruler${duration >= 6000 ? ' long-clock' : ''}`} data-fit={fit} aria-hidden="true">
      {Array.from({ length: 9 }, (_, i) => <i key={i * 12.5 + "%"} className={i % 4 === 0 ? 'major' : ''} style={{ left: `${i * 12.5}%` }} />)}
      <span className="ruler-start">{duration >= 6000 ? '0' : '0:00'}</span><span className="ruler-middle">{clock(duration / 2)}</span><span className="ruler-end">{clock(duration)}</span>
    </span>
  </span>;
}
