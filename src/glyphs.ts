// SVG outline geometry from Tabler Icons v3.51.0 (MIT).
// See THIRD_PARTY_NOTICES.md.
const paths = {
  "chevron-down": [
    "M6 9l6 6l6 -6"
  ],
  "chevron-right": [
    "M9 6l6 6l-6 6"
  ],
  "x": [
    "M18 6l-12 12",
    "M6 6l12 12"
  ],
  "search": [
    "M3 10a7 7 0 1 0 14 0a7 7 0 1 0 -14 0",
    "M21 21l-6 -6"
  ],
  "check": [
    "M5 12l5 5l10 -10"
  ],
  "flag": [
    "M5 5a5 5 0 0 1 7 0a5 5 0 0 0 7 0v9a5 5 0 0 1 -7 0a5 5 0 0 0 -7 0v-9",
    "M5 21v-7"
  ],
  "timezone": [
    "M20.884 10.554a9 9 0 1 0 -10.337 10.328",
    "M3.6 9h16.8",
    "M3.6 15h6.9",
    "M11.5 3a17 17 0 0 0 -1.502 14.954",
    "M12.5 3a17 17 0 0 1 2.52 7.603",
    "M14 18a4 4 0 1 0 8 0a4 4 0 1 0 -8 0",
    "M18 16.5v1.5l.5 .5"
  ],
  "current-location": [
    "M9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0",
    "M4 12a8 8 0 1 0 16 0a8 8 0 1 0 -16 0",
    "M12 2l0 2",
    "M12 20l0 2",
    "M20 12l2 0",
    "M2 12l2 0"
  ]
} as const;
export type SelectGlyph = keyof typeof paths;
export function selectGlyph(doc:Document,name:SelectGlyph,size:number):SVGSVGElement{
  const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg');
  for(const [key,value] of Object.entries({width:String(size),height:String(size),viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'2','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'}))svg.setAttribute(key,value);
  for(const d of paths[name]){
    const path=doc.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',d);svg.append(path);
  }
  return svg;
}
