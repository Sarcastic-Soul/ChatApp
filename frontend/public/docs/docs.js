// Its own file, so the page needs no inline scripts (see the CSP in vercel.json)
const customCss = `
    .scalar-app {
        --scalar-font: "Geist", ui-sans-serif, system-ui, sans-serif;
        --scalar-font-code: "Geist Mono", ui-monospace, monospace;
        --scalar-radius: 6px;
        --scalar-radius-lg: 10px;
        --scalar-radius-xl: 14px;
    }
    .light-mode {
        --scalar-background-1: #f5f1e8;
        --scalar-background-2: #fbf9f4;
        --scalar-background-3: #ede7db;
        --scalar-background-accent: #e5ebe4;
        --scalar-color-1: #1f1d19;
        --scalar-color-2: #5f574b;
        --scalar-color-3: #6b655a;
        --scalar-color-accent: #1f6b4f;
        --scalar-border-color: #ddd5c5;
        --scalar-button-1: #1f6b4f;
        --scalar-button-1-hover: #1f5d45;
        --scalar-button-1-color: #fbf9f4;
        --scalar-sidebar-background-1: #fbf9f4;
        --scalar-sidebar-color-1: #1f1d19;
        --scalar-sidebar-color-2: #5f574b;
        --scalar-sidebar-border-color: #ddd5c5;
        --scalar-sidebar-item-hover-background: #ede7db;
        --scalar-sidebar-item-active-background: #e5ebe4;
        --scalar-sidebar-color-active: #1f503d;
        --scalar-sidebar-search-background: #f5f1e8;
        --scalar-sidebar-search-border-color: #ddd5c5;
    }
    .dark-mode {
        --scalar-background-1: #171512;
        --scalar-background-2: #1e1b17;
        --scalar-background-3: #2a2621;
        --scalar-background-accent: #1f44344d;
        --scalar-color-1: #ebe4d8;
        --scalar-color-2: #cfc6b7;
        --scalar-color-3: #a59c8d;
        --scalar-color-accent: #7ba794;
        --scalar-border-color: #38332c;
        --scalar-button-1: #7ba794;
        --scalar-button-1-hover: #a3c0b2;
        --scalar-button-1-color: #171512;
        --scalar-sidebar-background-1: #1e1b17;
        --scalar-sidebar-color-1: #ebe4d8;
        --scalar-sidebar-color-2: #cfc6b7;
        --scalar-sidebar-border-color: #38332c;
        --scalar-sidebar-item-hover-background: #2a2621;
        --scalar-sidebar-item-active-background: #2a2621;
        --scalar-sidebar-color-active: #a3c0b2;
        --scalar-sidebar-search-background: #171512;
        --scalar-sidebar-search-border-color: #38332c;
    }
    /* Display face for the big headings only, like the app */
    .scalar-app .section-header,
    .scalar-app .introduction-section h1,
    .scalar-app .section h1,
    .scalar-app .section-container > .section h2 {
        font-family: "Instrument Serif", Georgia, serif;
        font-weight: 400;
        letter-spacing: 0;
    }
    .scalar-app .introduction-section h1 {
        font-size: 3.25rem;
        line-height: 1.05;
    }
`;

window.Scalar.createApiReference("#app", {
    url: "/openapi.json",
    theme: "none",
    withDefaultFonts: false,
    customCss,
    hideClientButton: true,
    showToolbar: "never",
    agent: { disabled: true },
    mcp: { disabled: true },
    defaultHttpClient: { targetKey: "js", clientKey: "fetch" },
    metaData: { title: "ChatApp API reference" },
});
