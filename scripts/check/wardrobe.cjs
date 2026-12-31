const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const directory = path.resolve(__dirname, '../../assets/wardrobe');
const catalog = require('../../assets/wardrobe/catalog.json');

function checkOutfit(outfit, data) {
  assert.equal(data.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', outfit.name);
  assert.equal(data.readUInt32BE(16), outfit.width, outfit.name);
  assert.equal(data.readUInt32BE(20), outfit.height, outfit.name);
  assert.equal(data[25], 6, outfit.name + ' 需要 RGBA 透明通道');
  assert.equal(crypto.createHash('sha256').update(data).digest('hex'), outfit.sha256, outfit.name);
}

function checkWardrobe() {
  for (const outfit of catalog) {
    checkOutfit(outfit, fs.readFileSync(path.join(directory, outfit.image)));
  }
  console.log('套装检查通过', catalog.map(outfit => outfit.name).join('、'));
}

if (require.main === module) checkWardrobe();
module.exports = { checkWardrobe, checkOutfit };
