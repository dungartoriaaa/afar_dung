const digest = crypto.subtle.digest.bind(crypto.subtle);
Object.defineProperty(globalThis.crypto, 'subtle', { configurable: true, value: Object.freeze({ digest }) });
