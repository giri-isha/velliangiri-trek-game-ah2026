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
| leaves.webp | jacaranda_tree (leaf texture only) | alpha packed in |
| sky.webp, sky.hdr | qwantani_night_puresky | sky.webp: tonemapped JPG cut to 4096 px, regraded darker and bluer, fading to the fog colour #060a1a below the horizon; sky.hdr: 1k, for lighting |
| rock_07.glb, rock_09.glb | rock_07, rock_09 | simplified to ~350 vertices (the normal maps keep the detail), WebP textures |
| shrub_03.glb, fern_02.glb, brass_diya_lantern.glb | same names | WebP textures, 512 px |

Models were packed with glTF-Transform: `gltf-transform optimize <in>.gltf <out>.glb --compress false --texture-compress webp --texture-size 1024 --simplify-ratio 0.03 --simplify-error 0.01` (rocks; no simplifying for the plants and lantern).

## people/man.glb, people/woman.glb

Built by `client/tools/build_people.py` from MakeHuman data, released CC0 by its copyright holders in 2020 (https://github.com/makehumancommunity/makehuman, LICENSE.ASSETS.md):
base mesh, macro targets (a blend of the young African, Asian and Caucasian targets), default skeleton and weights, the `walk1` walk, the young dark and light skins (blended), short02 and braid01 hair, low-poly eyes, eyebrow001.
The kurta and dhoti are the base mesh's own tights and skirt helpers, loosened 2.5 cm, textured with Poly Haven's rough_linen (CC0).
The walk is retargeted bone by bone; the right hand holds the lantern out in front. Not used: MakeHuman's clothes packs 02 and 03, which are CC-BY.
