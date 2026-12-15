import { useId, useMemo, type CSSProperties, type ReactElement } from 'react';
import '../styles/celebrate.css';
import type { CelebrationEvent } from './bus.js';
import { BIRD_FLIGHT_S, ribbonLabel, trailPieces, type TrailPiece } from './plan.js';

const SPARK = 'M0 -6.5 L1.7 -1.7 L6.5 0 L1.7 1.7 L0 6.5 L-1.7 1.7 L-6.5 0 L-1.7 -1.7Z';

/** A folded-foil money bird. Facets are flat triangles so it reads as origami, not a cartoon. */
function MoneyBird(): ReactElement {
  const raw = useId().replace(/[^a-zA-Z0-9]/g, '');
  const id = (name: string) => `cb-${name}-${raw}`;
  return (
    <svg className="cb-bird" viewBox="0 0 170 120" width="100%" focusable="false">
      <defs>
        <linearGradient id={id('hi')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff8e4" />
          <stop offset="1" stopColor="#f3d68e" />
        </linearGradient>
        <linearGradient id={id('mid')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f2d48c" />
          <stop offset="1" stopColor="#c99d48" />
        </linearGradient>
        <linearGradient id={id('lo')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#d2a74f" />
          <stop offset="1" stopColor="#8c6c2c" />
        </linearGradient>
        <linearGradient id={id('deep')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#a98233" />
          <stop offset="1" stopColor="#5f4413" />
        </linearGradient>
      </defs>
      <g className="cb-wing cb-wing-far">
        <polygon points="78,50 58,12 104,44" fill={`url(#${id('lo')})`} />
        <polygon points="78,50 58,12 74,36" fill={`url(#${id('deep')})`} />
      </g>
      <g className="cb-body">
        <polygon points="6,72 54,54 60,68" fill={`url(#${id('lo')})`} />
        <polygon points="6,72 34,64 30,76" fill={`url(#${id('deep')})`} />
        <polygon points="54,54 100,40 108,58 60,68" fill={`url(#${id('mid')})`} />
        <polygon points="60,68 108,58 94,82" fill={`url(#${id('deep')})`} />
        <polygon points="100,40 128,28 133,46 108,58" fill={`url(#${id('hi')})`} />
        <polygon points="128,28 162,47 133,46" fill={`url(#${id('hi')})`} />
        <polygon points="133,46 162,47 140,54" fill={`url(#${id('mid')})`} />
        <path className="cb-crease" d="M54 54 100 40 128 28M108 58 60 68M100 40 108 58" />
        <circle cx="126" cy="38" r="2.3" fill="#3a2a0c" />
        <circle cx="126.8" cy="37.2" r="0.7" fill="#fff" />
      </g>
      <g className="cb-wing cb-wing-near">
        <polygon points="72,52 26,6 106,44" fill={`url(#${id('hi')})`} />
        <polygon points="72,52 26,6 62,36" fill={`url(#${id('mid')})`} />
        <path className="cb-crease" d="M72 52 26 6M62 36 106 44" />
      </g>
    </svg>
  );
}

function Coin({ spin }: { spin: number }): ReactElement {
  const raw = useId().replace(/[^a-zA-Z0-9]/g, '');
  const grad = `cb-coin-${raw}`;
  return (
    <svg className="cb-coin" viewBox="0 0 40 40" width="100%" focusable="false" style={{ '--spin': `${spin}s` } as CSSProperties}>
      <defs>
        <linearGradient id={grad} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff3cc" />
          <stop offset="0.55" stopColor="#e2b85c" />
          <stop offset="1" stopColor="#9a7430" />
        </linearGradient>
      </defs>
      <circle cx="20" cy="20" r="18" fill={`url(#${grad})`} />
      <circle cx="20" cy="20" r="18" fill="none" stroke="#7a5c1e" strokeOpacity="0.55" />
      <circle cx="20" cy="20" r="13.2" fill="none" stroke="#fff6dc" strokeOpacity="0.7" />
      <path d="M20.2 11.5v17M23.6 15.2c-.8-1.4-2.2-2-3.6-2-2.2 0-3.7 1.2-3.7 2.9 0 4 7.6 2.1 7.6 6.2 0 1.8-1.6 3-3.9 3-1.8 0-3.2-.8-4-2.2" fill="none" stroke="#6a4d16" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function Spark(): ReactElement {
  return (
    <svg className="cb-sparkle" viewBox="-8 -8 16 16" width="100%" focusable="false">
      <path d={SPARK} fill="#fff1c4" />
    </svg>
  );
}

function trailStyle(piece: TrailPiece): CSSProperties {
  return {
    '--delay': `${piece.delay.toFixed(2)}s`,
    '--drop': `${piece.drop.toFixed(1)}vh`,
    '--lift': `${piece.lift.toFixed(1)}vh`,
    '--scale': piece.scale.toFixed(2),
  } as CSSProperties;
}

function BirdScene({ event }: { event: CelebrationEvent }): ReactElement {
  const pieces = useMemo(() => trailPieces(5, event.id * 7919 + 17), [event.id]);
  const ribbon = event.kind === 'income' ? ribbonLabel(event.amountMinor) : null;
  return (
    <div className="cb cb-bird-scene" data-kind={event.kind} style={{ '--flight': `${BIRD_FLIGHT_S}s` } as CSSProperties}>
      <div className="cb-flash" />
      {pieces.map((piece, i) => (
        <div key={i} className="cb-fly cb-trail" data-piece={piece.kind} style={trailStyle(piece)}>
          <div className="cb-drop">
            <div className={piece.kind === 'coin' ? 'cb-coin-wrap' : 'cb-spark-wrap'}>
              {piece.kind === 'coin' ? <Coin spin={piece.spin} /> : <Spark />}
            </div>
          </div>
        </div>
      ))}
      <div className="cb-fly cb-lead">
        <div className="cb-tilt">
          <MoneyBird />
        </div>
        {ribbon ? <div className="cb-ribbon">{ribbon}</div> : null}
      </div>
    </div>
  );
}

const BURST = [0, 60, 120, 180, 240, 300];

function CoinScene({ event }: { event: CelebrationEvent }): ReactElement {
  return (
    <div className="cb cb-coin-scene" data-kind={event.kind}>
      <div className="cb-ripple" />
      <div className="cb-ripple cb-ripple-2" />
      {BURST.map((angle) => {
        const rad = (angle * Math.PI) / 180;
        const style = { '--dx': `${(Math.cos(rad) * 46).toFixed(1)}px`, '--dy': `${(Math.sin(rad) * 30).toFixed(1)}px` } as CSSProperties;
        return (
          <div key={angle} className="cb-burst" style={style}>
            <Spark />
          </div>
        );
      })}
      <div className="cb-coin-drop">
        <div className="cb-coin-flip">
          <Coin spin={1} />
        </div>
      </div>
    </div>
  );
}

/** One celebration, drawn. The layer keys this by event id so a new event restarts it from frame 0. */
export default function CelebrationScene({ event }: { event: CelebrationEvent }): ReactElement {
  return event.kind === 'spend' ? <CoinScene event={event} /> : <BirdScene event={event} />;
}
