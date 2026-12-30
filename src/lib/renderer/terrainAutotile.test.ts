import { describe, expect, it } from 'vitest';
import { BIT_E, BIT_N, BIT_S, BIT_W } from '@/art/terrainBase';
import { resolveTerrainRenderLayers } from './terrainAutotile';

function make3x3(
  center: string,
  neighbors: Partial<Record<'n' | 'e' | 's' | 'w' | 'nw' | 'ne' | 'se' | 'sw', string>> = {},
  fill = 'plain'
): string[][] {
  return [
    [neighbors.nw ?? fill, neighbors.n ?? fill, neighbors.ne ?? fill],
    [neighbors.w ?? fill, center, neighbors.e ?? fill],
    [neighbors.sw ?? fill, neighbors.s ?? fill, neighbors.se ?? fill],
  ];
}

describe('terrainAutotile permutation & smooth transition resolver', () => {
  it('resolves all 16 road adjacency permutations (isolated, dead-ends, straights, curves, T-junctions, 4-way intersection)', () => {
    for (let mask = 0; mask < 16; mask += 1) {
      const tiles = make3x3('road', {
        n: (mask & BIT_N) !== 0 ? 'road' : 'plain',
        e: (mask & BIT_E) !== 0 ? 'road' : 'plain',
        s: (mask & BIT_S) !== 0 ? 'road' : 'plain',
        w: (mask & BIT_W) !== 0 ? 'road' : 'plain',
      });
      const res = resolveTerrainRenderLayers('road', tiles, 1, 1, false, 0);
      expect(res.baseKey).toBe(`terrain:road_${mask}:0`);
    }

    // Roads connect smoothly to bridges and all property types
    const junctionWithProps = make3x3('road', {
      n: 'city',
      e: 'bridge',
      s: 'factory',
      w: 'hq',
    });
    expect(resolveTerrainRenderLayers('road', junctionWithProps, 1, 1, false, 0).baseKey).toBe(
      'terrain:road_15:0'
    );

    // Non-road edges bordering forest/mountain/shoal receive smooth transition fringes
    const scenicRoad = make3x3('road', {
      w: 'road',
      e: 'road',
      n: 'forest',
      s: 'shoal',
    });
    const scenicRes = resolveTerrainRenderLayers('road', scenicRoad, 1, 1, false, 0);
    expect(scenicRes.baseKey).toBe('terrain:road_10:0');
    expect(scenicRes.overlays).toContain('trans:forest_edge_n:0');
    expect(scenicRes.overlays).toContain('trans:sand_edge_s:0');
  });

  it('resolves all 16 river permutations, off-map flow, and estuary mouths', () => {
    for (let mask = 0; mask < 16; mask += 1) {
      const tiles = make3x3('river', {
        n: (mask & BIT_N) !== 0 ? 'river' : 'plain',
        e: (mask & BIT_E) !== 0 ? 'river' : 'plain',
        s: (mask & BIT_S) !== 0 ? 'river' : 'plain',
        w: (mask & BIT_W) !== 0 ? 'river' : 'plain',
      });
      const res = resolveTerrainRenderLayers('river', tiles, 1, 1, false, 4);
      expect(res.baseKey).toBe(`terrain:river_${mask}:1`);
    }

    // River touching map top border flows seamlessly off-map when continuing south
    const edgeRiver = [
      ['plain', 'river', 'plain'],
      ['plain', 'bridge', 'plain'],
    ];
    const edgeRes = resolveTerrainRenderLayers('river', edgeRiver, 1, 0, false, 0);
    expect(edgeRes.baseKey).toBe(`terrain:river_${BIT_N | BIT_S}:0`);
  });

  it('resolves all 16 shoal land-adjacency permutations and river estuaries', () => {
    for (let mask = 0; mask < 16; mask += 1) {
      const tiles = make3x3(
        'shoal',
        {
          n: (mask & BIT_N) !== 0 ? 'plain' : 'sea',
          e: (mask & BIT_E) !== 0 ? 'city' : 'sea',
          s: (mask & BIT_S) !== 0 ? 'forest' : 'sea',
          w: (mask & BIT_W) !== 0 ? 'road' : 'sea',
        },
        'sea'
      );
      const res = resolveTerrainRenderLayers('shoal', tiles, 1, 1, false, 2);
      expect(res.baseKey).toBe(`terrain:shoal_${mask}:2`);
    }

    const riverMouth = make3x3('shoal', { w: 'river' }, 'sea');
    const mouthRes = resolveTerrainRenderLayers('shoal', riverMouth, 1, 1, false, 1);
    expect(mouthRes.overlays).toContain('trans:estuary_w:1');
  });

  it('resolves all 16 forest and mountain continuous-merging permutations', () => {
    for (let mask = 0; mask < 16; mask += 1) {
      const fTiles = make3x3('forest', {
        n: (mask & BIT_N) !== 0 ? 'forest' : 'plain',
        e: (mask & BIT_E) !== 0 ? 'forest' : 'plain',
        s: (mask & BIT_S) !== 0 ? 'forest' : 'plain',
        w: (mask & BIT_W) !== 0 ? 'forest' : 'plain',
      });
      expect(resolveTerrainRenderLayers('forest', fTiles, 1, 1, false, 0).baseKey).toBe(
        `terrain:forest_${mask}:0`
      );

      const mTiles = make3x3('mountain', {
        n: (mask & BIT_N) !== 0 ? 'mountain' : 'plain',
        e: (mask & BIT_E) !== 0 ? 'mountain' : 'plain',
        s: (mask & BIT_S) !== 0 ? 'mountain' : 'plain',
        w: (mask & BIT_W) !== 0 ? 'mountain' : 'plain',
      });
      expect(resolveTerrainRenderLayers('mountain', mTiles, 1, 1, false, 0).baseKey).toBe(
        `terrain:mountain_${mask}:0`
      );
    }
  });

  it('resolves horizontal & vertical bridges over both sea and river with bridgehead caps', () => {
    const seaBridgeH = make3x3('bridge', { w: 'road', e: 'bridge', n: 'sea', s: 'sea' }, 'sea');
    const resHSea = resolveTerrainRenderLayers('bridge', seaBridgeH, 1, 1, false, 1);
    expect(resHSea.baseKey).toBe('terrain:bridge_h_sea:1');
    expect(resHSea.overlays).toEqual(['trans:bridge_cap_w:0']);

    const riverBridgeV = make3x3('bridge', { n: 'road', s: 'plain', e: 'river', w: 'river' });
    const resVRiv = resolveTerrainRenderLayers('bridge', riverBridgeV, 1, 1, false, 2);
    expect(resVRiv.baseKey).toBe('terrain:bridge_v_river:2');
    expect(resVRiv.overlays).toEqual(['trans:bridge_cap_n:0', 'trans:bridge_cap_s:0']);
  });

  it('resolves sea and reef coastlines (cardinal, concave inner bays, convex headlands, shallow shelves, estuaries)', () => {
    const baySea = make3x3(
      'sea',
      { n: 'plain', w: 'forest', se: 'city', e: 'shoal', s: 'river' },
      'sea'
    );
    const bayRes = resolveTerrainRenderLayers('sea', baySea, 1, 1, false, 1);
    expect(bayRes.baseKey).toBe('terrain:sea:1');
    expect(bayRes.overlays).toContain('trans:coast_n:1');
    expect(bayRes.overlays).toContain('trans:coast_w:1');
    expect(bayRes.overlays).toContain('trans:coast_in_nw:1');
    expect(bayRes.overlays).toContain('trans:coast_s:1');
    expect(bayRes.overlays).toContain('trans:shallow_e:0');
    expect(bayRes.overlays).toContain('trans:estuary_s:1');

    // Convex outer headland corner when only diagonal neighbor is land
    const headlandReef = make3x3('reef', { nw: 'city', se: 'shoal' }, 'sea');
    const headRes = resolveTerrainRenderLayers('reef', headlandReef, 1, 1, false, 0);
    expect(headRes.baseKey).toBe('terrain:reef:0');
    expect(headRes.overlays).toContain('trans:coast_nw:0');
    expect(headRes.overlays).toContain('trans:shallow_se:0');
  });

  it('resolves smooth land transitions, property road aprons, port quays, and silo states', () => {
    const plainMixed = make3x3('plain', { n: 'forest', e: 'mountain', s: 'shoal', nw: 'mountain' });
    const plainRes = resolveTerrainRenderLayers('plain', plainMixed, 1, 1, false, 0);
    expect(plainRes.overlays).toContain('trans:forest_edge_n:0');
    expect(plainRes.overlays).toContain('trans:mountain_edge_e:0');
    expect(plainRes.overlays).toContain('trans:sand_edge_s:0');

    const cityByRoad = make3x3('city', { s: 'road', e: 'shoal' });
    const cityRes = resolveTerrainRenderLayers('city', cityByRoad, 1, 1, false, 3);
    expect(cityRes.baseKey).toBe('terrain:city:1');
    expect(cityRes.overlays).toContain('trans:road_apron_s:0');
    expect(cityRes.overlays).toContain('trans:sand_edge_e:0');

    const portByLand = make3x3('port', { w: 'road', n: 'plain' }, 'sea');
    const portRes = resolveTerrainRenderLayers('port', portByLand, 1, 1, false, 1);
    expect(portRes.baseKey).toBe('terrain:port:1');
    expect(portRes.overlays).toContain('trans:port_land_w:0');
    expect(portRes.overlays).toContain('trans:port_land_n:0');
    expect(portRes.overlays).toContain('trans:road_apron_w:0');

    const siloGrid = make3x3('silo', { e: 'road', w: 'shoal' });
    expect(resolveTerrainRenderLayers('silo', siloGrid, 1, 1, false, 0).baseKey).toBe(
      'terrain:silo:0'
    );
    const spentRes = resolveTerrainRenderLayers('silo', siloGrid, 1, 1, true, 0);
    expect(spentRes.baseKey).toBe('terrain:silo_spent:0');
    expect(spentRes.overlays).toContain('trans:road_apron_e:0');
    expect(spentRes.overlays).toContain('trans:sand_edge_w:0');

    expect(
      resolveTerrainRenderLayers('custom_unknown', make3x3('custom_unknown'), 1, 1, false, 0)
        .baseKey
    ).toBe('terrain:custom_unknown:0');
  });
});
