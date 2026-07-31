/**
 * 生成 TabBar 图标占位 PNG
 * 运行：node scripts/generate-icons.js
 * 生成 81×81 纯色圆形图标
 */
const zlib = require('zlib');
const fs = require('fs');
const path = require('path');

const SIZE = 81;
const ICONS_DIR = path.join(__dirname, '..', 'images');

// 图标定义：文件名、颜色
const icons = [
  { file: 'tab-home.png', color: [153, 153, 153] },        // 灰
  { file: 'tab-home-active.png', color: [46, 125, 50] },    // 绿
  { file: 'tab-add.png', color: [153, 153, 153] },
  { file: 'tab-add-active.png', color: [46, 125, 50] },
  { file: 'tab-list.png', color: [153, 153, 153] },
  { file: 'tab-list-active.png', color: [46, 125, 50] },
  { file: 'tab-stats.png', color: [153, 153, 153] },
  { file: 'tab-stats-active.png', color: [46, 125, 50] },
  { file: 'tab-settings.png', color: [153, 153, 153] },
  { file: 'tab-settings-active.png', color: [46, 125, 50] }
];

/**
 * 创建 PNG 文件
 * 生成一个简单的纯色正方形图标
 */
function createPNG(width, height, r, g, b) {
  // 构建原始 RGBA 像素数据（每行需加滤镜字节 0x00）
  const rawData = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowOffset = y * (width * 4 + 1);
    rawData[rowOffset] = 0; // 滤镜：None
    for (let x = 0; x < width; x++) {
      const pxOffset = rowOffset + 1 + x * 4;
      // 圆形图标：在正方形内画圆
      const cx = width / 2, cy = height / 2, radius = width / 2 - 4;
      const dx = x - cx, dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist <= radius) {
        rawData[pxOffset] = r;
        rawData[pxOffset + 1] = g;
        rawData[pxOffset + 2] = b;
        rawData[pxOffset + 3] = 255;
      } else {
        rawData[pxOffset] = 0;
        rawData[pxOffset + 1] = 0;
        rawData[pxOffset + 2] = 0;
        rawData[pxOffset + 3] = 0;
      }
    }
  }

  // 压缩像素数据
  const compressed = zlib.deflateSync(rawData);

  // 构建 PNG 文件
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  // IHDR chunk
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);   // width
  ihdrData.writeUInt32BE(height, 4);  // height
  ihdrData[8] = 8;  // bit depth
  ihdrData[9] = 6;  // color type: RGBA
  ihdrData[10] = 0; // compression
  ihdrData[11] = 0; // filter
  ihdrData[12] = 0; // interlace
  const ihdr = createChunk('IHDR', ihdrData);

  // IDAT chunk
  const idat = createChunk('IDAT', compressed);

  // IEND chunk
  const iend = createChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([signature, ihdr, idat, iend]);
}

function createChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);

  const typeBuffer = Buffer.from(type, 'ascii');
  const crcData = Buffer.concat([typeBuffer, data]);

  const crc = crc32(crcData);
  const crcBuffer = Buffer.alloc(4);
  crcBuffer.writeUInt32BE(crc, 0);

  return Buffer.concat([length, typeBuffer, data, crcBuffer]);
}

// CRC32 查表实现
function crc32(buf) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      if (crc & 1) {
        crc = (crc >>> 1) ^ 0xEDB88320;
      } else {
        crc = crc >>> 1;
      }
    }
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

// 确保目录存在
if (!fs.existsSync(ICONS_DIR)) {
  fs.mkdirSync(ICONS_DIR, { recursive: true });
}

// 生成所有图标
icons.forEach(icon => {
  const [r, g, b] = icon.color;
  const png = createPNG(SIZE, SIZE, r, g, b);
  const filePath = path.join(ICONS_DIR, icon.file);
  fs.writeFileSync(filePath, png);
  console.log('✓', icon.file);
});

console.log('\n所有图标已生成到 images/ 目录');
