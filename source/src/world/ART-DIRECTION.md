# Gullane: art direction

One page. Every shader, colour and prop in `src/world` should be checked against this.

## The picture we are making
A stylised links on the edge of the Firth of Forth on a late summer afternoon. It should be crisp and painterly at once:
big, simple shapes with clean light, and fine texture only where the eye lands (the turf at your feet, the grass on the
dune crest, the glitter on the sea). The sky takes half the frame and should be worth looking at. The land is pale,
dry and wind-combed. Only the greens are properly green. The sea is a band of cold, shining blue-grey, with turquoise
where it is shallow over sand.

Mood words: **stark, open, wind-scoured, bright, quiet, old**. References, in words: a watercolour of a links by the
sea at about 5 pm; Scottish landscape painting with high horizons, washed skies and cloud shadows racing over the
hills; travel photography of East Lothian in August, when the fescue goes bleached gold and the gorse is still in bloom
in places.

## Light
- **Key:** a low, warm sun from the south-west (about 20 to 28 degrees up in the afternoon). Its colour is warm cream,
  not orange. Shadows are long and read clearly, and they are **cool blue-violet**, never black.
- **Fill:** sky blue from above and an olive-straw bounce from below. Keep the fill low enough that the shape of the
  ground reads from its shading alone.
- **Occlusion:** hollows, bunker floors, dune valleys and the feet of the gorse are darker and slightly cooler. The
  ground itself carries the AO, baked from the heightfield, so it costs the same on every quality.
- **Rim:** unmown grass and marram glow when you look towards the sun. That backlight is the signature of the links.
- **Times of day** (`world.setTimeOfDay`):
  - morning: cool and silvery, sun in the east, long dew-sheen.
  - afternoon: the default, warm and clear.
  - evening: golden, the sun low in the north-west over the Firth, and a long glitter path on the water.

## Palette (linear-ish, before grading)
| role | colour | note |
|---|---|---|
| zenith | `#2c66b0` | deep but not saturated |
| horizon (away from sun) | `#c9d9e6` | cool haze |
| horizon (towards sun) | `#efe3cc` | warm Mie glow |
| cloud lit | `#fffaf0` | warm white |
| cloud shade | `#8d97ab` | blue-grey, never mid-grey |
| green | `#6c9f48` | the only real green |
| fairway | `#8e9c52` | olive, dry |
| fescue | `#c4ad74` to `#b29f6e` | bleached straw gold, with heather and dark tussock |
| marram | `#adb294` | silver-sage, with a silvery sheen in the wind |
| gorse | `#2c3a1d` | near-black olive, with chrome-yellow bloom `#f2c430` |
| bunker sand | `#e9d8a5` | pale, warm |
| beach | `#e7d9b4`, wet `#a99c7c` | the wet sand mirrors the sky |
| sea | shallow `#5db3aa`, mid `#2d7088`, deep `#24485a` | foam `#f5f7f2` |
| stone | sandstone `#c6ae88`, harl `#ebe5d6`, whin `#8b8578` | the buildings |
| roofs | slate `#47505b`, pantile `#ad5d3c` | |

## Weather
- **Sunny:** the reference look. Clear, deep sky, broken fair-weather cumulus with bright edges and soft grey undersides,
  and high cirrus.
- **Overcast ("dreich"):** low, layered grey cloud deck with visible structure (darker rolls, lighter breaks), no direct
  sun, soft shadowless light. The land is greyer and less saturated and the sea is slate. The horizon closes in.
  It should still look beautiful: muted and silvery.
- **Blustery:** sun and shadow alternate, with torn, fast clouds racing over, a darker, more dramatic sky, white horses
  on the sea, strong gust waves through the grass and the flag snapping. Contrast is higher.

## Rules
1. No black. The darkest values are deep green-blue (gorse in shadow, bunker faces).
2. Saturation lives in a few places: the greens, the gorse bloom, the flag, the shallow sea. Everything else is restrained.
3. Distance turns blue and pale (aerial perspective) long before the fog would.
4. Fine detail fades out before it can shimmer or alias. Big shapes stay sharp.
5. Low quality (phones) gets the same palette and light, plus every effect that lives in a shader. It gets no post chain
   and no extra geometry.
