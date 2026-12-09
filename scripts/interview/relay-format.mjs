// Binary payloads stay binary. The relay bucket only holds sealed, short-lived messages.
export async function relayKey(secret) {
  const raw = Uint8Array.from(secret.match(/../g), pair => parseInt(pair, 16));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt','decrypt']);
}

export async function seal(key, label, meta, bytes) {
  const header = new TextEncoder().encode(JSON.stringify(meta));
  const frame = new Uint8Array(4 + header.length + bytes.byteLength);
  new DataView(frame.buffer).setUint32(0, header.length);
  frame.set(header, 4);
  frame.set(new Uint8Array(bytes), 4 + header.length);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(label)}, key, frame);
  const result = new Uint8Array(iv.length + cipher.byteLength);
  result.set(iv); result.set(new Uint8Array(cipher), 12);
  return result;
}

export async function unseal(key, label, buffer) {
  const clear = await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(buffer,0,12),additionalData:new TextEncoder().encode(label)}, key, buffer.slice(12));
  const size = new DataView(clear).getUint32(0);
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(clear,4,size)));
  return {meta, body:clear.slice(4 + size)};
}
