/** The gzip copy of `bytes`, when it saves at least a tenth. */
export function gzipped(bytes: Uint8Array): Uint8Array | undefined;

/** A Vite plugin that writes `<name>.gz` beside each built text file worth compressing. */
export function precompress(): import("vite").Plugin;
