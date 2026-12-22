/**
 * Binary scalar-type table shared by the PLY parser, the VTK XML DataArray
 * decoder, and the binary legacy VTK reader.  Pure module.
 *
 * Names are matched case-insensitively, covering both the PLY spellings
 * (char/uchar/short/.../double) and the VTK spellings (Int8/UInt8/.../Float64).
 */

export interface BinaryType {
  /** Byte size of one value. */
  size: number;
  /** True for 64-bit integer types (values beyond 2^53 lose precision). */
  is64: boolean;
  read(view: DataView, offset: number, littleEndian: boolean): number;
  /**
   * Bulk conversion of `count` little-endian values, for little-endian hosts.
   * Undefined when it cannot match `read` value for value.
   */
  littleEndian?(bytes: Uint8Array, count: number): Float64Array | undefined;
}

type ViewCtor = new (buffer: ArrayBuffer, byteOffset: number, length: number) => ArrayLike<number>;

/** The bytes as a typed array, copied only when they are misaligned for it. */
function bulk(size: number, View: ViewCtor) {
  return (bytes: Uint8Array, count: number): Float64Array => {
    const aligned = bytes.byteOffset % size === 0 ? bytes : new Uint8Array(bytes.subarray(0, count * size));
    return new Float64Array(new View(aligned.buffer as ArrayBuffer, aligned.byteOffset, count));
  };
}

/**
 * 64-bit integers as two 32-bit halves: `hi * 2^32` is exact, so a value rounds
 * once, as `Number(bigint)` does. Values past 2^53 are left to `read`, whose
 * caller reports the lost precision.
 */
function bulk64(signed: boolean) {
  return (bytes: Uint8Array, count: number): Float64Array | undefined => {
    const aligned = bytes.byteOffset % 4 === 0 ? bytes : new Uint8Array(bytes.subarray(0, count * 8));
    const words = new Uint32Array(aligned.buffer as ArrayBuffer, aligned.byteOffset, count * 2);
    const out = new Float64Array(count);
    for (let i = 0; i < count; i++) {
      const hi = signed ? words[i * 2 + 1] | 0 : words[i * 2 + 1];
      if (hi >= 0x200000 || hi <= -0x200000) return undefined;
      out[i] = hi * 4294967296 + words[i * 2];
    }
    return out;
  };
}

const TYPES: Record<string, BinaryType> = {
  int8: { size: 1, is64: false, read: (v, o) => v.getInt8(o), littleEndian: bulk(1, Int8Array) },
  uint8: { size: 1, is64: false, read: (v, o) => v.getUint8(o), littleEndian: bulk(1, Uint8Array) },
  int16: { size: 2, is64: false, read: (v, o, le) => v.getInt16(o, le), littleEndian: bulk(2, Int16Array) },
  uint16: { size: 2, is64: false, read: (v, o, le) => v.getUint16(o, le), littleEndian: bulk(2, Uint16Array) },
  int32: { size: 4, is64: false, read: (v, o, le) => v.getInt32(o, le), littleEndian: bulk(4, Int32Array) },
  uint32: { size: 4, is64: false, read: (v, o, le) => v.getUint32(o, le), littleEndian: bulk(4, Uint32Array) },
  int64: { size: 8, is64: true, read: (v, o, le) => Number(v.getBigInt64(o, le)), littleEndian: bulk64(true) },
  uint64: { size: 8, is64: true, read: (v, o, le) => Number(v.getBigUint64(o, le)), littleEndian: bulk64(false) },
  float32: { size: 4, is64: false, read: (v, o, le) => v.getFloat32(o, le), littleEndian: bulk(4, Float32Array) },
  float64: { size: 8, is64: false, read: (v, o, le) => v.getFloat64(o, le), littleEndian: bulk(8, Float64Array) },
};

// PLY aliases
TYPES.char = TYPES.int8;
TYPES.uchar = TYPES.uint8;
TYPES.short = TYPES.int16;
TYPES.ushort = TYPES.uint16;
TYPES.int = TYPES.int32;
TYPES.uint = TYPES.uint32;
TYPES.float = TYPES.float32;
TYPES.double = TYPES.float64;

// Legacy VTK aliases ("long" is written as 32-bit by common VTK builds)
TYPES.unsigned_char = TYPES.uint8;
TYPES.unsigned_short = TYPES.uint16;
TYPES.unsigned_int = TYPES.uint32;
TYPES.long = TYPES.int32;
TYPES.unsigned_long = TYPES.uint32;
TYPES.vtkidtype = TYPES.int64;

/** Look up a binary scalar type by PLY or VTK name; undefined when unknown. */
export function binaryType(name: string): BinaryType | undefined {
  return TYPES[name.toLowerCase()];
}
