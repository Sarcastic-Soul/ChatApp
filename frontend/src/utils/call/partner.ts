import type { CallTab } from "../../types";

// The other side of the call this tab is in or ringing for. tabId is missing
// on an outgoing call until someone answers, since it rings in all their tabs.
export interface CallPartner {
    userId: string;
    tabId?: string;
    // An incoming call this tab hasn't answered yet
    ringing: boolean;
}

// Whether an event came from the other side of this tab's call, and not from
// another of their tabs or someone else
export const isPartner = (partner: CallPartner | null, from: CallTab): partner is CallPartner =>
    !!partner && partner.userId === from.userId && (!partner.tabId || partner.tabId === from.tabId);

// A tab rings unless it's busy with another call. The same person calling
// again (after a reload, say) replaces their earlier call.
export const canRing = (partner: CallPartner | null, from: CallTab) =>
    !partner || (partner.ringing && partner.userId === from.userId);

// Another tab of this user answered or declined the call ringing here
export const isHandledElsewhere = (partner: CallPartner | null, caller: CallTab) =>
    isPartner(partner, caller) && partner.ringing;

// The first answer to an outgoing call wins; any later one is turned down
export const canAccept = (partner: CallPartner | null, from: CallTab): partner is CallPartner =>
    isPartner(partner, from) && !partner.ringing && !partner.tabId;

// Where to send an event for this call
export const addressOf = ({ userId, tabId }: CallPartner) => ({ to: userId, toTab: tabId });
