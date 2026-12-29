interface Look {
  hairStyle: 'short' | 'long';
  background: string;
  hair: string;
  skin: string;
  shade: string;
  shirt: string;
  tie: string;
}

/** Looks for the fictional demo doctors. Anyone else is shown by their initials. */
const looks: Record<string, Look> = {
  'BMDC-41209': {
    hairStyle: 'long',
    background: '#fdf3dc',
    hair: '#3a2430',
    skin: '#eebd94',
    shade: '#dc9a72',
    shirt: '#1f4e79',
    tie: '#1f4e79',
  },
  'BMDC-38914': {
    hairStyle: 'short',
    background: '#dff1ee',
    hair: '#1d2b3a',
    skin: '#dba57c',
    shade: '#c4855c',
    shirt: '#cfe3fb',
    tie: '#2554c7',
  },
  'BMDC-50211': {
    hairStyle: 'long',
    background: '#e4eafc',
    hair: '#1b2438',
    skin: '#f5caa4',
    shade: '#e6a27c',
    shirt: '#0d9488',
    tie: '#0d9488',
  },
  'BMDC-44718': {
    hairStyle: 'short',
    background: '#fdf3dc',
    hair: '#17384f',
    skin: '#fbd0a6',
    shade: '#ec8a6c',
    shirt: '#bfe9e2',
    tie: '#1f5f86',
  },
  'BMDC-47302': {
    hairStyle: 'long',
    background: '#fbe6e4',
    hair: '#4a2c20',
    skin: '#e9b48a',
    shade: '#d3916a',
    shirt: '#7c4a86',
    tie: '#7c4a86',
  },
  'BMDC-39655': {
    hairStyle: 'short',
    background: '#e9e6fa',
    hair: '#4b5160',
    skin: '#e4b088',
    shade: '#cd8c66',
    shirt: '#f4ecd8',
    tie: '#8a3b4a',
  },
};

export const initialsOf = (name: string) =>
  name
    .replace(/^Dr\.?\s+/i, '')
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('');

function Portrait({
  look,
  closeUp,
  className,
}: {
  look: Look;
  closeUp: boolean;
  className: string;
}) {
  const { hairStyle, background, hair, skin, shade, shirt, tie } = look;
  const long = hairStyle === 'long';
  return (
    <svg
      viewBox={closeUp ? '65 25 270 270' : '0 0 400 400'}
      preserveAspectRatio="xMidYMax meet"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      style={{ backgroundColor: background }}
    >
      {long && (
        <path
          fill={hair}
          d="M200 40C134 40 118 96 124 152c4 46-14 74-4 112 34 20 126 20 160 0 10-38-8-66-4-112 6-56-10-112-76-112Z"
        />
      )}
      {/* Coat */}
      <path fill="#fff" d="M40 400c2-78 26-112 104-138l56-18 56 18c78 26 102 60 104 138Z" />
      <path
        fill="#dcebf0"
        d="M40 400c1-40 8-68 26-90 14 26 20 56 20 90ZM360 400c-1-40-8-68-26-90-14 26-20 56-20 90Z"
      />
      {/* Shirt, with a tie or a V-neck */}
      <path fill={shirt} d="M152 252h96l22 20-70 128-70-128Z" />
      <path fill={shade} d="M166 196h68v54l-34 30-34-30Z" />
      {long ? (
        <path fill={skin} d="m166 244 34 52 34-52-34 14Z" />
      ) : (
        <>
          <path
            fill="#fff"
            fillOpacity={0.45}
            d="m166 240-20 20 32 34 22-20ZM234 240l20 20-32 34-22-20Z"
          />
          <path fill={tie} d="m188 272h24l8 18-10 14 12 58-22 30-22-30 12-58-10-14Z" />
        </>
      )}
      {/* Lapels */}
      <path fill="#eef5f8" d="m150 250-26 22 10 30-16 12 82 86ZM250 250l26 22-10 30 16 12-82 86Z" />
      {/* Head */}
      <g fill={skin}>
        <ellipse cx="149" cy="152" rx="13" ry="20" />
        <ellipse cx="251" cy="152" rx="13" ry="20" />
      </g>
      <g fill={shade}>
        <ellipse cx="151" cy="154" rx="6" ry="11" />
        <ellipse cx="249" cy="154" rx="6" ry="11" />
      </g>
      <path
        fill={skin}
        d="M152 122c0 74 20 106 48 106s48-32 48-106c0-28-20-42-48-42s-48 14-48 42Z"
      />
      {long ? (
        <path
          fill={hair}
          d="M146 172c-6-30 2-46 22-56 18-9 32-20 40-34 8 20 24 30 34 40 12 12 16 28 12 50 16-40 12-110-54-110s-70 70-54 110Z"
        />
      ) : (
        <path
          fill={hair}
          d="M150 162c-3-10-4-16-8-24-18-44 2-88 52-94 24-3 42 6 50 20 30 2 40 36 18 74-5 8-9 14-12 24-1-24-10-34-14-52-26-10-52-6-68 0 0 16-16 16-18 52Z"
        />
      )}
      {/* Stethoscope */}
      <g fill="none" stroke="#1f4e6e" strokeWidth="8" strokeLinecap="round">
        <path d="M156 246c-34 16-40 44-40 78M244 246c34 16 40 44 40 74" />
        <path d="M98 352v-8c0-12 8-20 18-20s18 8 18 20v8" />
      </g>
      <path
        fill="none"
        stroke="#b9c9d3"
        strokeWidth="6"
        strokeLinecap="round"
        d="M98 354v28M134 354v28"
      />
      <circle cx="284" cy="336" r="20" fill="#1f4e6e" />
      <circle cx="284" cy="336" r="12" fill="#fff" />
      <path stroke="#0d9488" strokeWidth="4" d="M284 329v14M277 336h14" />
    </svg>
  );
}

/** Always shown beside the doctor's name, so screen readers skip it. */
export function DoctorAvatar({
  doctor,
  closeUp = false,
  className,
}: {
  doctor: { name: string; bmdcNumber: string };
  /** Shows mostly the head, for small sizes. */
  closeUp?: boolean;
  className: string;
}) {
  const look = looks[doctor.bmdcNumber];
  if (look) return <Portrait look={look} closeUp={closeUp} className={className} />;
  return (
    <span
      aria-hidden="true"
      className={`font-display flex shrink-0 items-center justify-center bg-teal-50 font-semibold text-teal-700 ${className}`}
    >
      {initialsOf(doctor.name)}
    </span>
  );
}
