// xterm measures how wide a letter is drawn, and adds what is missing up to a cell as letter-spacing.
// In a panel that is not shown (HOME opens on Chat) every letter measures 0, so a whole cell is added
// and each line comes out twice as wide. It measures again only when an option changes: once the Log
// is in sight, the same colours are handed over in a new object, and nothing else changes.
export function measureLetters(term) {
  term.options.theme = { ...term.options.theme }
}
