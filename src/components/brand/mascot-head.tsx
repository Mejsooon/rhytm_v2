// The pixel head of the mascot, the face of the assistant
export function MascotHead({ className }: { className?: string }) {
  return (
    <svg viewBox="1 2 14 12" shapeRendering="crispEdges" aria-hidden="true" className={className}>
      <path fill="#fcfbf8" d="M3 3h10v1h-10zM2 4h11v8h-11z" />
      <path fill="#e3ddd0" d="M13 4h1v8h-1zM3 12h10v1h-10z" />
      <path
        fill="#17241c"
        d="M3 2h10v1h-10zM2 3h1v1h-1zM13 3h1v1h-1zM1 4h1v8h-1zM14 4h1v8h-1zM5 6h2v4h-2zM9 6h2v4h-2zM2 12h1v1h-1zM13 12h1v1h-1zM3 13h10v1h-10z"
      />
    </svg>
  );
}
