import { readFileSync } from 'node:fs';
import { crc32 } from 'node:zlib';

const files = ['manifest.json', 'icon.png', 'popup.html', 'popup.css', 'popup.js', 'douban-export.js', 'douban-lists.js'];
const root = new URL('../extensions/douban-export/', import.meta.url);

export function doubanExtensionArchive() {
  const entries = [];
  const directory = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(`douban-export/${file}`);
    const bytes = readFileSync(new URL(file, root));
    const checksum = crc32(bytes);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(33, 12); // January 1, 1980 in DOS date format.
    header.writeUInt32LE(checksum, 14);
    header.writeUInt32LE(bytes.length, 18);
    header.writeUInt32LE(bytes.length, 22);
    header.writeUInt16LE(name.length, 26);
    entries.push(header, name, bytes);

    const index = Buffer.alloc(46);
    index.writeUInt32LE(0x02014b50, 0);
    index.writeUInt16LE(20, 4);
    header.copy(index, 6, 4, 28);
    index.writeUInt32LE(offset, 42);
    directory.push(index, name);
    offset += header.length + name.length + bytes.length;
  }
  const central = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...entries, central, end]);
}
