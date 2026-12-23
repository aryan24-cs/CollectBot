import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import sharp from "sharp"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const resedit = require("resedit")

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const inputPng = path.resolve(__dirname, "assets/icon.ico.png")
const outputIco = path.resolve(__dirname, "assets/icon.ico")

async function createBmpIcon(inputPath, size) {
  const { data } = await sharp(inputPath)
    .resize(size, size, { kernel: "lanczos3" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })

  const width = size
  const height = size
  const rowBytes = width * 4
  const pixelSize = rowBytes * height
  const maskRowBytes = Math.ceil(width / 32) * 4
  const maskSize = maskRowBytes * height
  const dibSize = 40 + pixelSize + maskSize

  const buf = Buffer.alloc(dibSize)
  buf.writeUInt32LE(40, 0) // biSize
  buf.writeInt32LE(width, 4) // biWidth
  buf.writeInt32LE(height * 2, 8) // biHeight (ICO convention: 2x icon height)
  buf.writeUInt16LE(1, 12) // biPlanes
  buf.writeUInt16LE(32, 14) // biBitCount
  buf.writeUInt32LE(0, 16) // biCompression = BI_RGB
  buf.writeUInt32LE(pixelSize, 20) // biSizeImage

  let destOffset = 40
  for (let y = height - 1; y >= 0; y--) {
    for (let x = 0; x < width; x++) {
      const srcIdx = (y * width + x) * 4
      buf[destOffset++] = data[srcIdx + 2] // Blue
      buf[destOffset++] = data[srcIdx + 1] // Green
      buf[destOffset++] = data[srcIdx] // Red
      buf[destOffset++] = data[srcIdx + 3] // Alpha
    }
  }

  return resedit.Data.IconItem.from(buf, 0, dibSize)
}

export async function generateWindowsIcon(force = false) {
  if (!fs.existsSync(inputPng)) {
    console.warn(`[CollectBot Desktop] Icon source not found: ${inputPng}`)
    return false
  }

  if (!force && fs.existsSync(outputIco)) {
    const pngStat = fs.statSync(inputPng)
    const icoStat = fs.statSync(outputIco)
    if (icoStat.mtimeMs >= pngStat.mtimeMs && icoStat.size > 1000) {
      console.log(`[CollectBot Desktop] Existing icon.ico is up to date (${icoStat.size} bytes).`)
      return true
    }
  }

  console.log(`[CollectBot Desktop] Generating multi-resolution icon.ico from ${path.basename(inputPng)}...`)
  const iconFile = new resedit.Data.IconFile()
  const bmpSizes = [16, 24, 32, 48, 64, 128]

  for (const s of bmpSizes) {
    const item = await createBmpIcon(inputPng, s)
    iconFile.icons.push({
      width: s,
      height: s,
      bitCount: 32,
      data: item,
    })
  }

  // 256x256 is stored as PNG (Vista/Win7/Win10/Win11 standard)
  const png256 = await sharp(inputPng)
    .resize(256, 256, { kernel: "lanczos3" })
    .png()
    .toBuffer()
  const raw256 = resedit.Data.RawIconItem.from(png256, 256, 256, 32)
  iconFile.icons.push({
    width: 256,
    height: 256,
    bitCount: 32,
    data: raw256,
  })

  const bin = Buffer.from(iconFile.generate())
  fs.writeFileSync(outputIco, bin)
  console.log(`[CollectBot Desktop] Successfully generated ${outputIco} (${bin.length} bytes).`)
  return true
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  generateWindowsIcon(true).catch((err) => {
    console.error("[CollectBot Desktop] Failed to generate icon:", err)
    process.exit(1)
  })
}
