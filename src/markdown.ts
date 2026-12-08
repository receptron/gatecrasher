const MARKDOWN_SPECIAL = /[\\`*_[\]<>|~&#!]/g;
const LINE_BREAK = /\r\n|\r|\n|\u2028|\u2029/g;

export const escapeInline = (text: string): string =>
  text.replace(LINE_BREAK, " ").replace(MARKDOWN_SPECIAL, (character) => `\\${character}`);
