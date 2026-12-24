import { ComicBalloon } from '../types/comic';

interface LetteringOverlayProps {
  balloons?: ComicBalloon[];
  visible: boolean;
}

export function LetteringOverlay({ balloons, visible }: LetteringOverlayProps) {
  if (!visible || !balloons || balloons.length === 0) return null;

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden select-none">
      {balloons.map((b) => {
        if (b.kind === 'sfx') {
          return (
            <div
              key={b.id}
              style={{
                left: `${b.x}%`,
                top: `${b.y}%`,
                maxWidth: `${b.maxWidth ?? 32}%`,
              }}
              className="absolute -rotate-6 font-headline font-black italic uppercase tracking-tight text-[#FFB703] [text-shadow:-2px_-2px_0_#000,2px_-2px_0_#000,-2px_2px_0_#000,2px_2px_0_#000,4px_4px_0_#E63946] text-[clamp(0.75rem,2.8cqw,1.45rem)] leading-none whitespace-nowrap"
            >
              {b.text}
            </div>
          );
        }

        if (b.kind === 'narration') {
          return (
            <div
              key={b.id}
              style={{
                left: `${b.x}%`,
                top: `${b.y}%`,
                maxWidth: `${b.maxWidth ?? 44}%`,
              }}
              className="absolute bg-[#FFB703] border-[2px] border-black px-[0.65em] py-[0.35em] text-[#00101b] shadow-[3px_3px_0_#000] text-[clamp(0.45rem,1.5cqw,0.82rem)] leading-[1.24] font-bold uppercase tracking-tight"
            >
              {b.text}
            </div>
          );
        }

        return (
          <div
            key={b.id}
            style={{
              left: `${b.x}%`,
              top: `${b.y}%`,
              maxWidth: `${b.maxWidth ?? 34}%`,
            }}
            className="absolute rounded-[8px] bg-[#F1FAEE] border-[2px] border-black px-[0.7em] py-[0.42em] text-[#00101b] shadow-[3px_3px_0_#000] text-[clamp(0.45rem,1.4cqw,0.78rem)] leading-[1.2] font-bold text-center"
          >
            {b.text}
            {b.tailSide === 'bottom' && (
              <span
                aria-hidden="true"
                className="absolute -bottom-[6px] left-1/2 h-[9px] w-[9px] -translate-x-1/2 rotate-45 border-r-[2px] border-b-[2px] border-black bg-[#F1FAEE]"
              />
            )}
            {b.tailSide === 'left' && (
              <span
                aria-hidden="true"
                className="absolute top-1/2 -left-[6px] h-[9px] w-[9px] -translate-y-1/2 rotate-45 border-b-[2px] border-l-[2px] border-black bg-[#F1FAEE]"
              />
            )}
            {b.tailSide === 'right' && (
              <span
                aria-hidden="true"
                className="absolute top-1/2 -right-[6px] h-[9px] w-[9px] -translate-y-1/2 rotate-45 border-t-[2px] border-r-[2px] border-black bg-[#F1FAEE]"
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
