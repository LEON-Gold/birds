// Web push with Node's own crypto, no packages: VAPID (RFC 8292, ES256 JWT) + payload encryption (RFC 8291, aes128gcm).
import crypto from "node:crypto";

const b64u = b => Buffer.from(b).toString("base64url");
const unb64u = s => Buffer.from(String(s), "base64url");
const hmac = (k, d) => crypto.createHmac("sha256", k).update(d).digest();

/** a new VAPID pair: { publicKey (65-byte point, base64url — goes in the app), privateKey (32 bytes, base64url — secret) } */
export function vapidKeys() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const j = publicKey.export({ format: "jwk" }), d = privateKey.export({ format: "jwk" }).d;
  return { publicKey: b64u(Buffer.concat([Buffer.from([4]), unb64u(j.x), unb64u(j.y)])), privateKey: d };
}
function vapidAuth(endpoint, subject, pub, priv) {
  const p = unb64u(pub), key = crypto.createPrivateKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: b64u(p.subarray(1, 33)), y: b64u(p.subarray(33, 65)), d: priv } });
  const data = b64u(JSON.stringify({ typ: "JWT", alg: "ES256" })) + "." + b64u(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject }));
  return `vapid t=${data}.${b64u(crypto.sign("sha256", Buffer.from(data), { key, dsaEncoding: "ieee-p1363" }))}, k=${pub}`;
}
/** encrypts for one subscription ({ keys: { p256dh, auth } }) */
export function encrypt(sub, text) {
  const ua = unb64u(sub.keys.p256dh), auth = unb64u(sub.keys.auth);
  const e = crypto.createECDH("prime256v1"); e.generateKeys(); const as = e.getPublicKey();
  const ikm = hmac(hmac(auth, e.computeSecret(ua)), Buffer.concat([Buffer.from("WebPush: info\0"), ua, as, Buffer.from([1])]));
  const salt = crypto.randomBytes(16), prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from("Content-Encoding: aes128gcm\0\x01")).subarray(0, 16), nonce = hmac(prk, Buffer.from("Content-Encoding: nonce\0\x01")).subarray(0, 12);
  const c = crypto.createCipheriv("aes-128-gcm", cek, nonce), body = Buffer.concat([c.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const head = Buffer.alloc(21); salt.copy(head); head.writeUInt32BE(4096, 16); head[20] = as.length;
  return Buffer.concat([head, as, body]);
}
/** the other side (tests): ua = { priv: ECDH private key, pub, auth } */
export function decrypt(ua, buf) {
  const salt = buf.subarray(0, 16), n = buf[20], as = buf.subarray(21, 21 + n), body = buf.subarray(21 + n);
  const e = crypto.createECDH("prime256v1"); e.setPrivateKey(ua.priv);
  const ikm = hmac(hmac(ua.auth, e.computeSecret(as)), Buffer.concat([Buffer.from("WebPush: info\0"), ua.pub, as, Buffer.from([1])]));
  const prk = hmac(salt, ikm), cek = hmac(prk, Buffer.from("Content-Encoding: aes128gcm\0\x01")).subarray(0, 16), nonce = hmac(prk, Buffer.from("Content-Encoding: nonce\0\x01")).subarray(0, 12);
  const d = crypto.createDecipheriv("aes-128-gcm", cek, nonce); d.setAuthTag(body.subarray(-16));
  const out = Buffer.concat([d.update(body.subarray(0, -16)), d.final()]); return out.subarray(0, out.lastIndexOf(2)).toString();
}
/** sends; resolves to the push service's status (201 = taken, 404/410 = the phone's subscription is gone) */
export async function send(sub, text, { subject, publicKey, privateKey, ttl = 3 * 3600, urgency = "high" }) {
  const r = await fetch(sub.endpoint, { method: "POST", body: encrypt(sub, text), headers: { Authorization: vapidAuth(sub.endpoint, subject, publicKey, privateKey),
    "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: String(ttl), Urgency: urgency } });
  return r.status;
}
