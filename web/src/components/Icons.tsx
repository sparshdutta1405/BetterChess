import type { ReactNode } from "react";

const Svg = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">{children}</svg>
);

export const IconPlus = () => <Svg><path d="M12 5v14M5 12h14" /></Svg>;
export const IconUndo = () => <Svg><path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></Svg>;
export const IconFlip = () => <Svg><path d="M7 4v16M7 20l-3-3M7 20l3-3M17 20V4M17 4l-3 3M17 4l3 3" /></Svg>;
export const IconDownload = () => <Svg><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></Svg>;
export const IconFlag = () => <Svg><path d="M5 21V4M5 4h11l-2 4 2 4H5" /></Svg>;
export const IconHandshake = () => (
  <Svg>
    <path d="M2 11l4-4 4 2" />
    <path d="M22 11l-4-4-5 2-4 3a1.5 1.5 0 0 0 2 2l3-2 4 4" />
    <path d="M6 7l-1 7 5 5a1.5 1.5 0 0 0 2-2M9 16l2 2M11.5 13.5l2.5 2.5" />
  </Svg>
);
export const IconFirst = () => <Svg><path d="M6 5v14M18 6l-7 6 7 6" /></Svg>;
export const IconPrev = () => <Svg><path d="M15 6l-6 6 6 6" /></Svg>;
export const IconNext = () => <Svg><path d="M9 6l6 6-6 6" /></Svg>;
export const IconLast = () => <Svg><path d="M18 5v14M6 6l7 6-7 6" /></Svg>;
export const IconSound = ({ on }: { on: boolean }) => (
  <Svg>
    <path d="M4 9v6h4l5 4V5L8 9H4z" />
    {on ? <path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" /> : <path d="M16 9l5 6M21 9l-5 6" />}
  </Svg>
);
