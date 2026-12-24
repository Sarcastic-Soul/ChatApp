import { test as base, expect } from "@playwright/test";

// Fails a test if the page tried anything the Content-Security-Policy blocks.
// Chromium logs each one to the console.
export const watch = (context, blocked) =>
    context.on("console", (message) => {
        if (message.text().includes("Content Security Policy")) blocked.push(message.text());
    });

export const test = base.extend({
    // eslint-disable-next-line no-empty-pattern
    blocked: async ({}, provide) => {
        const blocked = [];
        await provide(blocked);
        expect(blocked, "blocked by the Content-Security-Policy").toEqual([]);
    },
    context: async ({ context, blocked }, provide) => {
        watch(context, blocked);
        await provide(context);
    },
    // One browser context per person in the chat
    newContext: async ({ browser, blocked }, provide) => {
        await provide(async () => {
            const context = await browser.newContext();
            watch(context, blocked);
            return context;
        });
    },
});

export { expect };
