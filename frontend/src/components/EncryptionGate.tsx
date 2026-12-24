import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Alert, Button, Checkbox, Loader, PasswordInput, Stack } from "@mantine/core";
import { WarningIcon } from "@phosphor-icons/react";
import AuthLayout from "./AuthLayout";
import SavePassphrase from "./SavePassphrase";
import { useAuthContext } from "../context/useAuthContext";
import useLogout from "../hooks/useLogout";
import {
    AlreadySetUpError,
    fetchMyKey,
    forgetIdentity,
    loadIdentity,
    setUpEncryption,
    unlockEncryption,
    type MyKey,
} from "../utils/e2ee/identity";
import { WrongPassphraseError } from "../utils/e2ee/crypto";
import { generatePassphrase } from "../utils/e2ee/passphrase";
import { forgetChatKeys } from "../utils/e2ee/chats";
import { DEMO_ACCOUNT } from "../utils/demo";
import { errorMessage } from "../utils/errorMessage";

// Stands in front of the chat until this browser holds the user's private
// key: made fresh on first use, or restored from the passphrase backup.
// Nobody gets past it without a key, so every chat can be encrypted.

type Mode =
    | { name: "checking" }
    | { name: "ready" }
    | { name: "create" }
    | { name: "unlock"; myKey: MyKey }
    | { name: "reset" }
    | { name: "failed"; error: string };

const EncryptionGate = ({ children }: { children: ReactNode }) => {
    const { authUser } = useAuthContext();
    const { loading: loggingOut, logout } = useLogout();
    const [mode, setMode] = useState<Mode>({ name: "checking" });
    const [passphrase, setPassphrase] = useState("");
    // Made once, so the one on screen is always the one that gets used
    const [generated] = useState(generatePassphrase);
    const [saved, setSaved] = useState(false);
    // Shown under the passphrase field or the "I've saved it" box
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    const userId = authUser?._id ?? "";
    const username = authUser?.username ?? "";
    const isDemo = username === DEMO_ACCOUNT.username;
    const newPassphrase = isDemo ? DEMO_ACCOUNT.passphrase : generated;

    // The demo account's passphrase is public, like its password, so every
    // visitor sets up and unlocks the same key
    const go = useCallback(
        (next: Mode) => {
            setMode(next);
            setPassphrase(isDemo ? DEMO_ACCOUNT.passphrase : "");
            setSaved(false);
            setError(null);
        },
        [isDemo],
    );

    const check = useCallback(async () => {
        const local = await loadIdentity(userId).catch(() => null);
        let myKey: MyKey;
        try {
            myKey = await fetchMyKey();
        } catch (fetchError) {
            // Offline with a key already here: the cached chats still work
            go(local ? { name: "ready" } : { name: "failed", error: errorMessage(fetchError) });
            return;
        }
        if (!myKey.publicKey) {
            if (local) await forgetIdentity().catch(() => {});
            go({ name: "create" });
        } else if (local && local.publicKey === myKey.publicKey && local.keyVersion === myKey.keyVersion) {
            go({ name: "ready" });
        } else {
            // A key from before a reset on another browser
            if (local) await forgetIdentity().catch(() => {});
            go({ name: "unlock", myKey });
        }
    }, [userId, go]);

    useEffect(() => {
        // Loads the key state; every state change comes after a request
        // eslint-disable-next-line react-hooks/set-state-in-effect
        void check();
    }, [check]);

    const recheck = () => {
        go({ name: "checking" });
        void check();
    };

    const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (mode.name !== "create" && mode.name !== "reset" && mode.name !== "unlock") return;
        if (mode.name !== "unlock" && !isDemo && !saved) return setError("Save your passphrase first, then tick this box.");
        setBusy(true);
        setError(null);
        try {
            if (mode.name === "unlock") await unlockEncryption(userId, mode.myKey, passphrase);
            else await setUpEncryption(userId, newPassphrase, { reset: mode.name === "reset" });
            forgetChatKeys();
            go({ name: "ready" });
        } catch (submitError) {
            if (submitError instanceof AlreadySetUpError) {
                // Set up on another browser in the meantime
                recheck();
            } else {
                setError(submitError instanceof WrongPassphraseError ? submitError.message : errorMessage(submitError));
            }
        } finally {
            setBusy(false);
        }
    };

    if (mode.name === "ready") return <>{children}</>;

    const logOutButton = (
        <Button variant="subtle" color="gray" fullWidth loading={loggingOut} disabled={busy} onClick={logout}>
            Log out
        </Button>
    );

    if (mode.name === "checking") {
        return (
            <div className="gate-loading" role="status">
                <Loader size="sm" />
                <span>Checking your encryption key</span>
            </div>
        );
    }

    if (mode.name === "failed") {
        return (
            <AuthLayout title="Can't reach the server" subtitle={mode.error} aside={ASIDE}>
                <Stack gap="sm">
                    <Button fullWidth size="md" onClick={recheck}>
                        Try again
                    </Button>
                    {logOutButton}
                </Stack>
            </AuthLayout>
        );
    }

    const copy = {
        create: {
            title: "Save your passphrase",
            subtitle: "Your messages are locked on your device. When you log in on another one, this passphrase opens them. We never see it and can't recover it, so keep it somewhere safe.",
            submit: "Continue to your chats",
        },
        reset: {
            title: "Start over with a new key",
            subtitle: "This new passphrase replaces the old one. Save it somewhere safe: we never see it and can't recover it.",
            submit: "Make a new key",
        },
        unlock: {
            title: "Enter your passphrase",
            subtitle: "It's the one you saved when you made your account. This device needs it to read and send your messages.",
            submit: "Unlock",
        },
    }[mode.name];

    return (
        <AuthLayout title={copy.title} subtitle={copy.subtitle} aside={ASIDE}>
            <form onSubmit={handleSubmit} noValidate>
                <Stack gap="md">
                    {mode.name === "reset" && (
                        <Alert color="orange" variant="light" icon={<WarningIcon size={18} />}>
                            Encrypted messages from before the reset can't be read with the new key, on any device.
                        </Alert>
                    )}
                    {isDemo && (
                        <p className="gate-hint">
                            This is the shared demo account, so its passphrase is filled in for you.
                        </p>
                    )}
                    {mode.name === "unlock" ? (
                        <PasswordInput
                            label="Passphrase"
                            description={isDemo ? undefined : "Capitals and dashes don't matter, unless you chose your own passphrase."}
                            value={passphrase}
                            onChange={(e) => setPassphrase(e.currentTarget.value)}
                            autoComplete="off"
                            error={error}
                            size="md"
                            data-autofocus
                            autoFocus
                            required
                        />
                    ) : (
                        !isDemo && (
                            <>
                                <SavePassphrase passphrase={newPassphrase} username={username} />
                                <Checkbox
                                    label="I've saved it somewhere safe"
                                    checked={saved}
                                    onChange={(e) => {
                                        setSaved(e.currentTarget.checked);
                                        setError(null);
                                    }}
                                    error={error}
                                />
                            </>
                        )
                    )}
                    <Button type="submit" loading={busy} disabled={loggingOut} fullWidth size="md" mt={4}>
                        {copy.submit}
                    </Button>
                    {logOutButton}
                </Stack>
            </form>
            {/* A reset would lock every other visitor out of the demo chats */}
            {mode.name === "unlock" && !isDemo && (
                <p className="auth-switch">
                    Lost your passphrase?{" "}
                    <button type="button" className="gate-link" onClick={() => go({ name: "reset" })}>
                        Make a new key
                    </button>
                </p>
            )}
            {mode.name === "reset" && (
                <p className="auth-switch">
                    Remembered it?{" "}
                    <button type="button" className="gate-link" onClick={recheck}>
                        Go back
                    </button>
                </p>
            )}
        </AuthLayout>
    );
};

const ASIDE = "Messages are locked on your device. Only the people in the chat hold the key.";

export default EncryptionGate;
