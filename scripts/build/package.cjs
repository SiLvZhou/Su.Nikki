const fs = require('node:fs/promises');
const path = require('node:path');
const asar = require('@electron/asar');
const { checkWardrobe, checkOutfit } = require('../check/wardrobe.cjs');
const metadata = require('../../package.json');
const catalog = require('../../assets/wardrobe/catalog.json');
const root = path.resolve(__dirname, '../..');
const dist = path.join(root, 'dist', 'Nikki-v' + metadata.version + '-win32-x64');

async function build() {
  checkWardrobe();
  const runtime = path.dirname(require('electron'));
  const version = (await fs.readFile(path.join(runtime, 'version'), 'utf8')).trim();
  if (version !== metadata.devDependencies.electron) throw new Error('Electron 版本与项目配置不一致');
  await fs.mkdir(dist, { recursive: true });
  for (const entry of await fs.readdir(runtime, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const name = entry.name === 'electron.exe' ? 'Nikki.exe' : entry.name;
    await fs.copyFile(path.join(runtime, entry.name), path.join(dist, name));
  }
  const locales = path.join(dist, 'locales');
  await fs.mkdir(locales, { recursive: true });
  for (const name of ['zh-CN.pak', 'en-US.pak']) {
    await fs.copyFile(path.join(runtime, 'locales', name), path.join(locales, name));
  }
  const resources = path.join(dist, 'resources');
  await fs.mkdir(resources, { recursive: true });
  const staging = await fs.mkdtemp(path.join(root, '.cache', 'package-'));
  try {
    await fs.cp(path.join(root, 'src'), path.join(staging, 'src'), { recursive: true });
    const wardrobe = path.join(staging, 'assets/wardrobe');
    await fs.mkdir(wardrobe, { recursive: true });
    await fs.copyFile(path.join(root, 'assets/wardrobe/catalog.json'), path.join(wardrobe, 'catalog.json'));
    for (const outfit of catalog) {
      const target = path.join(wardrobe, outfit.image);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.copyFile(path.join(root, 'assets/wardrobe', outfit.image), target);
    }
    const { name, version, main, productName } = metadata;
    await fs.writeFile(path.join(staging, 'package.json'), JSON.stringify({ name, version, main, productName }));
    const archive = path.join(resources, 'app.asar');
    await asar.createPackage(staging, archive);
    for (const outfit of catalog) {
      checkOutfit(outfit, asar.extractFile(archive, path.join('assets/wardrobe', outfit.image)));
    }
    console.log('便携版', path.join(dist, 'Nikki.exe'));
  } finally {
    await fs.rm(staging, { recursive: true, force: true });
  }
}

build().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
