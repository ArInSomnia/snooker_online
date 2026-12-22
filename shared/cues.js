export const DEFAULT_CUE_ID = 'ash-rosewood';

export const CUE_DESIGNS = [
  {
    id: 'ash-rosewood',
    name: 'Ash & Rosewood',
    subtitle: 'Traditional tournament ash shaft with hand-spliced rosewood butt and green veneers',
    tip: '#3b78ad',
    ferrule: '#dfb14b',
    shaftStart: '#efe0bc',
    shaftEnd: '#dfc48f',
    joint: '#dfb14b',
    butt: '#441c13',
    buttHighlight: '#6b2e20',
    spliceOuter: '#1c6f44',
    spliceInner: '#ead2a3',
    ring: '#dfb14b',
    bumper: '#171819'
  },
  {
    id: 'ebony-maple',
    name: 'Ebony & Maple',
    subtitle: 'Dark ebony butt with bright maple points, pale ash shaft, and brushed silver ferrule',
    tip: '#3f7db3',
    ferrule: '#d4d9de',
    shaftStart: '#f3e7ce',
    shaftEnd: '#e4d2ae',
    joint: '#c5ccd3',
    butt: '#181a1c',
    buttHighlight: '#34393f',
    spliceOuter: '#c6a35e',
    spliceInner: '#f2e5c6',
    ring: '#d4d9de',
    bumper: '#0d0e0f'
  },
  {
    id: 'walnut-brass',
    name: 'Walnut Brass',
    subtitle: 'Rich walnut butt with twin brass rings, brass joint collar, and golden ash shaft',
    tip: '#3b78ad',
    ferrule: '#e2b84f',
    shaftStart: '#ebd49f',
    shaftEnd: '#d4b26f',
    joint: '#e2b84f',
    butt: '#5c351e',
    buttHighlight: '#82502f',
    spliceOuter: '#dfb14b',
    spliceInner: '#351e11',
    ring: '#e2b84f',
    bumper: '#181412'
  },
  {
    id: 'matte-carbon',
    name: 'Matte Carbon',
    subtitle: 'Dark graphite shaft with matte slate grip, brass band, and crisp white ferrule',
    tip: '#4a8cc7',
    ferrule: '#f0ede6',
    shaftStart: '#41484d',
    shaftEnd: '#25292d',
    joint: '#dfb14b',
    butt: '#1a1f22',
    buttHighlight: '#323a3f',
    spliceOuter: '#dfb14b',
    spliceInner: '#4c575e',
    ring: '#dfb14b',
    bumper: '#0e1011'
  }
];

const CUE_MAP = new Map(CUE_DESIGNS.map((cue) => [cue.id, cue]));

export function sanitizeCueId(cueId) {
  if (typeof cueId === 'string' && CUE_MAP.has(cueId)) {
    return cueId;
  }
  return DEFAULT_CUE_ID;
}

export function getCueDesign(cueId) {
  return CUE_MAP.get(sanitizeCueId(cueId));
}
