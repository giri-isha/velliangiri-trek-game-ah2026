# Assets

All CC0: no attribution or licence conditions. Only CC0 assets go in this folder. Everything is from Poly Haven (https://polyhaven.com) except `people/`.

| File | Poly Haven asset | Changes |
|---|---|---|
| grass(_n).webp | sparse_grass | 1k; roughness packed into alpha |
| trail(_n).webp | rocky_trail | same |
| streambed(_n).webp | river_small_rocks | same |
| litter(_n).webp | leaves_forest_ground | same |
| wetrock(_n).webp | dark_rock | same |
| summit(_n).webp | forest_ground_04 | same |
| bark(_n).webp | bark_brown_02 | same |
| sky.webp, sky.hdr | qwantani_night_puresky | sky.webp: tonemapped JPG cut to 4096 px, regraded darker and bluer, fading to the fog colour #060a1a below the horizon; sky.hdr: 1k, for lighting |
| rock_07.glb, rock_09.glb | rock_07, rock_09 | simplified to ~350 vertices (the normal maps keep the detail), WebP textures |
| shrub_03.glb, fern_02.glb, brass_diya_lantern.glb | same names | WebP textures, 512 px |
| tree_a.glb | island_tree_01 | tree LOD (see below): 2000 leaf cards ×3.45, branches under 0.5 m dropped; 5,882 tris; 5.1 m tall |
| tree_b.glb | jacaranda_tree | tree LOD: 1500 leaf cards ×5.41, branches under 3 m dropped; 5,410 tris; 19.8 m tall (scale it down in the game) |
| tree_c.glb | tree_small_02 | tree LOD: 2400 leaf cards ×2.60, branches under 0.6 m dropped; 5,778 tris; 4.6 m tall |
| boulder_a.glb | namaqualand_boulder_03 | turned 128° about Y so its flat faces line up with X/Z, origin moved to bottom centre, simplified to 1,500 tris, 1024 px WebP; 2.45 × 1.47 × 2.22 m (w × h × d) |
| boulder_b.glb | namaqualand_boulder_04 | same, turned 60°; 2.55 × 1.90 × 1.98 m |

Models were packed with glTF-Transform: `gltf-transform optimize <in>.gltf <out>.glb --compress false --texture-compress webp --texture-size 1024 --simplify-ratio 0.03 --simplify-error 0.01` (rocks; no simplifying for the plants and lantern).

## Trees and boulders (tree_*.glb, boulder_*.glb)

Made from Poly Haven's 1k glTF downloads. Tree steps:
1. Each leaf (one connected piece of the leaf mesh) becomes one flat card with 2 triangles, fitted from its UVs. An even spread of cards is kept (one per grid cell) and each card is scaled up to keep about the same canopy cover. Each card's front face points out of the canopy, with its normal blended towards outward and up.
2. Leaf alpha (Poly Haven's separate `leaves_alpha` 1k map) is packed into the leaf colour texture, with leaf colour bled into the transparent texels so mipmaps don't get black edges. The leaf material goes from BLEND to MASK with cutoff 0.5. The ARM/roughness maps and vertex colours are dropped; roughness is a constant (0.9 wood, 0.7 leaves).
3. Small branch pieces are dropped. Trunk and branches are welded and simplified with meshoptimizer `simplify` (flags Prune and Permissive, error 0.005, or 0.007 for tree_b). Leaf cards are not simplified.
4. `gltf-transform optimize <in> <out>.glb --compress false --texture-compress webp --texture-size 512 --simplify false`

Boulders: turned about Y for the smallest footprint, longer side along X, origin at the bottom centre. Then meshoptimizer `simplify` down to 1500 triangles, single-sided. Then the same `optimize` with `--texture-size 1024`.

## people/man.glb, people/woman.glb

Built by `client/tools/build_people.py` from MakeHuman data, released CC0 by its copyright holders in 2020 (https://github.com/makehumancommunity/makehuman, LICENSE.ASSETS.md):
base mesh, macro targets (a blend of the young African, Asian and Caucasian targets), default skeleton and weights, the `walk1` walk, the young dark and light skins (blended), short02 and braid01 hair, low-poly eyes, eyebrow001.
The kurta and dhoti are the base mesh's own tights and skirt helpers, loosened 2.5 cm, textured with Poly Haven's rough_linen (CC0).
The walk is retargeted bone by bone; the right hand holds the lantern out in front. Not used: MakeHuman's clothes packs 02 and 03, which are CC-BY.
