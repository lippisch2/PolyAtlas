# PolyAtlas

A React+Canvas multi-atlas neuroimaging viewer for Android (Capacitor). View anatomical MRI and histology atlases on your phone.

## Atlases

| Atlas | Contrasts | Source |
|-------|-----------|--------|
| HoliAtlas | T1, T2 | https://www.openanatomy.org/ |
| NextBrain | H&E (histology), LFB (histology) | https://openneuro.org/datasets/ds007677 |
| Inner Ear | CT | https://www.openanatomy.org/atlases/nac/inner-ear-2018-02.zip |

## Features

- **Multi-atlas switching** via a dropdown selector
- **Contrast toggles** (T1/T2, H&E/LFB, CT) as segmented buttons
- **Plane selection** (Axial / Coronal / Sagittal) as segmented buttons
- **Slice scrubbing** with an orange range slider and tabular-numeral counter (`182 / 362`)
- **Pinch-to-zoom** and **single-finger pan**
- **Single tap** places a red crosshair and shows the structure name in a tooltip
- **Color Subgroup** randomizes per-structure colors
- **Hide All / Show All** toggles the overlay
- **Reset** recenters and resets zoom
- **Atlas source citation** via the `?` button next to the dropdown

## Screenshots

![PolyAtlas coronal view](docs/screenshot.png)

## Installation

Download the latest debug APK from the [Releases](https://github.com/lippisch2/PolyAtlas/releases) page and install it on your Android device.

## Tech Stack

- React + Vite
- HTML5 Canvas volume rendering
- Capacitor (Android WebView)
- Custom NPZ/DEFLATE/NPY parser for compressed atlas volumes

## Project Structure

```
src/          React application source
public/assets/  Compressed atlas volumes (NPZ)
android/      Capacitor Android project
scripts/      Atlas data preparation scripts
```

## License

Internal / research use.
