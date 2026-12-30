/** Code 39, a barcode every hand scanner reads. Each letter is 5 bars and 4 gaps, wide or narrow. */
const LETTERS: Record<string, string> = {
  "0": "nnnwwnwnn", "1": "wnnwnnnnw", "2": "nnwwnnnnw", "3": "wnwwnnnnn", "4": "nnnwwnnnw", "5": "wnnwwnnnn", "6": "nnwwwnnnn", "7": "nnnwnnwnw",
  "8": "wnnwnnwnn", "9": "nnwwnnwnn", A: "wnnnnwnnw", B: "nnwnnwnnw", C: "wnwnnwnnn", D: "nnnnwwnnw", E: "wnnnwwnnn", F: "nnwnwwnnn", G: "nnnnnwwnw",
  H: "wnnnnwwnn", I: "nnwnnwwnn", J: "nnnnwwwnn", K: "wnnnnnnww", L: "nnwnnnnww", M: "wnwnnnnwn", N: "nnnnwnnww", O: "wnnnwnnwn", P: "nnwnwnnwn",
  Q: "nnnnnnwww", R: "wnnnnnwwn", S: "nnwnnnwwn", T: "nnnnwnwwn", U: "wwnnnnnnw", V: "nwwnnnnnw", W: "wwwnnnnnn", X: "nwnnwnnnw", Y: "wwnnwnnnn",
  Z: "nwwnwnnnn", "-": "nwnnnnwnw", "*": "nwnnwnwnn",
};

export function bars(text: string): { total: number; bars: Array<{ x: number; width: number }> } {
  const found: Array<{ x: number; width: number }> = [];
  let x = 0;
  for (const letter of `*${text.toUpperCase()}*`) {
    const pattern = LETTERS[letter];
    if (!pattern) throw new Error(`Code 39 has no "${letter}"`);
    [...pattern].forEach((size, i) => {
      const width = size === "w" ? 2.5 : 1;
      if (i % 2 === 0) found.push({ x, width });
      x += width;
    });
    x += 1;
  }
  return { total: x - 1, bars: found };
}
