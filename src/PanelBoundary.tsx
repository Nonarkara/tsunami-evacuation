import { Component, type ReactNode } from 'react';

type Props = { language: 'en' | 'th'; title: string; active: boolean; children: ReactNode };

// Keep the other workspaces mounted, including local drafts. React.lazy caches
// a rejected import, so offer a fresh document without reloading this one.
export class PanelBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const { language, title, active } = this.props;
    if (!active) return null;
    const message = language === 'th' ? {
      lang: 'th',
      error: `เปิด “${title}” ไม่ได้`,
      draft: 'เปิดแท็บนี้ไว้เพื่อกลับไปใช้ข้อมูลที่กรอกในหน้าอื่น',
      retry: 'ลองอีกครั้งในแท็บใหม่',
    } : {
      lang: 'en',
      error: `Could not open ${title}.`,
      draft: 'Keep this tab open to return to drafts in other sections.',
      retry: 'Try again in a new tab',
    };
    return <div lang={message.lang} className="panel-recovery">
      <p role="alert">{message.error}</p>
      <p>{message.draft}</p>
      <a href={location.href} target="_blank" rel="noopener noreferrer">{message.retry}</a>
    </div>;
  }
}
