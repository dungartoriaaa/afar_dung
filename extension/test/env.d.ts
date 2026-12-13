// Vite's ?raw imports, used by tests to read text files without Node types.
declare module "*?raw" {
  const text: string;
  export default text;
}
