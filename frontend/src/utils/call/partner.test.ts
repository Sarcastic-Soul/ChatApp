import { describe, expect, test } from "vitest";
import { addressOf, canAccept, canRing, isHandledElsewhere, isPartner } from "./partner";

const aliceTab = { userId: "alice", tabId: "a1" };
const otherAliceTab = { userId: "alice", tabId: "a2" };
const bobTab = { userId: "bob", tabId: "b1" };
const otherBobTab = { userId: "bob", tabId: "b2" };

// Bob's side while it rings, and once he answered
const ringing = { ...aliceTab, ringing: true };
const answered = { ...aliceTab, ringing: false };
// Alice's side before and after Bob answers
const calling = { userId: "bob", ringing: false };
const connected = { ...bobTab, ringing: false };

describe("which call events a tab listens to", () => {
    test("only the tab on the other side counts once the call is on", () => {
        expect(isPartner(connected, bobTab)).toBe(true);
        expect(isPartner(connected, otherBobTab)).toBe(false);
        expect(isPartner(connected, aliceTab)).toBe(false);
        expect(isPartner(null, bobTab)).toBe(false);
    });

    test("before an answer, any tab of the person called can decline", () => {
        expect(isPartner(calling, otherBobTab)).toBe(true);
        expect(isPartner(calling, { userId: "carol", tabId: "c1" })).toBe(false);
    });

    test("a busy tab doesn't ring, but a caller can try again", () => {
        expect(canRing(null, aliceTab)).toBe(true);
        expect(canRing(ringing, otherAliceTab)).toBe(true);
        expect(canRing(ringing, bobTab)).toBe(false);
        expect(canRing(answered, aliceTab)).toBe(false);
        expect(canRing(calling, bobTab)).toBe(false);
    });

    test("a tab stops ringing when another tab took the call, unless it answered", () => {
        expect(isHandledElsewhere(ringing, aliceTab)).toBe(true);
        expect(isHandledElsewhere(ringing, otherAliceTab)).toBe(false);
        expect(isHandledElsewhere(answered, aliceTab)).toBe(false);
        expect(isHandledElsewhere(null, aliceTab)).toBe(false);
    });

    test("the first answer wins", () => {
        expect(canAccept(calling, bobTab)).toBe(true);
        expect(canAccept(connected, otherBobTab)).toBe(false);
        expect(canAccept(ringing, aliceTab)).toBe(false);
        expect(canAccept(null, bobTab)).toBe(false);
    });

    test("events go to every tab until one answers", () => {
        expect(addressOf(calling)).toEqual({ to: "bob", toTab: undefined });
        expect(addressOf(connected)).toEqual({ to: "bob", toTab: "b1" });
    });
});
