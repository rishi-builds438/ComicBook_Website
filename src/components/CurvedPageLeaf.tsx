import { memo, type CSSProperties, type ReactNode } from 'react';

const STRIP_COUNT = 7;

interface CurvedPageLeafProps {
  frontImgUrl?: string;
  backImgUrl?: string;
  frontPageNum?: number | null;
  backPageNum?: number | null;
  isSingleMode: boolean;
  issueTitle: string;
  hingeSide: 'left' | 'right';
  progress: number;
  grabYNorm?: number;
}

/**
 * Multi-strip nested 3D flexible comic page mesh.
 * Tuned to 7 cylindrical strips with GPU-composited gradient shading
 * so curved page-flips stay silky-smooth on both mobile and desktop.
 */
export const CurvedPageLeaf = memo(function CurvedPageLeaf({
  frontImgUrl,
  backImgUrl,
  frontPageNum,
  backPageNum,
  isSingleMode,
  issueTitle,
  hingeSide,
  progress,
  grabYNorm = 0.5,
}: CurvedPageLeafProps) {
  const p = Math.max(0, Math.min(1, progress));
  const sinP = Math.sin(p * Math.PI);
  const sign = hingeSide === 'left' ? -1 : 1;

  // Compute graceful world angles across strips so outer edge leads & bows
  const worldAngles: number[] = [];
  for (let i = 0; i < STRIP_COUNT; i += 1) {
    const tEdge = i / (STRIP_COUNT - 1); // 0 at spine, 1 at outer free edge
    const waveOffset = (tEdge - 0.5) * 0.48 * sinP;
    const bellyLift = Math.sin(tEdge * Math.PI) * 0.08 * sinP;
    const localP = Math.max(0, Math.min(1, p + waveOffset + bellyLift));
    worldAngles.push(localP * 180);
  }

  // Gentle vertical corner bow biased by where the reader grabbed/dragged
  const cornerTiltX = (grabYNorm - 0.5) * -9.5 * sinP;

  // Build nested strip chain from outer edge back inward to spine (index 0)
  const renderStrip = (i: number): ReactNode => {
    const worldDeg = worldAngles[i];
    const prevDeg = i === 0 ? 0 : worldAngles[i - 1];
    const relDeg = (worldDeg - prevDeg) * sign;

    const frontSlice = hingeSide === 'left' ? i : STRIP_COUNT - 1 - i;
    const backSpreadSlice = hingeSide === 'left' ? STRIP_COUNT - 1 - i : i;
    const backBleedSlice = frontSlice;

    const rad = (worldDeg * Math.PI) / 180;
    const curveShade = Math.sin(rad);
    const frontDarken = curveShade * (i / STRIP_COUNT) * 0.24;
    const frontSheen = Math.pow(Math.max(0, Math.sin(rad + 0.35)), 3) * 0.24 * sinP;
    const backDarken = curveShade * 0.16;
    const backSheen = Math.pow(Math.max(0, Math.sin(rad - 0.25)), 3) * 0.26 * sinP;

    const child = i < STRIP_COUNT - 1 ? renderStrip(i + 1) : null;

    const isRoot = i === 0;
    const isOuter = i === STRIP_COUNT - 1;

    const frontEdgeBorder =
      hingeSide === 'left'
        ? `${isOuter ? 'border-r-4' : ''} ${isRoot ? 'border-l-2' : ''} border-y-4 border-black`
        : `${isOuter ? 'border-l-4' : ''} ${isRoot ? 'border-r-2' : ''} border-y-4 border-black`;

    const backEdgeBorder =
      hingeSide === 'left'
        ? `${isOuter ? 'border-l-4' : ''} ${isRoot ? 'border-r-2' : ''} border-y-4 border-black`
        : `${isOuter ? 'border-r-4' : ''} ${isRoot ? 'border-l-2' : ''} border-y-4 border-black`;

    const stripStyle: CSSProperties = isRoot
      ? {
          position: 'absolute',
          top: 0,
          bottom: 0,
          [hingeSide]: 0,
          width: `${100 / STRIP_COUNT}%`,
          transformOrigin: `${hingeSide} center`,
          transformStyle: 'preserve-3d',
          transform: `rotateX(${cornerTiltX.toFixed(2)}deg) rotateY(${relDeg.toFixed(2)}deg) translateZ(${(sinP * 14).toFixed(2)}px)`,
        }
      : {
          position: 'absolute',
          top: 0,
          bottom: 0,
          [hingeSide]: 'calc(100% - 0.8px)',
          width: '100%',
          transformOrigin: `${hingeSide} center`,
          transformStyle: 'preserve-3d',
          transform: `rotateY(${relDeg.toFixed(2)}deg)`,
        };

    const fullImgBoxStyle = (sliceIdx: number): CSSProperties => ({
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: `-${sliceIdx * 100}%`,
      width: `${STRIP_COUNT * 100}%`,
      height: '100%',
    });

    return (
      <div key={i} style={stripStyle} className={`pointer-events-none ${isRoot ? 'will-change-transform' : ''}`}>
        {/* FRONT PRINTED FACE */}
        <div className={`flip-face bg-[#F1FAEE] ${frontEdgeBorder}`}>
          <div style={fullImgBoxStyle(frontSlice)} className="relative">
            {frontImgUrl ? (
              <img
                src={frontImgUrl}
                alt=""
                aria-hidden="true"
                draggable={false}
                decoding="async"
                className="block h-full w-full object-contain bg-[#F1FAEE]"
              />
            ) : (
              <div className="flip-paper-back h-full w-full" />
            )}
            {frontPageNum ? (
              <div
                className={`absolute bottom-2 bg-white border-2 border-black px-2 py-0.5 font-headline font-black text-[11px] text-black ${
                  hingeSide === 'left' || isSingleMode ? 'right-2' : 'left-2'
                }`}
              >
                {frontPageNum}
              </div>
            ) : null}
          </div>

          <div
            aria-hidden="true"
            style={{
              background: `linear-gradient(90deg, rgba(0,0,0,${(frontDarken * 0.7).toFixed(3)}) 0%, rgba(255,255,255,${frontSheen.toFixed(3)}) 48%, rgba(0,0,0,${frontDarken.toFixed(3)}) 100%)`,
            }}
            className="pointer-events-none absolute inset-0"
          />
        </div>

        {/* BACK REVERSE FACE */}
        <div
          className={`flip-face flip-face-back ${
            isSingleMode ? 'flip-paper-back' : 'bg-[#F1FAEE]'
          } ${backEdgeBorder}`}
        >
          {isSingleMode ? (
            <div style={fullImgBoxStyle(backBleedSlice)} className="relative">
              {frontImgUrl && (
                <img
                  src={frontImgUrl}
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                  decoding="async"
                  className="block h-full w-full object-contain opacity-[0.12] grayscale contrast-125"
                />
              )}
              <div className="absolute bottom-2 left-2 font-mono text-[10px] font-bold uppercase tracking-widest text-[#00101b]/25">
                {issueTitle} · p.{frontPageNum}
              </div>
            </div>
          ) : (
            <div style={fullImgBoxStyle(backSpreadSlice)} className="relative">
              {backImgUrl ? (
                <img
                  src={backImgUrl}
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                  decoding="async"
                  className="block h-full w-full object-contain bg-[#F1FAEE]"
                />
              ) : (
                <div className="flip-paper-back flex h-full w-full items-center justify-center p-6 text-center">
                  <span className="font-headline font-black italic uppercase tracking-widest text-xs text-[#00101b]/25">
                    End of Issue
                  </span>
                </div>
              )}
              {backPageNum ? (
                <div
                  className={`absolute bottom-2 bg-white border-2 border-black px-2 py-0.5 font-headline font-black text-[11px] text-black ${
                    hingeSide === 'left' ? 'left-2' : 'right-2'
                  }`}
                >
                  {backPageNum}
                </div>
              ) : null}
            </div>
          )}

          <div
            aria-hidden="true"
            style={{
              background: `linear-gradient(90deg, rgba(0,0,0,${backDarken.toFixed(3)}) 0%, rgba(255,255,255,${backSheen.toFixed(3)}) 52%, rgba(0,0,0,${(backDarken * 0.7).toFixed(3)}) 100%)`,
            }}
            className="pointer-events-none absolute inset-0"
          />
        </div>

        {/* Cheap GPU-composited edge shadow along free outer tip */}
        {isOuter && sinP > 0.04 && (
          <div
            aria-hidden="true"
            style={{
              opacity: (sinP * 0.42).toFixed(3),
              background: `linear-gradient(${sign === 1 ? '270deg' : '90deg'}, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0) 100%)`,
            }}
            className="pointer-events-none absolute inset-0"
          />
        )}

        {child}
      </div>
    );
  };

  return (
    <div
      style={{ transformStyle: 'preserve-3d' }}
      className="pointer-events-none absolute inset-0 z-20"
    >
      {renderStrip(0)}
    </div>
  );
});
