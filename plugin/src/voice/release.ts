import type { CoreTarget } from '../browser/core-release'

// What voice typing runs on (docs/dev/architecture.md), both Apache-2.0: the
// command-line build of sherpa-onnx, one archive per OS and CPU, and a speech
// model that tells the language by itself. Each archive is pinned by the
// SHA-256 and size GitHub gives for it, and the two files that run by the
// SHA-256 they have in it.

export type Archive = {
  url: string
  bytes: number
  sha256: string
  /** The folder everything in it sits in. */
  folder: string
}

export type Engine = Archive & { program: string; library: string; programSha256: string; librarySha256: string }

const RELEASES = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/'

function engine(build: string, bytes: number, sha256: string, programSha256: string, librarySha256: string): Engine {
  const folder = 'sherpa-onnx-v2.0.4-' + build
  const isWindows = build.startsWith('win')
  return {
    url: `${RELEASES}v2.0.4/${folder}.tar.bz2`, bytes, sha256, folder, programSha256, librarySha256,
    program: 'bin/sherpa-onnx-offline' + (isWindows ? '.exe' : ''),
    library: isWindows ? 'bin/onnxruntime.dll' : 'lib/libonnxruntime.' + (build.startsWith('osx') ? 'dylib' : 'so'),
  }
}

const MAC = engine('osx-universal2-shared-no-tts', 63_946_322, '45b7e718e7cc33421b1f19351578b8fbe74badc7672e58eb1f61314254c93a0d',
  '928470d1fa68fdc4794e73a8aaf0949aa2c3acb9ef448bf5fa31225ffb645ec0',
  '0181c2458590a90540a64ec218a78c9a4879f55747349253e54fa97d0d8de7eb')

export const ENGINES: Record<CoreTarget, Engine> = {
  'x86_64-pc-windows-msvc': engine('win-x64-shared-MT-Release-no-tts', 32_427_158,
    '156c0bc9d11c2e487988af145b1884e52b407930e4fbe5f0ff16fb65c7a639a8',
    '8baf09f5c71bf8b1b9553f65b81004cc2064101b617d9bc9f134932a0f80d64d', '7f66f939a881baf4f46a2216496798edf4a1429878b646d12674aa62f27d8a25'),
  'aarch64-pc-windows-msvc': engine('win-arm64-shared-MT-Release-no-tts', 30_531_720,
    'ccf41308d53f7ffea7b17a8c41d8e0022b81be7500f80ed53b5bc01659414912',
    '7c051e99bb2fdcc05d0409038a39ead3e18b500f21b39df850fb4a00ff505dff', '968d081836cad9af537105f59e34d4997bca2ce6d78ff39d3e47660620e8a642'),
  'x86_64-apple-darwin': MAC,
  'aarch64-apple-darwin': MAC,
  'x86_64-unknown-linux-musl': engine('linux-x64-shared-no-tts', 41_877_951,
    'cfcec5d93bf52bd3d4653fe766a6cf6018ca2986563a4245617b9353c1eb1327',
    'bca00361fd8d6a9e4a25d63f749e633e063b5a4830c65ef13c63eb83ef924dda', '4b3607aebd1784b26b6f9b20e4bd974c7ab8287043e4d095cb7d2cb40b5e566e'),
  'aarch64-unknown-linux-musl': engine('linux-aarch64-shared-cpu', 43_867_763,
    'e17a7c8a8871863f7d6ea5521d33b1ac9700dbf5ee131772834fbe17a1eced4e',
    'b723eaf43d03328f173179e4afea98ee7ee97ca503391af31f78db62e7b2bb32', 'cfc800d4438f15e8d9017521326776ca7117d8783cb847ccccc2fc61ac4d540f'),
}

const MODEL_FOLDER = 'sherpa-onnx-qwen3-asr-0.6B-int8-2026-03-25'

export const MODEL: Archive = {
  url: `${RELEASES}asr-models/${MODEL_FOLDER}.tar.bz2`,
  bytes: 878_702_423,
  sha256: '393f8a14e2f5fb96746aaab342997a40641001fbd5bf9592a080a8329178ee96',
  folder: MODEL_FOLDER,
}

/** The model's files, by the option of the program that names each. */
export const MODEL_FILES = { 'conv-frontend': 'conv_frontend.onnx', encoder: 'encoder.int8.onnx', decoder: 'decoder.int8.onnx', tokenizer: 'tokenizer' }
