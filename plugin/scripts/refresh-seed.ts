// The page refresh-delay.ts opens first: it stores a pairing as the phone app
// does (web/src/remote/device-store.ts), the pair key derived in the browser
// from the keys the script made, so the app then opens paired and live.
import { derivePairing, importPrivateKeyJwk, type PrivateKeyJwk } from '@afar/protocol'

type Seed = { room: string; relay: string; computer: string; machinePublicKey: string; deviceId: string; deviceToken: string
  privateKey: PrivateKeyJwk; publicKey: string; ticketId: string; ticketSecret: string }

async function seed(p: Seed) {
  const privateKey = await importPrivateKeyJwk(p.privateKey)
  const { key } = await derivePairing({ role: 'device', ownPrivateKey: privateKey, ownPublicKey: p.publicKey,
    peerPublicKey: p.machinePublicKey, ticketId: p.ticketId, ticketSecret: p.ticketSecret })
  const db: IDBDatabase = await new Promise((resolve, reject) => {
    const request = indexedDB.open('afar', 2)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('computers', { keyPath: 'room' })
      request.result.createObjectStore('cache')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  await new Promise((resolve, reject) => {
    const put = db.transaction('computers', 'readwrite').objectStore('computers').put({ room: p.room, relay: p.relay, computer: p.computer,
      machinePublicKey: p.machinePublicKey, deviceId: p.deviceId, deviceToken: p.deviceToken, privateKey, pairKey: key, pairedAt: Date.now() })
    put.onsuccess = resolve
    put.onerror = () => reject(put.error)
  })
  db.close()
}

Object.assign(globalThis, { seed, seeded: true })
