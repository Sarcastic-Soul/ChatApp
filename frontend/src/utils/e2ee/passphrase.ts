// The passphrase that locks a user's key backup. It's made here, not chosen,
// so it can't be guessed: 20 random characters are 100 bits. Someone who
// steals the database can't work through that many.

// Crockford's base32 set: no I, L, O or U, so nothing looks like 1, 0 or V
const CHARACTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const LENGTH = 20;

const inGroups = (characters: string) => characters.match(/.{4}/g)!.join("-");

// Like 7K2M-QX9R-4TBN-WC8H-3FJP
export const generatePassphrase = () =>
    inGroups(Array.from(crypto.getRandomValues(new Uint8Array(LENGTH)), (byte) => CHARACTERS[byte % 32]).join(""));

// What someone meant when they typed a generated passphrase in lowercase,
// without the dashes, or with an O for a 0. Null if it isn't one of ours:
// older accounts chose their own, and those have to match exactly.
export const tidyPassphrase = (typed: string) => {
    const characters = typed
        .toUpperCase()
        .replace(/[\s-]/g, "")
        .replace(/O/g, "0")
        .replace(/[IL]/g, "1");
    return characters.length === LENGTH && [...characters].every((c) => CHARACTERS.includes(c))
        ? inGroups(characters)
        : null;
};
