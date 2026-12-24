import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { renderWithProviders } from "../test/render";
import { fetchMyKey, setUpEncryption, unlockEncryption } from "../utils/e2ee/identity";
import EncryptionGate from "./EncryptionGate";

vi.mock("../utils/e2ee/identity", async (original) => ({
    ...(await original<typeof import("../utils/e2ee/identity")>()),
    loadIdentity: vi.fn(async () => null),
    fetchMyKey: vi.fn(),
    setUpEncryption: vi.fn(),
    unlockEncryption: vi.fn(),
}));

const NO_KEY = { publicKey: null };
const HAS_KEY = { publicKey: "key", keyVersion: 1, backup: { salt: "", iv: "", data: "", iterations: 1 } };

const show = (username = "priya") => {
    localStorage.setItem("chat-user", JSON.stringify({ _id: "u1", username, fullName: "Priya" }));
    renderWithProviders(
        <EncryptionGate>
            <p>The chats</p>
        </EncryptionGate>,
    );
    return userEvent.setup();
};

beforeEach(() => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
});

afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    vi.clearAllMocks();
});

describe("EncryptionGate", () => {
    test("gives a new account a passphrase, and waits until it's saved", async () => {
        vi.mocked(fetchMyKey).mockResolvedValue(NO_KEY);
        const user = show();

        const passphrase = (await screen.findByLabelText("Your passphrase")).textContent;
        expect(passphrase).toMatch(/^(\w{4}-){4}\w{4}$/);
        expect(screen.getByRole("img", { name: "QR code of your passphrase" })).toBeInTheDocument();
        // Nothing to choose or type
        expect(screen.queryByRole("textbox")).not.toBeInTheDocument();

        const next = screen.getByRole("button", { name: "Continue to your chats" });
        await user.click(next);
        expect(screen.getByText("Save your passphrase first, then tick this box.")).toBeInTheDocument();
        expect(setUpEncryption).not.toHaveBeenCalled();

        await user.click(screen.getByRole("checkbox", { name: "I've saved it somewhere safe" }));
        await user.click(next);
        expect(await screen.findByText("The chats")).toBeInTheDocument();
        expect(setUpEncryption).toHaveBeenCalledWith("u1", passphrase, { reset: false });
    });

    test("asks for the passphrase on a new device, and offers a new key", async () => {
        vi.mocked(fetchMyKey).mockResolvedValue(HAS_KEY);
        const user = show();

        await user.type(await screen.findByLabelText(/^Passphrase/), "7k2m qx9r 4tbn wc8h 3fjp");
        await user.click(screen.getByRole("button", { name: "Unlock" }));
        expect(await screen.findByText("The chats")).toBeInTheDocument();
        expect(unlockEncryption).toHaveBeenCalledWith("u1", HAS_KEY, "7k2m qx9r 4tbn wc8h 3fjp");
    });

    test("fills in the demo account's passphrase and hides the reset", async () => {
        vi.mocked(fetchMyKey).mockResolvedValue(HAS_KEY);
        show("alice");

        expect(await screen.findByLabelText(/^Passphrase/)).toHaveValue("alice demo passphrase");
        expect(screen.queryByRole("button", { name: "Make a new key" })).not.toBeInTheDocument();
    });
});
