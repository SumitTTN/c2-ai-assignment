const STOPWORDS = new Set(
  (
    "a an and are as at be been but by can could did do does for from had has have how i if in into is it its " +
    "me my of on or our should so than that the their them then there these they this to was we were what when " +
    "where which who whom whose why will with would you your about any get got per tell please " +
    "many much must need long far ahead soon fast quickly big often allowed able"
  ).split(" "),
);

/** Lowercase words and numbers. "7,500" becomes "7500". */
export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/(\d),(?=\d)/g, "$1")
    .split(/[^a-z0-9]+/)
    .filter((token) => token !== "");
}

/** A very small suffix stemmer: enough to match approve/approval-ish forms and plurals. */
export function stem(word: string): string {
  let result = word;
  if (result.length > 4 && result.endsWith("ies")) return `${result.slice(0, -3)}y`;
  const suffix = ["ing", "ed", "es"].find((ending) => result.length > ending.length + 2 && result.endsWith(ending));
  if (suffix) {
    result = result.slice(0, -suffix.length);
  } else if (result.length > 3 && result.endsWith("s") && !result.endsWith("ss")) {
    result = result.slice(0, -1);
  }
  if (result.length > 3 && result.endsWith("e")) result = result.slice(0, -1);
  return result;
}

export interface QueryTerms {
  /** Lowercase words without stop words (used for the keyword index, which stems itself). */
  raw: string[];
  /** Stemmed, de-duplicated terms (used for coverage scoring). */
  stems: string[];
}

export function queryTerms(text: string): QueryTerms {
  const raw = [...new Set(tokenize(text).filter((token) => !STOPWORDS.has(token)))];
  const stems = [...new Set(raw.map(stem))];
  return { raw, stems };
}

/** The set of stemmed terms in a piece of text, used for coverage and IDF. */
export function termSet(text: string): Set<string> {
  return new Set(tokenize(text).map(stem));
}
