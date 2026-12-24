// The shared demo account from the seed script. Its password is public, so
// its encryption passphrase is too; anyone trying the demo can unlock it.
// The seed script makes her key with it (demoPassphrase in backend/demo).
export const DEMO_ACCOUNT = {
    username: "alice",
    password: "password123",
    passphrase: "alice demo passphrase",
};
