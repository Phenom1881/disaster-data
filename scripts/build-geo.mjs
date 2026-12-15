// Builds the homepage's static map geometry (geo/states.json) from us-atlas 3: U.S. Census Bureau cartographic
// boundaries, pre-projected to Albers USA in a 975 x 610 frame. Boundaries
// change rarely, so this runs by hand, not in the weekly build:
//   npm install us-atlas@3 topojson-client@3 d3-geo@3
//   node scripts/build-geo.mjs geo
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {feature} from 'topojson-client';
import {geoPath} from 'd3-geo';
const out = process.argv[2];
mkdirSync(out, {recursive: true});
const AB = {'01':'AL','02':'AK','04':'AZ','05':'AR','06':'CA','08':'CO','09':'CT','10':'DE','11':'DC','12':'FL','13':'GA','15':'HI','16':'ID','17':'IL','18':'IN','19':'IA','20':'KS','21':'KY','22':'LA','23':'ME','24':'MD','25':'MA','26':'MI','27':'MN','28':'MS','29':'MO','30':'MT','31':'NE','32':'NV','33':'NH','34':'NJ','35':'NM','36':'NY','37':'NC','38':'ND','39':'OH','40':'OK','41':'OR','42':'PA','44':'RI','45':'SC','46':'SD','47':'TN','48':'TX','49':'UT','50':'VT','51':'VA','53':'WA','54':'WV','55':'WI','56':'WY'};
const path = geoPath(null);
function d(geom, digits) {
  // geoPath(null) emits absolute coordinates; round them to keep files small.
  const raw = path(geom) || '';
  const f = Math.pow(10, digits);
  return raw.replace(/-?\d+\.?\d*(e-?\d+)?/g, n => String(Math.round(parseFloat(n) * f) / f));
}
const st = JSON.parse(readFileSync('node_modules/us-atlas/states-albers-10m.json'));
const states = feature(st, st.objects.states).features
  .filter(f => AB[f.id])
  .map(f => {
    // Label at the centroid of the largest polygon, so Michigan's label sits on
    // the lower peninsula and Hawaii's on the Big Island.
    let g = f.geometry;
    if (g.type === 'MultiPolygon') {
      let best = null, area = -1;
      for (const poly of g.coordinates) {
        const a = Math.abs(path.area({type: 'Polygon', coordinates: poly}));
        if (a > area) { area = a; best = poly; }
      }
      g = {type: 'Polygon', coordinates: best};
    }
    const [cx, cy] = path.centroid(g);
    const [[x0, y0], [x1, y1]] = path.bounds(f);
    return {ab: AB[f.id], fips: f.id, name: f.properties.name, d: d(f, 1),
            cx: Math.round(cx * 10) / 10, cy: Math.round(cy * 10) / 10,
            area: Math.round(path.area(f)), box: [x0, y0, x1, y1].map(v => Math.round(v))};
  })
  .sort((a, b) => a.ab.localeCompare(b.ab));
writeFileSync(out + '/states.json', JSON.stringify({w: 975, h: 610, states, source: 'us-atlas 3.0.1 states-albers-10m (U.S. Census Bureau cartographic boundaries)'}));
console.log('states', states.length);
