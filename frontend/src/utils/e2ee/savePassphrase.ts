import { encode } from "uqr";

// Files for keeping a passphrase. Both are made in the browser; the
// passphrase is never sent anywhere.

const KEEP_SAFE = "You need this to read your messages on a new device. Nobody can recover it for you.";

const download = (blob: Blob, name: string) => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = name;
    link.click();
    // After the browser has started saving it
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
};

const fileName = (username: string, type: string) => `chatapp-passphrase-${username}.${type}`;

export const savePassphraseText = (passphrase: string, username: string) =>
    download(
        new Blob([`ChatApp passphrase for ${username}\n\n${passphrase}\n\n${KEEP_SAFE}\n`], { type: "text/plain" }),
        fileName(username, "txt"),
    );

// The black squares as one SVG path, in a square of `size` units
export const qrPath = (text: string) => {
    const { size, data } = encode(text, { ecc: "M", border: 2 });
    const path = data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ""))).join("");
    return { size, path };
};

// A picture with the QR code and the passphrase in letters under it, so it
// still works with no scanner at hand
export const savePassphraseImage = async (passphrase: string, username: string) => {
    const width = 720;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = 900;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("This browser can't make the image");

    // Dark on light in both themes, or scanners struggle
    ctx.fillStyle = "#fbf9f4";
    ctx.fillRect(0, 0, width, canvas.height);
    ctx.fillStyle = "#1f1d19";
    ctx.textAlign = "center";
    ctx.font = '52px "Instrument Serif", Georgia, serif';
    ctx.fillText("ChatApp passphrase", width / 2, 90);
    ctx.font = '26px "Geist Variable", sans-serif';
    ctx.fillText(username, width / 2, 134);

    const { size, path } = qrPath(passphrase);
    const scale = Math.floor(520 / size);
    ctx.save();
    ctx.translate(Math.round((width - size * scale) / 2), 170);
    ctx.scale(scale, scale);
    ctx.fill(new Path2D(path));
    ctx.restore();

    ctx.font = '600 38px "Geist Variable", sans-serif';
    ctx.fillText(passphrase, width / 2, 752);
    ctx.font = '22px "Geist Variable", sans-serif';
    ctx.fillStyle = "#6b655a";
    const [first, second] = KEEP_SAFE.split(". ");
    ctx.fillText(`${first}.`, width / 2, 812);
    ctx.fillText(second, width / 2, 844);

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("This browser can't make the image");
    download(blob, fileName(username, "png"));
};
