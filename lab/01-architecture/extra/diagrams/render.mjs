/**
 * Рендер исходников PlantUML (*.puml) в SVG и PNG.
 *
 * Запуск:  node render.mjs            — все диаграммы
 *          node render.mjs c4-context — только указанные
 *
 * Зависимостей нет: текст сжимается локально (zlib) и отправляется публичному
 * серверу plantuml.com. Библиотека C4-PlantUML входит в стандартную поставку
 * PlantUML, поэтому !include <C4/...> работает без доступа к GitHub.
 *
 * Локальная альтернатива без сети:
 *   java -jar plantuml.jar -tsvg -tpng *.puml
 */

import { readdir, readFile, writeFile } from 'node:fs/promises';
import { deflateRawSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SERVER = process.env.PLANTUML_SERVER || 'https://www.plantuml.com/plantuml';

/** Кодировка PlantUML: raw deflate + base64 на собственном алфавите. */
const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';

function encode(text) {
  const data = deflateRawSync(Buffer.from(text, 'utf8'), { level: 9 });
  let out = '';
  for (let i = 0; i < data.length; i += 3) {
    const [b1, b2, b3] = [data[i], data[i + 1], data[i + 2]];
    out += ALPHABET[b1 >> 2];
    out += ALPHABET[((b1 & 0x03) << 4) | ((b2 ?? 0) >> 4)];
    if (b2 === undefined) return out + '==';
    out += ALPHABET[((b2 & 0x0f) << 2) | ((b3 ?? 0) >> 6)];
    if (b3 === undefined) return out + '=';
    out += ALPHABET[b3 & 0x3f];
  }
  return out;
}

const only = process.argv.slice(2);
const sources = (await readdir(HERE))
  .filter((name) => name.endsWith('.puml'))
  .filter((name) => !only.length || only.some((wanted) => name.startsWith(wanted)))
  .sort();

for (const name of sources) {
  const base = name.replace(/\.puml$/, '');
  const path = encode(await readFile(join(HERE, name), 'utf8'));

  for (const format of ['svg', 'png']) {
    const response = await fetch(`${SERVER}/${format}/${path}`);
    const body = Buffer.from(await response.arrayBuffer());
    if (response.status !== 200) {
      console.error(`${base}.${format}: HTTP ${response.status}`);
      continue;
    }
    await writeFile(join(HERE, `${base}.${format}`), body);
    if (format === 'svg') {
      const head = body.toString('utf8').slice(0, 400);
      const size = head.match(/width="(\d+)px" height="(\d+)px"/);
      const error = /Syntax Error|cannot be parsed/i.test(body.toString('utf8').slice(0, 4000));
      console.log(`${base}: ${size ? size[1] + '×' + size[2] : '?'}${error ? '  ОШИБКА СИНТАКСИСА' : ''}`);
    }
  }
}
