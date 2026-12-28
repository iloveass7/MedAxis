/** The soft colour clouds behind every page. */
export function CanvasBackground() {
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
      <div className="bg-canvas-orb-secondary/55 absolute -top-24 left-1/4 size-136 rounded-full blur-3xl" />
      <div className="bg-canvas-orb-primary/25 absolute top-1/3 -right-24 size-120 rounded-full blur-3xl" />
      <div className="bg-canvas-orb-secondary/60 absolute -bottom-24 left-1/3 size-144 rounded-full blur-3xl" />
    </div>
  );
}
