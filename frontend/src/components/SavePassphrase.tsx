import { useMemo, useState } from "react";
import { Button } from "@mantine/core";
import { CheckIcon, CopyIcon, FileTextIcon, QrCodeIcon } from "@phosphor-icons/react";
import { qrPath, savePassphraseImage, savePassphraseText } from "../utils/e2ee/savePassphrase";
import { errorMessage } from "../utils/errorMessage";

// A new passphrase, shown once, with ways to keep it
const SavePassphrase = ({ passphrase, username }: { passphrase: string; username: string }) => {
    const [status, setStatus] = useState<{ text: string; failed?: boolean } | null>(null);
    const qr = useMemo(() => qrPath(passphrase), [passphrase]);

    const run = async (action: () => unknown, done: string) => {
        try {
            await action();
            setStatus({ text: done });
        } catch (error) {
            setStatus({ text: errorMessage(error) || "That didn't work. Try another way.", failed: true });
        }
    };

    return (
        <div>
            <div className="passphrase">
                <svg className="passphrase-qr" viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label="QR code of your passphrase">
                    <path d={qr.path} shapeRendering="crispEdges" />
                </svg>
                <output className="passphrase-text" aria-label="Your passphrase">
                    {passphrase}
                </output>
            </div>
            <div className="passphrase-actions">
                <Button
                    variant="default"
                    leftSection={<CopyIcon size={18} />}
                    onClick={() => run(() => navigator.clipboard.writeText(passphrase), "Copied")}
                >
                    Copy
                </Button>
                <Button
                    variant="default"
                    leftSection={<FileTextIcon size={18} />}
                    onClick={() => run(() => savePassphraseText(passphrase, username), "Text file downloaded")}
                    aria-label="Download as a text file"
                >
                    Text file
                </Button>
                <Button
                    variant="default"
                    leftSection={<QrCodeIcon size={18} />}
                    onClick={() => run(() => savePassphraseImage(passphrase, username), "QR image downloaded")}
                    aria-label="Download as a QR code image"
                >
                    QR image
                </Button>
            </div>
            <p className={status?.failed ? "passphrase-status failed" : "passphrase-status"} role="status">
                {status && !status.failed && <CheckIcon size={14} weight="bold" />}
                {status?.text}
            </p>
        </div>
    );
};

export default SavePassphrase;
