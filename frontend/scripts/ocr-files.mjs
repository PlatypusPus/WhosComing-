// Copies the bill reader (Tesseract.js) into public/ocr, so the site serves it itself and nothing loads from another server.
import { copyFileSync, mkdirSync } from 'node:fs'

const to = new URL('../public/ocr/', import.meta.url)
mkdirSync(to, { recursive: true })
const from = (p) => new URL(`../node_modules/${p}`, import.meta.url)
copyFileSync(from('tesseract.js/dist/worker.min.js'), new URL('worker.min.js', to))
for (const f of ['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'])
  copyFileSync(from(`tesseract.js-core/${f}`), new URL(f, to))
copyFileSync(from('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'), new URL('eng.traineddata.gz', to))
