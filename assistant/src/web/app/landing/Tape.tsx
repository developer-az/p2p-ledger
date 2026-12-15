const ITEMS: ReadonlyArray<readonly [string, string]> = [
  ['Coffee', '$4.50'],
  ['Rent', '$1,450'],
  ['Netflix', '$17.99'],
  ['Groceries', '$86.12'],
  ['Gas', '$41.30'],
  ['Paycheck', '+$2,100'],
  ['Apple', '$9.99'],
  ['Gym', '$29'],
  ['Pizza night', '$32.40'],
];

function Run({ hidden }: { hidden?: boolean }) {
  return (
    <ul className="lp-tape-run" aria-hidden={hidden ? true : undefined}>
      {ITEMS.map(([place, amount]) => (
        <li key={place}>
          <span className="lp-tape-place">{place}</span>
          <span className="lp-tape-amt">{amount}</span>
          <span className="lp-tape-star" aria-hidden="true">✦</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * A strip of caution tape with everyday places and amounts. Decorative: the whole strip is
 * hidden from assistive tech. It scrolls slowly (CSS only) and pauses on hover; under reduced
 * motion it holds still and wraps.
 */
export function Tape() {
  return (
    <div className="lp-tape" aria-hidden="true">
      <div className="lp-tape-band">
        <div className="lp-tape-track">
          <Run />
          <Run hidden />
        </div>
      </div>
    </div>
  );
}
