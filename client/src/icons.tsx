import type { ReactNode } from 'react';

const icon = (content: ReactNode) => () => <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">{content}</svg>;
const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

export const People = icon(
  <g fill="currentColor">
    <circle cx="8.5" cy="7.5" r="3.8" /><path d="M1 20 Q1 12.8 8.5 12.8 Q16 12.8 16 20 Z" />
    <path d="M14.6 3.9 A3.8 3.8 0 1 1 14.6 11.1 A6 6 0 0 0 14.6 3.9 Z" /><path d="M16.2 13 Q23 13.4 23 20 H18.2 Q18.3 15.6 16.2 13 Z" />
  </g>,
);
export const Plus = icon(<path {...line} d="M12 5 V19 M5 12 H19" />);
export const Close = icon(<path {...line} d="M6 6 L18 18 M18 6 L6 18" />);
export const Gamepad = icon(
  <path fill="currentColor" fillRule="evenodd" d="M7 6 H17 Q20.5 6 21.6 11 L22.6 16 Q23 19 20.6 19 Q19 19 17.4 17 L16 15.4 H8 L6.6 17 Q5 19 3.4 19 Q1 19 1.4 16 L2.4 11 Q3.5 6 7 6 Z M7.2 8.6 V10.2 H5.6 V12 H7.2 V13.6 H9 V12 H10.6 V10.2 H9 V8.6 Z M15.4 9 A1.2 1.2 0 1 0 15.4 11.4 A1.2 1.2 0 1 0 15.4 9 Z M17.8 11.2 A1.2 1.2 0 1 0 17.8 13.6 A1.2 1.2 0 1 0 17.8 11.2 Z" />,
);
export const Chain = icon(<path {...line} d="M10 14 A4 4 0 0 0 15.7 14 L19.5 10.2 A4 4 0 0 0 13.8 4.5 L12.4 5.9 M14 10 A4 4 0 0 0 8.3 10 L4.5 13.8 A4 4 0 0 0 10.2 19.5 L11.6 18.1" />);
export const Play = icon(<path fill="currentColor" fillRule="evenodd" d="M12 2 A10 10 0 1 0 12 22 A10 10 0 1 0 12 2 Z M9.5 7.5 L17 12 L9.5 16.5 Z" />);
