import { queryTerms } from "./text.js";

/** Turns text into a unit-length vector. Swap this for a neural model if you have one. */
export interface Embedder {
  embed(text: string): Float32Array;
}

const DIMENSIONS = 1024;

function fnv1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Dependency free embedder: hashed word features plus hashed character trigrams.
 * The trigrams make "reimbursement" and "reimburse" land close together, which
 * gives the vector side of the search some tolerance for word forms and typos.
 */
export class HashingEmbedder implements Embedder {
  embed(text: string): Float32Array {
    const vector = new Float32Array(DIMENSIONS);
    for (const term of queryTerms(text).raw) {
      vector[fnv1a(`w:${term}`) % DIMENSIONS]! += 1;
      const padded = `^${term}$`;
      for (let index = 0; index + 3 <= padded.length; index += 1) {
        vector[fnv1a(`t:${padded.slice(index, index + 3)}`) % DIMENSIONS]! += 0.35;
      }
    }

    let norm = 0;
    for (const value of vector) norm += value * value;
    norm = Math.sqrt(norm);
    if (norm > 0) for (let index = 0; index < vector.length; index += 1) vector[index]! /= norm;
    return vector;
  }
}

export function cosine(a: Float32Array, b: Float32Array): number {
  let sum = 0;
  for (let index = 0; index < a.length; index += 1) sum += a[index]! * b[index]!;
  return sum;
}
