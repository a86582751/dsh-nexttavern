// Existing card readers and writers use the same unsigned PNG CRC.
export { crc32 as pngCrc } from 'node:zlib'
