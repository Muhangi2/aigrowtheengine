import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { AppError } from "@/lib/errors";

/**
 * The server makes requests to a URL a user typed in. Without care, that
 * could reach internal services (localhost, cloud metadata, private
 * networks). Every WordPress request goes through assertPublicUrl first.
 *
 * WORDPRESS_ALLOW_PRIVATE_HOSTS=true lifts this for local development
 * against a WordPress running on your machine. Never set it in production.
 */

export function isPrivateAddress(address: string): boolean {
  const ip = address.replace(/^\[|\]$/g, "").toLowerCase();
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
      (a === 169 && b === 254) || // link-local, incl. cloud metadata
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224 // multicast, reserved, broadcast
    );
  }
  if (isIP(ip) === 6) {
    if (ip === "::" || ip === "::1") return true;
    if (ip.startsWith("::ffff:")) return isPrivateAddress(ip.slice(7)); // IPv4-mapped
    return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(ip);
  }
  return false;
}

type Lookup = (host: string) => Promise<{ address: string }[]>;
const defaultLookup: Lookup = (host) => lookup(host, { all: true, verbatim: true });

export async function assertPublicUrl(rawUrl: string, resolve: Lookup = defaultLookup): Promise<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new AppError("VALIDATION_ERROR", "That isn't a valid URL");
  }
  // Development only: ignored in production even if set by mistake (it would allow SSRF).
  const allowPrivate = process.env.WORDPRESS_ALLOW_PRIVATE_HOSTS === "true" && process.env.NODE_ENV !== "production";
  if (url.protocol !== "https:" && !(allowPrivate && url.protocol === "http:")) {
    throw new AppError("VALIDATION_ERROR", "The WordPress site must use https");
  }
  if (url.username || url.password) throw new AppError("VALIDATION_ERROR", "Don't put credentials in the URL");
  if (allowPrivate) return url;

  const host = url.hostname;
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) {
    throw new AppError("VALIDATION_ERROR", "That address isn't reachable from the internet");
  }
  const addresses = isIP(host.replace(/^\[|\]$/g, "")) ? [{ address: host }] : await resolve(host).catch(() => {
    throw new AppError("VALIDATION_ERROR", `Couldn't find ${host}. Check the address.`);
  });
  if (addresses.length === 0 || addresses.some((a) => isPrivateAddress(a.address))) {
    throw new AppError("VALIDATION_ERROR", "That address isn't reachable from the internet");
  }
  return url;
}
