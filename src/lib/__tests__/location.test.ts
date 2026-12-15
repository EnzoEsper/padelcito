import { parseGeographyPoint } from '@/lib/location';

describe('parseGeographyPoint', () => {
  it('parses hex EWKB returned by PostgREST for geography columns', () => {
    const coords = parseGeographyPoint('0101000020E6100000A913D044D8304DC0304CA60A464D41C0');
    expect(coords?.lng).toBeCloseTo(-58.3816, 6);
    expect(coords?.lat).toBeCloseTo(-34.6037, 6);

    const other = parseGeographyPoint('0101000020E61000008305E6D7C57C4DC06638544266713BC0');
    expect(other?.lng).toBeCloseTo(-58.9747877, 6);
    expect(other?.lat).toBeCloseTo(-27.4429666, 6);
  });

  it('keeps parsing WKT and GeoJSON', () => {
    expect(parseGeographyPoint('POINT(-58.38 -34.6)')).toEqual({ lat: -34.6, lng: -58.38 });
    expect(parseGeographyPoint({ type: 'Point', coordinates: [-58.38, -34.6] })).toEqual({
      lat: -34.6,
      lng: -58.38,
    });
  });

  it('rejects non-point or malformed input', () => {
    // LINESTRING type (2) in EWKB.
    expect(parseGeographyPoint('0102000020E6100000')).toBeNull();
    expect(parseGeographyPoint('not-a-point')).toBeNull();
    expect(parseGeographyPoint(null)).toBeNull();
  });
});
