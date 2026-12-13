// The engine's UI atoms for the scripts' bundles. The mod's modules import
// `atom`, `read` and `update` from 'claude-code', which only Claude Code
// provides; a script runs them under plain Node, where no pane draws.
export const engineShim = { name: 'claude-code', setup(b) {
  b.onResolve({ filter: /^claude-code$/ }, () => ({ path: 'claude-code', namespace: 'engine' }))
  b.onLoad({ filter: /.*/, namespace: 'engine' }, () => ({ loader: 'js',
    contents: 'export const atom = (ref, init) => ({ ref, init }); export async function update() {}; export async function read(_, a) { return a.init }' }))
} }
