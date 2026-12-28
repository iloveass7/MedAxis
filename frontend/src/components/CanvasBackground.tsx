import { useLocation } from 'react-router';

const disc = 'absolute rounded-full';

/** The home page panel's background, filling every other page. */
export function CanvasBackground() {
  const { pathname } = useLocation();
  if (pathname === '/') return null;
  return (
    <div
      className="from-canvas-panel to-canvas-panel-end pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-linear-to-b print:hidden"
      aria-hidden="true"
    >
      <div
        className={`${disc} bg-canvas-disc bottom-28 -left-28 size-40 blur-[30px] lg:left-14 lg:size-44 lg:[@media(max-height:760px)]:bottom-6 lg:[@media(max-height:760px)]:size-32`}
      />
      <div
        className={`${disc} bg-canvas-disc-soft top-6 -right-20 size-36 blur-[28px] lg:-top-14 lg:right-[4%] lg:size-44`}
      />
      <div
        className={`${disc} bg-canvas-disc-pale/80 -right-16 -bottom-24 size-72 blur-[48px] lg:right-[3%] lg:size-104`}
      />
    </div>
  );
}

/** The same circles, placed inside a frosted panel. The panel must be `relative isolate`. */
export function PanelDiscs() {
  return (
    <div
      className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[inherit]"
      aria-hidden="true"
    >
      <div
        className={`${disc} bg-canvas-disc -top-10 -left-14 size-28 blur-[26px] lg:top-[18%] lg:left-[3%] lg:size-40 lg:blur-[30px]`}
      />
      <div
        className={`${disc} bg-canvas-disc-soft -top-10 right-[4%] size-24 blur-[22px] lg:size-36 lg:blur-[26px]`}
      />
      <div
        className={`${disc} bg-canvas-disc-pale/80 -right-8 -bottom-20 size-52 blur-[36px] lg:right-[3%] lg:size-72 lg:blur-[44px]`}
      />
    </div>
  );
}
